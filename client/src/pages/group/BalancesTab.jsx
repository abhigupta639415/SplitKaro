import { Link } from 'react-router-dom';
import { simplifyDebts } from '@shared/balances.js';
import { Avatar, BalanceText, Money, memberName, sortedMembers } from '../../components/ui.jsx';

export default function BalancesTab({ group, meId, balances }) {
  const cur = group.currency;
  const people = sortedMembers(group, meId, { includeRemoved: true }).filter((m) => !m.removed || balances[m.id] !== 0);
  const max = Math.max(1, ...people.map((m) => Math.abs(balances[m.id] ?? 0)));
  const payments = simplifyDebts(balances);

  return (
    <>
      <section aria-labelledby="settle-heading" className="px-4 pt-5">
        <h2 id="settle-heading" className="text-xl font-bold">
          {payments.length === 0 ? 'Everyone is square' : `Settle up in ${payments.length} ${payments.length === 1 ? 'payment' : 'payments'}`}
        </h2>
        <p className="text-sm text-ink-soft">
          {payments.length === 0 ? 'No one owes anything right now.' : 'The fewest payments that clear every balance in the group.'}
        </p>
      </section>

      {payments.length > 0 && (
        <ul className="ledger mt-3">
          {payments.map((p) => (
            <li key={`${p.from}-${p.to}`} className="ledger-row">
              <Avatar name={group.members.find((m) => m.id === p.from)?.name} size={30} />
              <span className="min-w-0">
                <span className="block font-semibold">
                  {memberName(group, p.from, meId)} {p.from === meId ? 'pay' : 'pays'} {memberName(group, p.to, meId, { lower: true })}
                </span>
                <Money amount={p.amount} currency={cur} className="text-lg font-bold" />
              </span>
              <Link
                to={`/g/${group.id}/settle?from=${p.from}&to=${p.to}&amount=${p.amount}`}
                className="btn btn-quiet px-3 py-2 text-sm"
              >
                Mark paid
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h3 className="ledger-head mt-6 font-sans">Each person</h3>
      <ul className="ledger border-t-0">
        {people.map((m) => {
          const v = balances[m.id] ?? 0;
          return (
            <li key={m.id} className="ledger-row">
              <Avatar name={m.name} size={30} />
              <span className="min-w-0">
                <span className="block font-semibold">
                  {m.id === meId ? `${m.name} (you)` : m.name}
                  {m.removed && <span className="ml-1 text-xs text-ink-soft">left the group</span>}
                </span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-rule/60" aria-hidden="true">
                  <span
                    className={`block h-full rounded-full ${v >= 0 ? 'bg-gets' : 'bg-owe'}`}
                    style={{ width: `${(Math.abs(v) / max) * 100}%` }}
                  />
                </span>
              </span>
              <BalanceText amount={v} currency={cur} you={false} className="text-right text-sm" />
            </li>
          );
        })}
      </ul>

      <div className="px-4 pt-5">
        <Link to={`/g/${group.id}/settle`} className="btn btn-quiet w-full">
          Record a payment
        </Link>
      </div>
    </>
  );
}
