// Pure logic behind the add sheet: guessing the category and account from recent
// history, and finding the purchases common enough to add with one tap.

import { UNRECORDED_ID } from "./catch-up";
import { daysBetween, toLocalDay, type LocalDay } from "./dates";
import { noteKey, type TransactionType } from "./entities/transaction";

/** What quick entry learns from: recent transactions, newest first. */
export type HistoryItem = {
  type: TransactionType;
  /** Integer minor units (paise). */
  amount: number;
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

const recency = (item: HistoryItem, today: LocalDay) => 1 / (1 + Math.max(0, daysBetween(item.date, today)) / HALF_LIFE_DAYS);

/**
 * Orders category ids by how likely they are now: frequent, recent, and used at this time of
 * day rank first. Unused categories keep their given order (their sortOrder) after the used ones.
 */
export function rankCategories(categoryIds: string[], history: HistoryItem[], now: Date, today: LocalDay): string[] {
  const scores = new Map<string, number>();
  const nowBucket = bucket(now);
  for (const item of history) {
    if (!item.categoryId) continue;
    const weight = recency(item, today) * (bucket(item.createdAt) === nowBucket ? SAME_TIME_BOOST : 1);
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

/** A purchase made often enough to add again with one tap: same note, category and amount. */
export type QuickCard = { key: string; note: string | null; amount: number; categoryId: string; accountId: string };

const MAX_QUICK_CARDS = 4;
/** A habit: used on this many different days out of the last 30, and at least once in the last 14. */
const HABIT = { days: 3, within: 30, lastUsed: 14 };
/** Stronger than for categories: a chai is a morning thing far more than Food is. */
const QUICK_SAME_TIME_BOOST = 3;

/**
 * The few purchases most likely now, best first. Pass history with active accounts and categories
 * only. Today's entries don't count, so adding one never moves the cards under the finger.
 */
export function quickCards(history: HistoryItem[], now: Date, today: LocalDay): QuickCard[] {
  const habits = new Map<string, { card: QuickCard; last: LocalDay; days: Set<LocalDay>; score: number }>();
  const nowBucket = bucket(now);
  for (const item of history) {
    if (item.type !== "expense" || !item.categoryId || item.categoryId === UNRECORDED_ID || item.date >= today) continue;
    const key = JSON.stringify([item.categoryId, item.amount, noteKey(item.note)]);
    let habit = habits.get(key);
    if (!habit) {
      // History is newest first, so the card takes the latest spelling and account.
      const card = { key, note: item.note?.trim() || null, amount: item.amount, categoryId: item.categoryId, accountId: item.accountId };
      habits.set(key, (habit = { card, last: item.date, days: new Set(), score: 0 }));
    }
    if (daysBetween(item.date, today) <= HABIT.within) habit.days.add(item.date);
    // An entry caught up on later says nothing about the time of day it happened.
    const sameTime = toLocalDay(item.createdAt) === item.date && bucket(item.createdAt) === nowBucket;
    habit.score += recency(item, today) * (sameTime ? QUICK_SAME_TIME_BOOST : 1);
  }
  return [...habits.values()]
    .filter((h) => h.days.size >= HABIT.days && daysBetween(h.last, today) <= HABIT.lastUsed)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_QUICK_CARDS)
    .map((h) => h.card);
}

/** The account most expenses were paid from lately (the latest one on a tie), or the first active one. */
export function mainAccount(history: HistoryItem[], activeAccountIds: string[]): string | null {
  const uses = new Map<string, number>();
  for (const t of history) if (t.type === "expense" && activeAccountIds.includes(t.accountId)) uses.set(t.accountId, (uses.get(t.accountId) ?? 0) + 1);
  // History is newest first and the sort keeps ties in order.
  return [...uses].sort((a, b) => b[1] - a[1])[0]?.[0] ?? activeAccountIds[0] ?? null;
}

/**
 * Keeps what a keyboard sends into the amount field to something parseMoney reads: digits, one
 * point, two decimals, no leading zeros. Commas are kept as typed, because "1,5" may be on its way
 * to "1,500": parseMoney decides what they mean. With a point, commas only group digits.
 */
export function cleanAmountInput(text: string): string {
  const typed = text.replace(/^\s*rs\.?/i, "").replace(/[^\d.,]/g, "");
  const [whole, ...rest] = typed.split(".");
  if (rest.length) return `${whole.replace(/,/g, "").replace(/^0+(?=\d)/, "").slice(0, 13) || "0"}.${rest.join("").replace(/,/g, "").slice(0, 2)}`;
  let digits = 0;
  return whole
    .replace(/^,+/, "")
    .replace(/,+/g, ",")
    .replace(/^0+(?=\d)/, "")
    .replace(/\d/g, (d) => (++digits <= 13 ? d : ""));
}
