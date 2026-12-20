import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightLeft, Search, X } from 'lucide-react';
import { CATEGORIES } from '@shared/index.js';
import { formatMoney } from '@shared/money.js';
import { useApp } from '../../lib/app.jsx';
import { deleteSettlement, restoreDeleted } from '../../lib/data.js';
import { showToast } from '../../lib/toast.js';
import { matchesQuery } from '../../lib/search.js';
import { Empty, Money, MyBalanceBand, Sheet, memberName } from '../../components/ui.jsx';

const categoryEmoji = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.emoji]));

export function formatDay(iso) {
  const d = new Date(`${iso}T00:00:00`);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  const same = (a, b) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'Today';
  if (same(d, yest)) return 'Yesterday';
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
}

export default function ExpensesTab({ group, expenses, settlements, meId, balances }) {
  const [openSettlement, setOpenSettlement] = useState(null);
  const [query, setQuery] = useState('');
  const { db } = useApp();
  const cur = group.currency;

  const items = [
    ...expenses.map((e) => ({ type: 'expense', ...e })),
    ...settlements.map((s) => ({ type: 'settlement', ...s })),
  ].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
  const shown = query.trim() ? items.filter((item) => matchesQuery(item, query, group)) : items;
  const shownSpend = shown.filter((i) => i.type === 'expense').reduce((sum, e) => sum + e.amount, 0);

  const days = [];
  for (const item of shown) {
    if (days.at(-1)?.date !== item.date) days.push({ date: item.date, items: [] });
    days.at(-1).items.push(item);
  }

  return (
    <>
      <MyBalanceBand balance={meId ? balances[meId] ?? 0 : null} currency={cur} />
      {items.length === 0 ? (
        <Empty
          title="Nothing spent yet"
          action={
            <Link to={`/g/${group.id}/expense/new`} className="btn btn-primary">
              Add the first expense
            </Link>
          }
        >
          Add a bill, a cab, a dinner. SplitKaro keeps the running total for everyone.
        </Empty>
      ) : (
        <>
          {items.length > 3 && (
            <div className="px-4 pt-4 pb-3">
              <label htmlFor="expense-search" className="sr-only">
                Search expenses
              </label>
              <div className="relative">
                <Search size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft" aria-hidden="true" />
                <input
                  id="expense-search"
                  type="search"
                  className="input pl-10"
                  placeholder="Search by what, who or amount"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && !e.nativeEvent.isComposing) setQuery('')
                  }}
                  autoComplete="off"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-ink-soft hover:bg-rule/60"
                    onClick={() => setQuery('')}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              {query.trim() && (
                <p className="mt-2 text-sm text-ink-soft" role="status">
                  {shown.length === 0
                    ? `Nothing matches “${query.trim()}”.`
                    : `${shown.length} ${shown.length === 1 ? 'match' : 'matches'}${shownSpend ? `, ${formatMoney(shownSpend, cur)} spent` : ''}`}
                </p>
              )}
            </div>
          )}
        {days.map((day) => (
          <section key={day.date} aria-label={formatDay(day.date)}>
            <h3 className="ledger-head font-sans">{formatDay(day.date)}</h3>
            <ul className="ledger border-t-0">
              {day.items.map((item) =>
                item.type === 'expense' ? (
                  <ExpenseRow key={item.id} e={item} group={group} meId={meId} />
                ) : (
                  <li key={item.id}>
                    <button type="button" className="ledger-row w-full text-left hover:bg-haldi-soft/50" onClick={() => setOpenSettlement(item)}>
                      <ArrowRightLeft size={20} className="text-gets" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block font-semibold">
                          {memberName(group, item.from, meId)} paid {memberName(group, item.to, meId, { lower: true })}
                        </span>
                        <span className="text-sm text-ink-soft">Payment{item.note ? `, ${item.note}` : ''}</span>
                      </span>
                      <Money amount={item.amount} currency={cur} className="font-bold text-gets" />
                    </button>
                  </li>
                )
              )}
            </ul>
          </section>
        ))}
        </>
      )}

      {openSettlement && (
        <Sheet title="Payment" onClose={() => setOpenSettlement(null)}>
          <p className="text-lg">
            {memberName(group, openSettlement.from, meId)} paid {memberName(group, openSettlement.to, meId, { lower: true })}{' '}
            <strong className="num">{formatMoney(openSettlement.amount, cur)}</strong> on {formatDay(openSettlement.date)}.
          </p>
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              className="btn btn-danger flex-1"
              onClick={async () => {
                const deleted = openSettlement;
                await deleteSettlement(db, deleted.id);
                showToast({
                  message: `Deleted payment of ${formatMoney(deleted.amount, cur)}`,
                  action: { label: 'Undo', run: () => restoreDeleted(db, 'settlement', deleted.id) },
                });
                setOpenSettlement(null);
              }}
            >
              Delete payment
            </button>
            <button type="button" className="btn btn-primary flex-1" onClick={() => setOpenSettlement(null)}>
              Close
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function ExpenseRow({ e, group, meId }) {
  const cur = group.currency;
  const myShare = e.splits.find((s) => s.memberId === meId)?.amount ?? 0;
  let effect = null;
  if (meId) {
    if (e.paidBy === meId) {
      const lent = e.amount - myShare;
      effect = lent > 0 ? <span className="text-gets">you lent {formatMoney(lent, cur)}</span> : <span className="text-ink-soft">just you</span>;
    } else if (myShare > 0) {
      effect = <span className="text-owe">you borrowed {formatMoney(myShare, cur)}</span>;
    } else {
      effect = <span className="text-ink-soft">not involved</span>;
    }
  }
  return (
    <li>
      <Link to={`/g/${group.id}/expense/${e.id}`} className="ledger-row hover:bg-haldi-soft/50">
        <span className="text-xl" aria-hidden="true">
          {categoryEmoji[e.category] ?? '📦'}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-semibold">
            {e.description}
            {e.dirty && group.code ? (
              <span className="ml-1.5 align-middle text-xs font-semibold text-ink-soft" title="Saved on this device, not synced yet">
                ●
              </span>
            ) : null}
          </span>
          <span className="text-sm text-ink-soft">
            {memberName(group, e.paidBy, meId)} paid <Money amount={e.amount} currency={cur} />
          </span>
        </span>
        <span className="text-right text-sm font-semibold">{effect}</span>
      </Link>
    </li>
  );
}
