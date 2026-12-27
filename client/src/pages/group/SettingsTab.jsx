import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, Share2, Check, UserPlus, Pencil, RotateCcw, UserMinus, Download } from 'lucide-react';
import { useApp, useSyncState } from '../../lib/app.jsx';
import { setMeta } from '../../lib/db.js';
import { addMember, deleteGroup, purgeGroup, updateGroup, updateMember } from '../../lib/data.js';
import { Avatar, Sheet, sortedMembers } from '../../components/ui.jsx';
import { GROUP_EMOJIS } from '../NewGroup.jsx';
import { downloadCsv } from '../../lib/csv.js';
import { UPI_PATTERN, normalizeUpi } from '@shared/index.js';

export default function SettingsTab({ group, expenses, settlements, meId, balances }) {
  return (
    <div className="space-y-8 px-4 pt-5">
      <ShareSection group={group} />
      <DetailsSection key={group.name} group={group} />
      <PeopleSection group={group} meId={meId} balances={balances} />
      <ExportSection group={group} expenses={expenses} settlements={settlements} />
      <DangerSection group={group} />
      <p className="pb-6 text-center text-xs text-ink-soft">SplitKaro {__APP_VERSION__}</p>
    </div>
  );
}

function Section({ title, children, id }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-3 text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function ShareSection({ group }) {
  const { engine } = useApp();
  const { status } = useSyncState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  if (!group.code) {
    return (
      <Section title="Share with friends" id="share-h">
        <p className="text-ink-soft">
          Right now this group lives only on this device. Share it and friends can add expenses from their own phones.
          You'll get a 6-letter code to send them.
        </p>
        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-owe/10 px-3 py-2 font-semibold text-owe">
            {error}
          </p>
        )}
        <button
          type="button"
          className="btn btn-primary mt-3 w-full"
          disabled={busy || status === 'offline'}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              await engine.share(group.id);
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Share2 size={18} /> {busy ? 'Sharing…' : status === 'offline' ? 'Connect to the internet to share' : 'Share group'}
        </button>
      </Section>
    );
  }

  const link = `${window.location.origin}/join/${group.code}`;
  const message = `Join "${group.name}" on SplitKaro to add our expenses: ${link} (code ${group.code})`;
  return (
    <Section title="Share with friends" id="share-h">
      <div className="rounded-xl border-[1.5px] border-rule bg-sheet p-4 text-center">
        <p className="text-sm font-semibold text-ink-soft">Group code</p>
        <p className="num text-4xl font-extrabold tracking-[0.3em]">{group.code}</p>
        <p className="mt-1 text-sm break-all text-ink-soft">{link}</p>
      </div>
      <div className="mt-3 flex gap-3">
        <button
          type="button"
          className="btn btn-quiet flex-1"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(message);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              /* clipboard blocked */
            }
          }}
        >
          {copied ? <Check size={18} /> : <Copy size={18} />} {copied ? 'Copied' : 'Copy invite'}
        </button>
        {typeof navigator !== 'undefined' && navigator.share && (
          <button
            type="button"
            className="btn btn-primary flex-1"
            onClick={() => navigator.share({ title: `Join ${group.name}`, text: message }).catch(() => {})}
          >
            <Share2 size={18} /> Send invite
          </button>
        )}
      </div>
    </Section>
  );
}

function DetailsSection({ group }) {
  const { db } = useApp();
  const [name, setName] = useState(group.name);
  const changed = name.trim() && name.trim() !== group.name;
  return (
    <Section title="Group details" id="details-h">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (changed) updateGroup(db, group.id, { name: name.trim() });
        }}
      >
        <label htmlFor="rename-group" className="sr-only">
          Group name
        </label>
        <input id="rename-group" className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn btn-primary" disabled={!changed}>
          Save
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Group icon">
        {GROUP_EMOJIS.map((em) => (
          <button
            key={em}
            type="button"
            role="radio"
            aria-checked={group.emoji === em}
            onClick={() => updateGroup(db, group.id, { emoji: em })}
            className={`grid size-10 place-items-center rounded-lg text-xl ${group.emoji === em ? 'bg-haldi' : 'border border-rule bg-sheet'}`}
          >
            {em}
          </button>
        ))}
      </div>
    </Section>
  );
}

function PeopleSection({ group, meId, balances }) {
  const { db } = useApp();
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const members = sortedMembers(group, meId, { includeRemoved: true });
  const taken = (name, exceptId) =>
    group.members.some((m) => m.id !== exceptId && !m.removed && m.name.toLowerCase() === name.trim().toLowerCase());

  return (
    <Section title="People" id="people-h">
      <ul className="ledger -mx-4">
        {members.map((m) => (
          <li key={m.id} className="ledger-row">
            <Avatar name={m.name} size={30} />
            {editing?.id === m.id ? (
              <form
                className="grid gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!editing.name.trim()) return;
                  if (taken(editing.name, m.id)) return setError('Someone in the group already has that name');
                  const upi = normalizeUpi(editing.upi);
                  if (upi && !UPI_PATTERN.test(upi)) return setError('That UPI ID doesn’t look right. It should look like name@okaxis.');
                  updateMember(db, group.id, m.id, { name: editing.name.trim(), upi: upi || undefined });
                  setEditing(null);
                  setError('');
                }}
              >
                <input
                  className="input py-1.5"
                  aria-label={`New name for ${m.name}`}
                  value={editing.name}
                  maxLength={40}
                  autoFocus
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                />
                <input
                  className="input py-1.5"
                  aria-label={`UPI ID for ${m.name}`}
                  placeholder="UPI ID (optional), e.g. asha@okaxis"
                  value={editing.upi}
                  maxLength={100}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck="false"
                  inputMode="email"
                  onChange={(e) => setEditing({ ...editing, upi: e.target.value })}
                />
                <button className="btn btn-primary px-3 py-1.5 text-sm" type="submit">
                  Save
                </button>
              </form>
            ) : (
              <span className="min-w-0">
                <span className={m.removed ? 'text-ink-soft line-through' : 'font-semibold'}>
                  {m.name}
                  {m.id === meId && <span className="ml-1 font-normal text-ink-soft">(you)</span>}
                </span>
                {m.upi && <span className="block truncate text-xs text-ink-soft">UPI: {m.upi}</span>}
              </span>
            )}
            <span className="flex gap-1">
              {editing?.id !== m.id && !m.removed && (
                <button
                  type="button"
                  aria-label={`Rename ${m.name}`}
                  className="grid size-9 place-items-center rounded-full text-ink-soft hover:bg-rule/60"
                  onClick={() => setEditing({ id: m.id, name: m.name, upi: m.upi ?? '' })}
                >
                  <Pencil size={16} />
                </button>
              )}
              {!m.removed && m.id !== meId && (
                <button
                  type="button"
                  aria-label={`Remove ${m.name}`}
                  title={balances[m.id] ? 'Settle their balance before removing them' : 'Remove from group'}
                  disabled={balances[m.id] !== 0}
                  className="grid size-9 place-items-center rounded-full text-ink-soft hover:bg-rule/60 disabled:opacity-30"
                  onClick={() => updateMember(db, group.id, m.id, { removed: true })}
                >
                  <UserMinus size={16} />
                </button>
              )}
              {m.removed && (
                <button
                  type="button"
                  aria-label={`Bring ${m.name} back`}
                  className="grid size-9 place-items-center rounded-full text-ink-soft hover:bg-rule/60"
                  onClick={() => updateMember(db, group.id, m.id, { removed: false })}
                >
                  <RotateCcw size={16} />
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-ink-soft">
        Tap the pencil to rename someone or add their UPI ID, so others can pay them in one tap. People can be removed
        once their balance is settled.
      </p>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!newName.trim()) return;
          if (taken(newName)) return setError('Someone in the group already has that name');
          addMember(db, group.id, newName);
          setNewName('');
          setError('');
        }}
      >
        <label htmlFor="add-person" className="sr-only">
          Name of person to add
        </label>
        <input id="add-person" className="input" placeholder="Add a person" value={newName} maxLength={40} onChange={(e) => setNewName(e.target.value)} />
        <button type="submit" className="btn btn-primary" disabled={!newName.trim()}>
          <UserPlus size={18} /> Add
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-owe">
          {error}
        </p>
      )}

      <label htmlFor="whoami" className="label mt-6">
        Which one is you on this device?
      </label>
      <select id="whoami" className="input" value={meId ?? ''} onChange={(e) => setMeta(db, `me:${group.id}`, e.target.value)}>
        <option value="" disabled>
          Pick your name
        </option>
        {members
          .filter((m) => !m.removed)
          .map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
      </select>
    </Section>
  );
}

function ExportSection({ group, expenses, settlements }) {
  const count = expenses.length + settlements.length;
  return (
    <Section title="Export" id="export-h">
      <p className="text-ink-soft">
        Download every expense and payment as a CSV file. It opens in Excel or Google Sheets, with a column for each
        person's share.
      </p>
      <button
        type="button"
        className="btn btn-quiet mt-3 w-full"
        disabled={count === 0}
        onClick={() => downloadCsv(group, expenses, settlements)}
      >
        <Download size={18} /> {count === 0 ? 'Nothing to export yet' : `Download CSV (${count} ${count === 1 ? 'entry' : 'entries'})`}
      </button>
    </Section>
  );
}

function DangerSection({ group }) {
  const { db } = useApp();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(null);

  const actions = {
    leave: {
      title: 'Remove from this device?',
      text: 'The group stays on the server and on your friends’ phones. You can join again with the code.',
      button: 'Remove from this device',
      run: () => purgeGroup(db, group.id),
    },
    delete: {
      title: group.code ? 'Delete for everyone?' : 'Delete this group?',
      text: group.code
        ? 'All expenses and payments in this group are deleted on every phone. This can’t be undone.'
        : 'All expenses and payments in this group are deleted. This can’t be undone.',
      button: group.code ? 'Delete for everyone' : 'Delete group',
      run: () => deleteGroup(db, group.id),
    },
  };
  const a = confirm && actions[confirm];

  return (
    <Section title="Leave or delete" id="danger-h">
      <div className="flex flex-col gap-2">
        {group.code && (
          <button type="button" className="btn btn-quiet" onClick={() => setConfirm('leave')}>
            Remove from this device
          </button>
        )}
        <button type="button" className="btn btn-danger" onClick={() => setConfirm('delete')}>
          {actions.delete.button}
        </button>
      </div>
      {a && (
        <Sheet title={a.title} onClose={() => setConfirm(null)}>
          <p className="text-ink-soft">{a.text}</p>
          <div className="mt-6 flex gap-3">
            <button type="button" className="btn btn-quiet flex-1" onClick={() => setConfirm(null)}>
              Keep group
            </button>
            <button
              type="button"
              className="btn flex-1 bg-owe text-white"
              onClick={async () => {
                await a.run();
                navigate('/', { replace: true });
              }}
            >
              {a.button}
            </button>
          </div>
        </Sheet>
      )}
    </Section>
  );
}
