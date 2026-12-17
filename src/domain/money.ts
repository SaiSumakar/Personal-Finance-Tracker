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
