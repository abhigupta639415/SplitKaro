import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, X } from 'lucide-react';
import { CURRENCIES } from '@shared/money.js';
import { useApp } from '../lib/app.jsx';
import { createGroup } from '../lib/data.js';
import { Page, TopBar } from '../components/ui.jsx';

export const GROUP_EMOJIS = ['🏖️', '🏠', '⛰️', '🍱', '🚗', '🎉', '✈️', '🏏', '🎓', '💼', '🛕', '🧳'];

export default function NewGroup() {
  const { db } = useApp();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(GROUP_EMOJIS[0]);
  const [currency, setCurrency] = useState('INR');
  const [myName, setMyName] = useState(() => localStorage.getItem('splitkaro:lastName') ?? '');
  const [friends, setFriends] = useState(['', '']);
  const [error, setError] = useState('');

  const friendNames = friends.map((f) => f.trim()).filter(Boolean);

  async function submit(e) {
    e.preventDefault();
    if (!name.trim()) return setError('Give the group a name');
    if (!myName.trim()) return setError('Add your own name');
    if (friendNames.length === 0) return setError('Add at least one friend to split with');
    const all = [myName.trim(), ...friendNames].map((n) => n.toLowerCase());
    if (new Set(all).size !== all.length) return setError('Two people have the same name. Add a surname or initial.');
    try {
      localStorage.setItem('splitkaro:lastName', myName.trim());
    } catch {
      /* private mode */
    }
    const id = await createGroup(db, { name, emoji, currency, myName, friendNames });
    navigate(`/g/${id}`, { replace: true });
  }

  return (
    <>
      <TopBar title="New group" back="/" />
      <Page>
        <form onSubmit={submit} className="space-y-6 px-4 pt-5" noValidate>
          <div>
            <label className="label" htmlFor="group-name">
              Group name
            </label>
            <div className="flex gap-2">
              <span className="grid w-14 place-items-center rounded-[0.625rem] border-[1.5px] border-rule bg-sheet text-2xl" aria-hidden="true">
                {emoji}
              </span>
              <input
                id="group-name"
                className="input"
                placeholder="Goa trip, Flat 302…"
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
                autoFocus
              />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Group icon">
              {GROUP_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  role="radio"
                  aria-checked={emoji === em}
                  onClick={() => setEmoji(em)}
                  className={`grid size-10 place-items-center rounded-lg text-xl ${emoji === em ? 'bg-haldi' : 'bg-sheet border border-rule'}`}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label" htmlFor="my-name">
              Your name
            </label>
            <input id="my-name" className="input" placeholder="What friends call you" value={myName} maxLength={40} onChange={(e) => setMyName(e.target.value)} />
          </div>

          <fieldset>
            <legend className="label">Friends in this group</legend>
            <div className="space-y-2">
              {friends.map((f, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    className="input"
                    placeholder={`Friend ${i + 1}`}
                    aria-label={`Friend ${i + 1}`}
                    value={f}
                    maxLength={40}
                    onChange={(e) => setFriends(friends.map((x, j) => (j === i ? e.target.value : x)))}
                  />
                  {friends.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove friend ${i + 1}`}
                      onClick={() => setFriends(friends.filter((_, j) => j !== i))}
                      className="grid w-11 shrink-0 place-items-center rounded-[0.625rem] border-[1.5px] border-rule text-ink-soft"
                    >
                      <X size={18} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setFriends([...friends, ''])} className="btn btn-quiet mt-2 w-full">
              <Plus size={16} /> Add another friend
            </button>
            <p className="mt-2 text-sm text-ink-soft">Friends don't need the app. You can share the group with them later.</p>
          </fieldset>

          <div>
            <label className="label" htmlFor="currency">
              Currency
            </label>
            <select id="currency" className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}, {c.label}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <p role="alert" className="rounded-lg bg-owe/10 px-3 py-2 font-semibold text-owe">
              {error}
            </p>
          )}

          <button type="submit" className="btn btn-primary w-full py-3.5">
            Create group
          </button>
        </form>
      </Page>
    </>
  );
}
