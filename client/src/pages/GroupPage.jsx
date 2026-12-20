import { lazy, Suspense } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Plus, AlertTriangle } from 'lucide-react';
import { computeBalances } from '@shared/balances.js';
import { useApp, useGroup } from '../lib/app.jsx';
import { setMeta } from '../lib/db.js';
import { Avatar, Empty, Fab, Page, Segmented, SyncBadge, TopBar, sortedMembers } from '../components/ui.jsx';
import ExpensesTab from './group/ExpensesTab.jsx';
import BalancesTab from './group/BalancesTab.jsx';
import SettingsTab from './group/SettingsTab.jsx';

// Charts are the heaviest part of the app, so they load only when opened.
const InsightsTab = lazy(() => import('./group/InsightsTab.jsx'));

const TABS = [
  { id: 'expenses', label: 'Expenses' },
  { id: 'balances', label: 'Balances' },
  { id: 'insights', label: 'Insights' },
  { id: 'settings', label: 'Settings' },
];

export default function GroupPage() {
  const { groupId } = useParams();
  const data = useGroup(groupId);
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'expenses';

  if (data === undefined) return <TopBar back="/" />;
  if (!data.group) {
    return (
      <>
        <TopBar title="Group not found" back="/" />
        <Page>
          <Empty
            title="This group isn't on this device"
            action={
              <Link to="/join" className="btn btn-primary">
                Join with a code
              </Link>
            }
          >
            It may have been deleted, or you haven't joined it yet.
          </Empty>
        </Page>
      </>
    );
  }

  const { group, expenses, settlements, meId, problem } = data;
  const balances = computeBalances(
    group.members.map((m) => m.id),
    expenses,
    settlements
  );
  const ctx = { group, expenses, settlements, meId, balances };

  return (
    <>
      <TopBar
        back="/"
        title={
          <span>
            <span aria-hidden="true">{group.emoji} </span>
            {group.name}
          </span>
        }
        right={<SyncBadge />}
      >
        <div className="mx-auto max-w-xl px-3 pb-2">
          <Segmented
            label="Group sections"
            value={tab}
            options={TABS}
            onChange={(id) => setParams(id === 'expenses' ? {} : { tab: id }, { replace: true })}
          />
        </div>
      </TopBar>
      <Page>
        {problem === 'not_found' && (
          <p className="mx-4 mt-4 flex gap-2 rounded-lg bg-owe/10 p-3 text-sm text-owe">
            <AlertTriangle size={18} className="shrink-0" aria-hidden="true" />
            The server no longer has this group, so changes here aren't reaching your friends. Your data is safe on this
            device. Share it again from Settings to get a new code.
          </p>
        )}
        {!meId && <WhoAreYou group={group} />}
        {tab === 'expenses' && <ExpensesTab {...ctx} />}
        {tab === 'balances' && <BalancesTab {...ctx} />}
        {tab === 'insights' && (
          <Suspense fallback={<p className="p-6 text-ink-soft">Loading charts…</p>}>
            <InsightsTab {...ctx} />
          </Suspense>
        )}
        {tab === 'settings' && <SettingsTab {...ctx} />}
      </Page>
      {tab === 'expenses' && (
        <Fab to={`/g/${group.id}/expense/new`}>
          <Plus size={20} /> Add expense
        </Fab>
      )}
    </>
  );
}

/** After joining someone else's group, the app needs to know which member you are. */
function WhoAreYou({ group }) {
  const { db } = useApp();
  return (
    <section className="mx-4 mt-4 rounded-xl border-[1.5px] border-haldi bg-haldi-soft p-4">
      <h2 className="text-lg font-bold">Which one is you?</h2>
      <p className="text-sm text-ink-soft">So we can show what you owe and what you get back.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {sortedMembers(group).map((m) => (
          <button key={m.id} type="button" className="chip" onClick={() => setMeta(db, `me:${group.id}`, m.id)}>
            <Avatar name={m.name} size={22} /> {m.name}
          </button>
        ))}
      </div>
    </section>
  );
}
