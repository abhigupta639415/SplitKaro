import { formatMoney } from '@shared/money.js';

/**
 * A plain-text settle-up summary for WhatsApp or any chat app.
 * Uses real names (not "You"), because it is read by everyone in the group.
 */
export function settleUpText(group, payments, totalSpent, origin) {
  const name = (id) => group.members.find((m) => m.id === id)?.name ?? 'Someone';
  const money = (v) => formatMoney(v, group.currency);
  const lines = [`${group.emoji} ${group.name}: settle up`, `Total spent: ${money(totalSpent)}`, ''];

  if (payments.length === 0) lines.push('Everyone is square. Nobody owes anything 🎉');
  else {
    lines.push(payments.length === 1 ? 'One payment clears everything:' : `${payments.length} payments clear everything:`);
    for (const p of payments) lines.push(`• ${name(p.from)} pays ${name(p.to)} ${money(p.amount)}`);
  }

  if (group.code && origin) lines.push('', `See the details in SplitKaro: ${origin}/join/${group.code}`);
  return lines.join('\n');
}

export const whatsappLink = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;
