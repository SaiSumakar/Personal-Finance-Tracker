import { and, eq, isNotNull } from "drizzle-orm";

import { linksFor, type Link } from "@/domain/repeating";

import type { DataSource, Db } from "./data-source";
import { notDeleted, repeatingPayments, settings, transactions } from "./schema";

export const LINKED_KEY = "repeatingLinked";

/** Whether a once-only step has run. */
export async function hasRun(db: Db, key: string): Promise<boolean> {
  return (await db.select().from(settings).where(eq(settings.key, key)).limit(1)).length > 0;
}

/**
 * Once: Trace used to work out on every load which entries added by hand pay a repeating payment.
 * This stores what it had worked out, so those dates stay paid. A flag, so a link the person
 * removes later isn't put back.
 */
export async function linkPastOnce(ds: DataSource): Promise<void> {
  // Every launch but one ends here, without opening the transaction's own connection.
  if (await hasRun(ds.db, LINKED_KEY)) return;
  await ds.exclusive(async (tx) => {
    if (await hasRun(tx, LINKED_KEY)) return;

    const payments = await tx.select().from(repeatingPayments);
    if (payments.length > 0) {
      const links = (await tx.select().from(transactions).where(and(isNotNull(transactions.repeatingDue), notDeleted()))) as Link[];
      for (const { id, ...link } of linksFor(payments, links, await tx.select().from(transactions).where(notDeleted()))) {
        await tx.update(transactions).set(link).where(eq(transactions.id, id));
      }
    }
    await tx.insert(settings).values({ key: LINKED_KEY, value: "1" });
  });
}
