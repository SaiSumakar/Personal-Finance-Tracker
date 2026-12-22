// Money is always an integer number of minor units (paise for INR). Floats never hold money.

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(currency: string, fractionDigits: number): Intl.NumberFormat {
  const key = `${currency}:${fractionDigits}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });
    formatters.set(key, f);
  }
  return f;
}

/**
 * Exact display of an amount in minor units: "₹1,42,380", or "₹8,920.50" when there are paise.
 * Negative amounts use a true minus sign: "−₹7,940".
 */
export function formatMoney(minor: number, currency = "INR"): string {
  if (!Number.isSafeInteger(minor)) {
    throw new RangeError(`Money must be an integer of minor units, got ${minor}`);
  }
  const abs = Math.abs(minor);
  const text = formatter(currency, abs % 100 === 0 ? 0 : 2).format(abs / 100);
  return minor < 0 ? `−${text}` : text;
}

/** Largest amount Trace accepts: ₹1 lakh crore, far inside Number.MAX_SAFE_INTEGER even when summed. */
export const MAX_AMOUNT = 100_000_000_000_000;

/**
 * Parses what a person types ("1,250.5", "₹ 499", "12.") into minor units, without floats.
 * Commas group digits ("1,500", "1,00,000"), except one comma before the last one or two digits
 * with no point, which is a comma keyboard's point ("12,50" → 12.50).
 * Returns null for anything that isn't a non-negative amount with at most two decimals.
 */
export function parseMoney(text: string): number | null {
  const bare = text.replace(/[₹\s]/g, "");
  const cleaned = /^\d*,\d{1,2}$/.test(bare) ? bare.replace(",", ".") : bare.replace(/,/g, "");
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!match || (match[1] === "" && !match[2])) return null;

  const rupees = Number(match[1] || "0");
  const paise = Number((match[2] ?? "").padEnd(2, "0"));
  const minor = rupees * 100 + paise;
  return Number.isSafeInteger(minor) && minor <= MAX_AMOUNT ? minor : null;
}

/** Minor units back to keypad text, for editing: 125050 → "1250.50", 120000 → "1200". */
export function minorToInput(minor: number): string {
  const rupees = Math.trunc(minor / 100);
  const paise = minor % 100;
  return paise ? `${rupees}.${String(paise).padStart(2, "0")}` : String(rupees);
}
