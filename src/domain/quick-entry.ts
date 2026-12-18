// Pure logic behind the add sheet: guessing the category and account from recent history.

import { daysBetween, type LocalDay } from "./dates";
import { noteKey, type TransactionType } from "./entities/transaction";

/** What quick entry learns from: recent transactions, newest first. */
export type HistoryItem = {
  type: TransactionType;
  accountId: string;
  categoryId: string | null;
  note: string | null;
  date: LocalDay;
  createdAt: Date;
};

type Bucket = "morning" | "midday" | "evening" | "night";
function bucket(date: Date): Bucket {
  const h = date.getHours();
  if (h >= 5 && h < 11) return "morning";
  if (h >= 11 && h < 15) return "midday";
  if (h >= 15 && h < 20) return "evening";
  return "night";
}

/** Days after which a past use counts half. */
const HALF_LIFE_DAYS = 14;
const SAME_TIME_BOOST = 1.5;

/**
 * Orders category ids by how likely they are now: frequent, recent, and used at this time of
 * day rank first. Unused categories keep their given order (their sortOrder) after the used ones.
 */
export function rankCategories(categoryIds: string[], history: HistoryItem[], now: Date, today: LocalDay): string[] {
  const scores = new Map<string, number>();
  const nowBucket = bucket(now);
  for (const item of history) {
    if (!item.categoryId) continue;
    const age = Math.max(0, daysBetween(item.date, today));
    const weight = (1 / (1 + age / HALF_LIFE_DAYS)) * (bucket(item.createdAt) === nowBucket ? SAME_TIME_BOOST : 1);
    scores.set(item.categoryId, (scores.get(item.categoryId) ?? 0) + weight);
  }
  return categoryIds
    .map((id, index) => ({ id, index, score: scores.get(id) ?? 0 }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((c) => c.id);
}

const firstWord = (note: string | null) => noteKey(note).split(" ")[0];

/** The category last used with a note that starts with the same word ("swiggy dinner" → Food). */
export function suggestCategoryForNote(note: string, type: TransactionType, history: HistoryItem[]): string | null {
  const word = firstWord(note);
  if (word.length < 2) return null;
  const match = history.find((item) => item.type === type && item.categoryId && firstWord(item.note) === word);
  return match?.categoryId ?? null;
}

/** The account last used with this category, if it's still active; otherwise the first active one. */
export function suggestAccount(categoryId: string, history: HistoryItem[], activeAccountIds: string[]): string | null {
  const last = history.find((item) => item.categoryId === categoryId && activeAccountIds.includes(item.accountId));
  return last?.accountId ?? activeAccountIds[0] ?? null;
}

/**
 * Keeps what a keyboard sends into the amount field to something parseMoney reads: digits, one
 * point (a comma counts as one), two decimals, no leading zeros. "₹1,2.345" → "1.23".
 */
export function cleanAmountInput(text: string): string {
  const s = text.replace(/,/g, ".").replace(/[^\d.]/g, "");
  const [whole, ...rest] = s.split(".");
  const w = whole.replace(/^0+(?=\d)/, "").slice(0, 13);
  return rest.length ? `${w || "0"}.${rest.join("").slice(0, 2)}` : w;
}
