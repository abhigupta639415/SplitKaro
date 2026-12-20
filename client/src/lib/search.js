import { CATEGORIES } from '@shared/index.js';
import { fromMinor } from '@shared/money.js';

const categoryLabel = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label.toLowerCase()]));

const normalize = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');

/**
 * Does an expense or payment match what the user typed?
 * Every word must match something: the description, note, category, a person's name,
 * or the amount ("450" finds ₹450 and ₹450.50; "1,200" finds ₹1,200).
 */
export function matchesQuery(item, query, group) {
  const words = normalize(query).replace(/,/g, '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;

  const nameOf = (id) => group.members.find((m) => m.id === id)?.name ?? '';
  const people =
    item.type === 'settlement'
      ? [nameOf(item.from), nameOf(item.to)]
      : [nameOf(item.paidBy), ...(item.splits ?? []).map((s) => nameOf(s.memberId))];
  const haystack = normalize(
    [
      item.description,
      item.note,
      item.type === 'settlement' ? 'payment settle' : categoryLabel[item.category],
      ...people,
    ].join(' ')
  );
  const amount = fromMinor(item.amount);

  return words.every((w) => {
    const numeric = w.replace(/^₹/, '');
    if (/^\d+(\.\d{1,2})?$/.test(numeric)) return amount === numeric || amount.startsWith(`${numeric}.`) || haystack.includes(w);
    return haystack.includes(w);
  });
}
