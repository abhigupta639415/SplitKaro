/**
 * Net balance per member, in minor units.
 * Positive = the group owes them money. Negative = they owe the group.
 * The balances of a group always add up to exactly zero.
 */
export function computeBalances(memberIds, expenses, settlements = []) {
  const bal = Object.fromEntries(memberIds.map((id) => [id, 0]));
  const add = (id, v) => {
    bal[id] = (bal[id] ?? 0) + v;
  };
  for (const e of expenses) {
    if (e.deleted) continue;
    add(e.paidBy, e.amount);
    for (const s of e.splits) add(s.memberId, -s.amount);
  }
  for (const p of settlements) {
    if (p.deleted) continue;
    // `from` handed money to `to`: from's debt shrinks, to is owed less.
    add(p.from, p.amount);
    add(p.to, -p.amount);
  }
  return bal;
}

/**
 * Minimise the number of payments needed to settle a group.
 * Greedy: the biggest debtor pays the biggest creditor until one of them is square.
 * Always needs at most (people - 1) payments.
 *
 * @returns {{from: string, to: string, amount: number}[]}
 */
export function simplifyDebts(balances) {
  const order = (a, b) => (b.v === a.v ? (a.id < b.id ? -1 : 1) : b.v - a.v);
  const creditors = [];
  const debtors = [];
  for (const [id, v] of Object.entries(balances)) {
    if (v > 0) creditors.push({ id, v });
    else if (v < 0) debtors.push({ id, v: -v });
  }
  creditors.sort(order);
  debtors.sort(order);

  const payments = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].v, creditors[j].v);
    payments.push({ from: debtors[i].id, to: creditors[j].id, amount: pay });
    debtors[i].v -= pay;
    creditors[j].v -= pay;
    if (debtors[i].v === 0) i++;
    if (creditors[j].v === 0) j++;
  }
  return payments;
}

/** Totals for the insights tab. */
export function summarize(memberIds, expenses) {
  const paid = Object.fromEntries(memberIds.map((id) => [id, 0]));
  const share = Object.fromEntries(memberIds.map((id) => [id, 0]));
  const byCategory = {};
  const byDay = {};
  let total = 0;
  for (const e of expenses) {
    if (e.deleted) continue;
    total += e.amount;
    paid[e.paidBy] = (paid[e.paidBy] ?? 0) + e.amount;
    for (const s of e.splits) share[s.memberId] = (share[s.memberId] ?? 0) + s.amount;
    byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount;
    byDay[e.date] = (byDay[e.date] ?? 0) + e.amount;
  }
  return { total, paid, share, byCategory, byDay };
}
