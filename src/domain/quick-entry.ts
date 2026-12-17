// Pure logic behind the add sheet: keypad editing, simple sums, and guessing the category and
// account so that "amount + one tap" is a complete transaction.

import { daysBetween, type LocalDay } from "./dates";
import type { TransactionType } from "./entities/transaction";
import { MAX_AMOUNT, parseMoney } from "./money";

export type KeypadKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "+" | "-" | "back" | "clear";

const MAX_LENGTH = 24;

/** Applies one keypad press to the amount text, refusing input that could never become valid. */
export function pressKey(text: string, key: KeypadKey): string {
  if (key === "clear") return "";
  if (key === "back") return text.slice(0, -1);

  const term = text.split(/[+-]/).pop() ?? "";
  const last = text.at(-1);

  if (key === "+" || key === "-") {
    if (text === "") return text; // amounts can't start negative
    if (last === "+" || last === "-") return text.slice(0, -1) + key; // swap the operator
    return text.length < MAX_LENGTH ? text + key : text;
  }
  if (text.length >= MAX_LENGTH) return text;
  if (key === ".") {
    if (term.includes(".")) return text;
    return text + (term === "" ? "0." : ".");
  }
  // Digit
  if (term.includes(".") && term.split(".")[1].length >= 2) return text; // paise has two digits
  if (term === "0") return text.slice(0, -1) + key; // no leading zeros
  return text + key;
}

/**
 * Value of the amount text in minor units: "120+80" → 20000. A trailing operator is ignored so
 * the total can show while typing. Null for an empty, broken or non-positive result.
 */
export function evaluateAmount(text: string): number | null {
  const expression = text.replace(/[+-]$/, "");
  if (expression === "") return null;
  const parts = expression.split(/([+-])/);
  let total = 0;
  for (let i = 0; i < parts.length; i += 2) {
    const value = parseMoney(parts[i]);
    if (value === null) return null;
    total += parts[i - 1] === "-" ? -value : value;
  }
  return total > 0 && total <= MAX_AMOUNT ? total : null;
}

export const hasOperator = (text: string) => /\d[+-]\d/.test(text);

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

const firstWord = (note: string | null) => note?.trim().toLowerCase().split(/\s+/)[0] ?? "";

/** The category last used with a note that starts with the same word ("swiggy dinner" → Food). */
export function suggestCategoryForNote(note: string, type: TransactionType, history: HistoryItem[]): string | null {
  const word = firstWord(note);
  if (word.length < 2) return null;
  const match = history.find((item) => item.type === type && item.categoryId && firstWord(item.note) === word);
  return match?.categoryId ?? null;
}

/** The account last used with this category, if it's still active; otherwise the fallback. */
export function suggestAccount(
  categoryId: string,
  history: HistoryItem[],
  activeAccountIds: string[],
  fallback: string | null,
): string | null {
  const last = history.find((item) => item.categoryId === categoryId && activeAccountIds.includes(item.accountId));
  if (last) return last.accountId;
  if (fallback && activeAccountIds.includes(fallback)) return fallback;
  return activeAccountIds[0] ?? null;
}

/** Minor units back to keypad text, for editing: 125050 → "1250.50", 120000 → "1200". */
export function minorToInput(minor: number): string {
  const rupees = Math.trunc(minor / 100);
  const paise = minor % 100;
  return paise ? `${rupees}.${String(paise).padStart(2, "0")}` : String(rupees);
}
