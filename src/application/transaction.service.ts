import { splitByMonth, UNRECORDED_ID } from "@/domain/catch-up";
import { addDays, toLocalDay, type LocalDay } from "@/domain/dates";
import type { Transaction, TransactionFilter } from "@/domain/entities/transaction";
import type { HistoryItem } from "@/domain/quick-entry";
import { linkFor, type Link } from "@/domain/repeating";
import type { AccountRepository } from "@/domain/repositories/account.repository";
import type { CategoryRepository } from "@/domain/repositories/category.repository";
import type { RepeatingRepository } from "@/domain/repositories/repeating.repository";
import type { NewTransaction, TransactionRepository } from "@/domain/repositories/transaction.repository";
import { transactionInputSchema, type TransactionInput } from "@/domain/schemas";

import { ConflictError, fieldError, NotFoundError, parseInput, storage, ValidationError } from "./errors";
import { checkReferences } from "./references";

/** How far back quick entry looks to rank categories and accounts. */
export const HISTORY_DAYS = 60;

/** What `takeFromUnrecorded` did, for Undo. `extra`: the part more than what was waiting, which left the balance. */
export type Taken = { added: Transaction[]; originals: Transaction[]; left: number; extra: number };

/**
 * The repeating payment and date an entry pays. Left out: Trace links it itself when name and
 * amount fit. Null: the person said it isn't one.
 */
type LinkChoice = Link | null | undefined;

const NO_LINK = { repeatingId: null, repeatingDue: null };
/** How long a deleted transaction can still be restored. */
const DELETED_KEPT_MS = 24 * 60 * 60 * 1000;
const ALREADY_PAID = "That repeating payment is already paid for this date.";

const inputOf = ({ id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...input }: Transaction): NewTransaction => input;

export class TransactionService {
  private readonly transactions: TransactionRepository;
  private readonly categories: CategoryRepository;
  private readonly repeating: RepeatingRepository;
  private readonly references: { accounts: AccountRepository; categories: CategoryRepository };

  constructor(deps: { transactions: TransactionRepository; accounts: AccountRepository; categories: CategoryRepository; repeating: RepeatingRepository }) {
    this.transactions = deps.transactions;
    this.categories = deps.categories;
    this.repeating = deps.repeating;
    this.references = deps;
  }

  async create(raw: unknown, link?: LinkChoice): Promise<Transaction> {
    const input = parseInput(transactionInputSchema, raw);
    await checkReferences(this.references, input, null);
    const [linked] = await this.linked([input], [link]);
    return storage(() => this.transactions.create(linked), "Couldn't save the transaction.", ALREADY_PAID);
  }

  /** Saves a whole list at once: every entry is checked first, then all are stored or none. `links` go by position. */
  async createAll(raws: unknown[], links: LinkChoice[] = []): Promise<Transaction[]> {
    const inputs = raws.map((raw) => parseInput(transactionInputSchema, raw));
    for (const input of inputs) await checkReferences(this.references, input, null);
    const add = (await this.linked(inputs, links)).map((input) => ({ input }));
    return storage(() => this.transactions.apply({ add }), "Couldn't save these. Nothing was added.", ALREADY_PAID);
  }

  /** Undo for a list saved together. */
  async deleteAll(ids: string[]): Promise<void> {
    await storage(() => this.transactions.apply({ remove: ids, add: [] }), "Couldn't undo that.");
  }

  /**
   * Money a balance check found missing that nobody can place: an expense in Unrecorded for the
   * missed days, so the balance and the months' totals are right again.
   */
  async recordUnrecorded(leftovers: { accountId: string; amount: number }[], first: LocalDay, last: LocalDay, startDay: number): Promise<Transaction[]> {
    await this.ensureUnrecorded();
    return this.createAll(
      leftovers.flatMap(({ accountId, amount }) =>
        splitByMonth(amount, first, last, startDay).map((part) => ({ type: "expense", accountId, categoryId: UNRECORDED_ID, ...part })),
      ),
    );
  }

  /** Unrecorded money not sorted out yet, newest first. */
  async unrecorded(): Promise<Transaction[]> {
    return this.list({ categoryIds: [UNRECORDED_ID] });
  }

  /**
   * Saves a remembered expense and takes its amount off unrecorded entries `ids`, in that order; one
   * goes away at zero. The account's balance doesn't change. More than what is left is refused, unless `allowMore`
   * (then only what is left comes off).
   */
  async takeFromUnrecorded(ids: string[], raw: unknown, allowMore = false, link?: LinkChoice): Promise<Taken> {
    const entries = await Promise.all(ids.map((id) => this.get(id)));
    if (entries.length === 0 || entries.some((e) => e.categoryId !== UNRECORDED_ID)) throw new ConflictError("That amount is already sorted out.");
    const input = parseInput(transactionInputSchema, raw);
    if (input.type !== "expense" || entries.some((e) => e.accountId !== input.accountId)) {
      throw new ValidationError("This has to be an expense from the same account.");
    }
    if (input.categoryId === UNRECORDED_ID) throw fieldError("categoryId", "Pick a category.");
    const waiting = entries.reduce((total, e) => total + e.amount, 0);
    if (input.amount > waiting && !allowMore) throw fieldError("amount", "That's more than what is left.");
    await checkReferences(this.references, input, entries[0]);

    const originals: Transaction[] = [];
    const rest: { input: NewTransaction; id: string; createdAt: Date }[] = [];
    let need = input.amount;
    for (const entry of entries) {
      if (need === 0) break;
      const used = Math.min(need, entry.amount);
      need -= used;
      originals.push(entry);
      if (used < entry.amount) rest.push({ input: { ...inputOf(entry), amount: entry.amount - used }, id: entry.id, createdAt: entry.createdAt });
    }
    const [linked] = await this.linked([input], [link]);
    const added = await storage(() => this.transactions.apply({ remove: originals.map((o) => o.id), add: [{ input: linked }, ...rest] }), "Couldn't save the transaction.", ALREADY_PAID);
    return { added: added.slice(0, 1), originals, left: Math.max(0, waiting - input.amount), extra: Math.max(0, input.amount - waiting) };
  }

  /** Undo for takeFromUnrecorded. */
  async undoTake({ added, originals }: Taken): Promise<void> {
    // `apply` runs with foreign keys off, so what the rows point at must still exist.
    if (originals.some((o) => o.categoryId === UNRECORDED_ID)) await this.ensureUnrecorded();
    for (const { accountId, categoryId } of originals) {
      const account = await storage(() => this.references.accounts.getById(accountId), "Couldn't check the account.");
      const category = categoryId && (await storage(() => this.references.categories.getById(categoryId), "Couldn't check the category."));
      if (!account || (categoryId && !category)) throw new ConflictError(`That can't be undone: ${account ? "the category" : "the account"} no longer exists.`);
    }
    await storage(
      () =>
        this.transactions.apply({
          remove: [...originals, ...added].map((t) => t.id),
          add: originals.map((o) => ({ input: inputOf(o), id: o.id, createdAt: o.createdAt })),
        }),
      "Couldn't undo that.",
    );
  }

  /** Whatever it pays stays paid, unless `link` changes that or it becomes another type. */
  async update(id: string, raw: unknown, link?: LinkChoice): Promise<Transaction> {
    const existing = await this.get(id);
    const input = parseInput(transactionInputSchema, raw);
    await checkReferences(this.references, input, existing);
    const change = link === undefined && input.type !== existing.type ? null : link;
    const linked = change === undefined ? input : { ...input, ...(change ?? NO_LINK) };
    const updated = await storage(() => this.transactions.update(id, linked), "Couldn't save the transaction.", ALREADY_PAID);
    if (!updated) throw new NotFoundError("That transaction no longer exists.");
    return updated;
  }

  /** Deletes and returns the transaction, so the caller can offer Undo. It stays restorable for a day (see purgeDeleted). */
  async delete(id: string): Promise<Transaction> {
    const deleted = await storage(() => this.transactions.delete(id), "Couldn't delete the transaction.");
    if (!deleted) throw new NotFoundError("That transaction no longer exists.");
    return deleted;
  }

  /** Undo for delete: takes the same row out of the trash, linked if its repeating payment is still there and the date still open. */
  async restore(transaction: Transaction): Promise<Transaction> {
    const { repeatingId, repeatingDue } = transaction;
    let unlink = false;
    if (repeatingId) {
      const [payment, links] = await storage(() => Promise.all([this.repeating.getById(repeatingId), this.repeating.links()]), "Couldn't restore the transaction.");
      unlink = !payment || links.some((l) => l.repeatingId === repeatingId && l.repeatingDue === repeatingDue);
    }
    const restored = await storage(() => this.transactions.restore(transaction.id, unlink), "Couldn't restore the transaction.");
    if (!restored) throw new NotFoundError("That transaction can no longer be restored.");
    return restored;
  }

  /** Removes for good what was deleted more than a day ago. Runs when the app opens. */
  async purgeDeleted(now = new Date()): Promise<number> {
    return storage(() => this.transactions.purgeDeleted(new Date(now.getTime() - DELETED_KEPT_MS)), "Couldn't clear deleted transactions.");
  }

  async get(id: string): Promise<Transaction> {
    const found = await storage(() => this.transactions.getById(id), "Couldn't load the transaction.");
    if (!found) throw new NotFoundError("That transaction no longer exists.");
    return found;
  }

  async list(filter: TransactionFilter = {}): Promise<Transaction[]> {
    return storage(() => this.transactions.list(filter), "Couldn't load your transactions.");
  }

  /** Recent transactions for quick-entry suggestions, newest first. */
  async history(today: LocalDay): Promise<HistoryItem[]> {
    return this.list({ range: { start: addDays(today, -HISTORY_DAYS), end: addDays(today, 1) } });
  }

  async oldestDate(): Promise<LocalDay | null> {
    return storage(() => this.transactions.oldestDate(), "Couldn't load your transactions.");
  }

  /** The day the earliest live transaction was entered: when Trace was first used (a backdated entry doesn't move it). */
  async firstUsedDay(): Promise<LocalDay | null> {
    const at = await storage(() => this.transactions.firstEntered(), "Couldn't load your transactions.");
    return at ? toLocalDay(at) : null;
  }

  /** Adds each entry's link: the one chosen, or the one it clearly is. */
  private async linked(inputs: TransactionInput[], choices: LinkChoice[]): Promise<NewTransaction[]> {
    if (!inputs.some((input, i) => choices[i] === undefined && input.note)) return inputs.map((input, i) => ({ ...input, ...choices[i] }));
    const [payments, stored] = await storage(() => Promise.all([this.repeating.list(), this.repeating.links()]), "Couldn't check your repeating payments.");
    const links = [...stored, ...choices.filter((c) => !!c)];
    return inputs.map((input, i) => {
      const link = choices[i] === undefined ? linkFor(payments, links, input) : choices[i];
      if (link && choices[i] === undefined) links.push(link);
      return { ...input, ...link };
    });
  }

  private async ensureUnrecorded(): Promise<void> {
    const existing = await storage(() => this.categories.getById(UNRECORDED_ID), "Couldn't check the category.");
    if (existing?.archivedAt) await storage(() => this.categories.setArchived(UNRECORDED_ID, false), "Couldn't update the category.");
    if (existing) return;
    const taken = (await storage(() => this.categories.list({ kind: "expense", includeArchived: true }), "Couldn't check the category.")).some(
      (c) => c.name.toLowerCase() === "unrecorded",
    );
    // Stone: the palette's grey, for money without a place.
    const input = { name: taken ? "Unrecorded money" : "Unrecorded", kind: "expense", colorIndex: 6 } as const;
    await storage(() => this.categories.create(input, UNRECORDED_ID), "Couldn't add the Unrecorded category.");
  }
}
