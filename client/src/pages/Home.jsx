import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Download, Users, WifiOff } from 'lucide-react';
import { computeBalances } from '@shared/balances.js';
import { formatMoney } from '@shared/money.js';
import { useApp, useInstallPrompt } from '../lib/app.jsx';
import { BalanceText, Page, SyncBadge, TopBar } from '../components/ui.jsx';

function useGroupSummaries() {
  const { db } = useApp();
  return useLiveQuery(async () => {
    const groups = (await db.groups.toArray()).filter((g) => !g.deleted);
    const rows = await Promise.all(
      groups.map(async (g) => {
        const [expenses, settlements, me] = await Promise.all([
          db.expenses.where('groupId').equals(g.id).toArray(),
          db.settlements.where('groupId').equals(g.id).toArray(),
          db.meta.get(`me:${g.id}`),
        ]);
        const bal = computeBalances(
          g.members.map((m) => m.id),
          expenses,
          settlements
        );
        const lastActivity = Math.max(g.updatedAt, ...expenses.map((e) => e.updatedAt), ...settlements.map((s) => s.updatedAt));
        return { group: g, myBalance: me ? bal[me.value] ?? 0 : null, lastActivity };
      })
    );
    return rows.sort((a, b) => b.lastActivity - a.lastActivity);
  }, []);
}

export default function Home() {
  const rows = useGroupSummaries();
  const install = useInstallPrompt();

  // Totals per currency, only for groups where we know who "you" are.
  const totals = {};
  for (const r of rows ?? []) {
    if (r.myBalance == null) continue;
    const t = (totals[r.group.currency] ??= { gets: 0, owes: 0 });
    if (r.myBalance > 0) t.gets += r.myBalance;
    else t.owes -= r.myBalance;
  }

  return (
    <>
      <TopBar
        title={
          <span className="font-display text-xl font-extrabold tracking-tight">
            Split<span className="text-margin">Karo</span>
          </span>
        }
        right={
          <div className="flex items-center gap-2">
            {install && (
              <button type="button" onClick={install} className="btn btn-quiet px-3 py-1.5 text-xs">
                <Download size={14} /> Install
              </button>
            )}
            <SyncBadge />
          </div>
        }
      />
      <Page>
        {rows && rows.length > 0 && (
          <section className="px-4 pt-6 pb-5" aria-label="Your total balance">
            {Object.entries(totals).map(([currency, t]) => (
              <div key={currency} className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
                <p>
                  <span className="block text-sm font-semibold text-ink-soft">You get back</span>
                  <span className="num text-3xl font-bold text-gets">{formatMoney(t.gets, currency)}</span>
                </p>
                <p>
                  <span className="block text-sm font-semibold text-ink-soft">You owe</span>
                  <span className="num text-3xl font-bold text-owe">{formatMoney(t.owes, currency)}</span>
                </p>
              </div>
            ))}
          </section>
        )}

        {rows && rows.length === 0 && <Welcome />}

        {rows && rows.length > 0 && (
          <>
            <div className="ledger-head">Your groups</div>
            <ul className="ledger">
              {rows.map(({ group, myBalance }) => (
                <li key={group.id}>
                  <Link to={`/g/${group.id}`} className="ledger-row hover:bg-haldi-soft/50">
                    <span className="text-2xl" aria-hidden="true">
                      {group.emoji}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{group.name}</span>
                      <span className="flex items-center gap-1 text-sm text-ink-soft">
                        <Users size={13} aria-hidden="true" />
                        {group.members.filter((m) => !m.removed).length} people
                        {!group.code && (
                          <span className="ml-1 rounded bg-rule/70 px-1.5 text-xs font-semibold">only on this device</span>
                        )}
                      </span>
                    </span>
                    <span className="text-right text-sm">
                      {myBalance == null ? (
                        <span className="text-ink-soft">pick who you are</span>
                      ) : (
                        <BalanceText amount={myBalance} currency={group.currency} />
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex gap-3 px-4 pt-5">
              <Link to="/new" className="btn btn-primary flex-1">
                <Plus size={18} /> New group
              </Link>
              <Link to="/join" className="btn btn-quiet flex-1">
                Join with code
              </Link>
            </div>
          </>
        )}
      </Page>
    </>
  );
}

function Welcome() {
  return (
    <section className="px-4 pt-8">
      <h2 className="text-[2.5rem] leading-[1.05] font-extrabold">
        Keep the hisaab.
        <br />
        Skip the awkward maths.
      </h2>
      <p className="mt-4 max-w-md text-lg text-ink-soft">
        Add what everyone spent on a trip or in the flat. SplitKaro works out who owes whom in the fewest payments.
      </p>

      <ol className="ledger mt-8">
        {[
          ['Make a group', 'Goa trip, Flat 302, office lunch. Add your friends by name.'],
          ['Add expenses', 'Split equally, by exact amounts, percentages or shares.'],
          ['Settle up', 'See the shortest list of payments that squares everyone.'],
        ].map(([title, text], i) => (
          <li key={title} className="ledger-row">
            <span className="num text-lg font-bold text-margin">{i + 1}</span>
            <span>
              <span className="block font-bold">{title}</span>
              <span className="text-sm text-ink-soft">{text}</span>
            </span>
            <span />
          </li>
        ))}
      </ol>

      <p className="mt-5 flex items-start gap-2 text-sm text-ink-soft">
        <WifiOff size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        No signal at the beach? Keep adding expenses. Everything is saved on your phone and syncs once you're back online.
      </p>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link to="/new" className="btn btn-primary flex-1 py-3.5">
          <Plus size={18} /> Make your first group
        </Link>
        <Link to="/join" className="btn btn-quiet flex-1 py-3.5">
          I have a group code
        </Link>
      </div>
    </section>
  );
}
