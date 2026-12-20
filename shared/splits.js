import { allocate, formatMoney } from './money.js';

export const SPLIT_TYPES = [
  { id: 'equal', label: 'Equal' },
  { id: 'exact', label: 'Exact' },
  { id: 'percent', label: 'Percent' },
  { id: 'shares', label: 'Shares' },
];

const toWeight = (v) => Math.round(Number(v) * 100);

/**
 * Turn what the user typed into concrete per-member amounts.
 *
 * @param {number} amount  total in minor units
 * @param {'equal'|'exact'|'percent'|'shares'} type
 * @param {{memberId: string, value?: number}[]} entries
 *   equal:   members to include (value ignored)
 *   exact:   value = minor units owed by that member
 *   percent: value = 0-100
 *   shares:  value = relative weight, e.g. 2 for a couple
 * @returns {{ splits: {memberId: string, amount: number}[], error: string | null }}
 */
export function computeSplits(amount, type, entries, currency = 'INR') {
  const fail = (error) => ({ splits: [], error });
  if (!Number.isInteger(amount) || amount <= 0) return fail('Enter an amount greater than zero');

  if (type === 'equal') {
    if (entries.length === 0) return fail('Pick at least one person to split with');
    const parts = allocate(amount, entries.map(() => 1));
    return { splits: entries.map((e, i) => ({ memberId: e.memberId, amount: parts[i] })), error: null };
  }

  const used = entries.filter((e) => Number(e.value) > 0);
  if (entries.some((e) => !Number.isFinite(Number(e.value)) || Number(e.value) < 0)) {
    return fail('Values cannot be negative');
  }
  if (used.length === 0) return fail('Give at least one person a share');

  if (type === 'exact') {
    if (used.some((e) => !Number.isInteger(Number(e.value)))) return fail('Amounts can have at most 2 decimals');
    const sum = used.reduce((a, e) => a + Number(e.value), 0);
    if (sum !== amount) {
      const diff = amount - sum;
      return fail(
        diff > 0
          ? `${formatMoney(diff, currency)} still left to assign`
          : `${formatMoney(-diff, currency)} more than the total`
      );
    }
    return { splits: used.map((e) => ({ memberId: e.memberId, amount: Number(e.value) })), error: null };
  }

  if (type === 'percent') {
    const weights = used.map((e) => toWeight(e.value));
    const sum = weights.reduce((a, w) => a + w, 0);
    if (sum !== 100_00) return fail(`Percentages add up to ${sum / 100}%, not 100%`);
    const parts = allocate(amount, weights);
    return { splits: used.map((e, i) => ({ memberId: e.memberId, amount: parts[i] })), error: null };
  }

  if (type === 'shares') {
    const weights = used.map((e) => toWeight(e.value));
    const parts = allocate(amount, weights);
    return { splits: used.map((e, i) => ({ memberId: e.memberId, amount: parts[i] })), error: null };
  }

  return fail(`Unknown split type "${type}"`);
}
