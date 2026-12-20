// All money is stored as integers in the currency's minor unit (paise for INR).
// Never do arithmetic on floating-point rupees: 0.1 + 0.2 !== 0.3.

export const CURRENCIES = [
  { code: 'INR', label: 'Indian Rupee' },
  { code: 'USD', label: 'US Dollar' },
  { code: 'EUR', label: 'Euro' },
  { code: 'GBP', label: 'British Pound' },
  { code: 'AED', label: 'UAE Dirham' },
  { code: 'THB', label: 'Thai Baht' },
  { code: 'SGD', label: 'Singapore Dollar' },
  { code: 'NPR', label: 'Nepalese Rupee' },
];

export const MAX_AMOUNT = 100_000_000_00; // 10 crore in minor units — sanity cap

/**
 * Parse user input like "1,234.5" or "₹ 99" into minor units (12345 / 9900).
 * Returns NaN for anything that is not a non-negative amount with at most 2 decimals.
 */
export function toMinor(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) return NaN;
    return Math.round(input * 100);
  }
  const s = String(input ?? '')
    .replace(/[,\s₹$€£]/g, '')
    .trim();
  if (!/^\d+(\.\d{0,2})?$/.test(s) && !/^\.\d{1,2}$/.test(s)) return NaN;
  const [whole, frac = ''] = s.split('.');
  return Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
}

/** 12345 -> "123.45", 9900 -> "99" (for pre-filling inputs). */
export function fromMinor(minor) {
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return frac === 0 ? `${sign}${whole}` : `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

const formatterCache = new Map();
function formatter(currency, fractionDigits) {
  const key = `${currency}:${fractionDigits}`;
  if (!formatterCache.has(key)) {
    let f;
    try {
      f = new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency,
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
      });
    } catch {
      f = new Intl.NumberFormat('en-IN', {
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
      });
    }
    formatterCache.set(key, f);
  }
  return formatterCache.get(key);
}

/** formatMoney(123450) -> "₹1,234.50"; whole amounts drop the decimals: "₹1,200". */
export function formatMoney(minor, currency = 'INR', { absolute = false } = {}) {
  const value = absolute ? Math.abs(minor) : minor;
  const digits = value % 100 === 0 ? 0 : 2;
  return formatter(currency, digits).format(value / 100);
}

/**
 * Distribute `amount` (integer) across integer `weights` using the largest-remainder
 * method, so the parts always add up to exactly `amount`. Ties go to the earlier index,
 * which keeps results deterministic on every device.
 */
export function allocate(amount, weights) {
  const total = weights.reduce((a, w) => a + BigInt(w), 0n);
  if (total <= 0n) throw new Error('Weights must add up to more than zero');
  const big = BigInt(amount);
  const parts = weights.map((w) => (big * BigInt(w)) / total);
  const remainders = weights.map((w, i) => ({ i, r: (big * BigInt(w)) % total }));
  let left = big - parts.reduce((a, p) => a + p, 0n);
  remainders.sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1));
  for (let k = 0; left > 0n; k++, left--) parts[remainders[k].i] += 1n;
  return parts.map(Number);
}
