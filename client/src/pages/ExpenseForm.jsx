import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CopyPlus, Trash2 } from 'lucide-react';
import { CATEGORIES, SPLIT_TYPES, computeSplits } from '@shared/index.js';
import { toMinor, fromMinor, formatMoney } from '@shared/money.js';
import { useApp, useGroup } from '../lib/app.jsx';
import { saveExpense, deleteExpense, restoreDeleted, today } from '../lib/data.js';
import { showToast } from '../lib/toast.js';
import { Avatar, Empty, Page, Segmented, Sheet, TopBar, sortedMembers } from '../components/ui.jsx';

// Guess the category from what people usually type, until they pick one themselves.
const GUESSES = [
  [/uber|ola|rapido|cab|auto|taxi|train|irctc|flight|bus|metro|petrol|diesel|fuel|toll|parking|scooter|bike/i, 'travel'],
  [/dinner|lunch|breakfast|zomato|swiggy|chai|coffee|biryani|pizza|dosa|thali|food|restaurant|cafe|dhaba|snacks|shack/i, 'food'],
  [/hotel|airbnb|hostel|stay|oyo|homestay|resort|room/i, 'stay'],
  [/blinkit|zepto|instamart|grocer|bigbasket|vegetable|sabzi|milk|kirana|dmart/i, 'groceries'],
  [/\brent\b|deposit|maintenance/i, 'rent'],
  [/electricity|wifi|internet|broadband|bill|recharge|gas|cylinder|water|maid|cook/i, 'bills'],
  [/movie|party|drinks|beer|game|ticket|club|concert|bowling|cricket/i, 'fun'],
  [/amazon|flipkart|myntra|shopping|meesho|ajio|gift/i, 'shopping'],
];
const guessCategory = (text) => GUESSES.find(([re]) => re.test(text))?.[1];

export default function ExpenseForm() {
  const { groupId, expenseId } = useParams();
  const [params] = useSearchParams();
  const data = useGroup(groupId);
  if (data === undefined) return <TopBar back={`/g/${groupId}`} />;
  if (!data.group) return <Missing groupId={groupId} what="group" />;
  const existing = expenseId ? data.expenses.find((e) => e.id === expenseId) : null;
  if (expenseId && !existing) return <Missing groupId={groupId} what="expense" />;
  // "Add again" opens a new expense pre-filled from an old one (?copy=<id>), dated today.
  const template = !expenseId && params.get('copy') ? data.expenses.find((e) => e.id === params.get('copy')) : null;
  return <Form key={expenseId ?? `new-${template?.id ?? ''}`} {...data} existing={existing} template={template} />;
}

function Missing({ groupId, what }) {
  return (
    <>
      <TopBar back={`/g/${groupId}`} title="Not found" />
      <Page>
        <Empty title={`This ${what} isn't here anymore`}>Someone may have deleted it from another phone.</Empty>
      </Page>
    </>
  );
}

function Form({ group, meId, existing, template }) {
  const src = existing ?? template;
  const { db } = useApp();
  const navigate = useNavigate();
  const cur = group.currency;
  const backTo = `/g/${group.id}`;

  const members = useMemo(() => {
    const involved = new Set([src?.paidBy, ...(src?.splits ?? []).map((s) => s.memberId)]);
    return sortedMembers(group, meId, { includeRemoved: true }).filter((m) => !m.removed || involved.has(m.id));
  }, [group, meId, src]);

  const [description, setDescription] = useState(src?.description ?? '');
  const [amountText, setAmountText] = useState(src ? fromMinor(src.amount) : '');
  const [paidBy, setPaidBy] = useState(src?.paidBy ?? meId ?? members[0]?.id);
  const [date, setDate] = useState(existing?.date ?? today());
  const [category, setCategory] = useState(src?.category ?? 'other');
  const categoryTouched = useRef(Boolean(src));
  const [splitType, setSplitType] = useState(src?.splitType ?? 'equal');
  const [note, setNote] = useState(src?.note ?? '');
  const [showErrors, setShowErrors] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Per-person inputs, kept separately for each split type so switching tabs doesn't lose them.
  const [included, setIncluded] = useState(() =>
    src?.splitType === 'equal' ? new Set(src.splits.map((s) => s.memberId)) : new Set(members.map((m) => m.id))
  );
  const initial = (type, pick) =>
    Object.fromEntries(
      members.map((m) => {
        const s = src?.splitType === type ? src.splits.find((x) => x.memberId === m.id) : null;
        return [m.id, s ? pick(s) : ''];
      })
    );
  const [exact, setExact] = useState(() => initial('exact', (s) => fromMinor(s.amount)));
  const [percent, setPercent] = useState(() => initial('percent', (s) => String(s.value ?? '')));
  const [shares, setShares] = useState(() =>
    src?.splitType === 'shares'
      ? initial('shares', (s) => String(s.value ?? ''))
      : Object.fromEntries(members.map((m) => [m.id, '1']))
  );

  // Compare to the actual initial fields (including edit/copy defaults and
  // inactive split tabs), not to whether an input has ever been touched.
  const draft = JSON.stringify([description, amountText, paidBy, date, category, splitType, note, [...included].sort(), exact, percent, shares]);
  const startingDraft = useRef(draft);

  function goBack() {
    if (draft !== startingDraft.current) setConfirmDiscard(true);
    else navigate(backTo);
  }

  useEffect(() => {
    if (!categoryTouched.current) setCategory(guessCategory(description) ?? 'other');
  }, [description]);

  const amount = toMinor(amountText);
  const amountValid = Number.isInteger(amount) && amount > 0;

  const entries = (() => {
    if (splitType === 'equal') return members.filter((m) => included.has(m.id)).map((m) => ({ memberId: m.id }));
    if (splitType === 'exact')
      return members.map((m) => ({ memberId: m.id, value: exact[m.id] === '' ? 0 : toMinor(exact[m.id]) }));
    const src = splitType === 'percent' ? percent : shares;
    return members.map((m) => ({ memberId: m.id, value: src[m.id] === '' ? 0 : Number(src[m.id]) }));
  })();

  const badInput = entries.some((e) => e.value !== undefined && !Number.isFinite(e.value));
  const result = amountValid && !badInput ? computeSplits(amount, splitType, entries, cur) : null;
  const shareOf = Object.fromEntries((result?.splits ?? []).map((s) => [s.memberId, s.amount]));

  const errors = {
    description: !description.trim() ? 'Say what this was for' : null,
    amount: !amountText ? 'Enter the amount' : !amountValid ? 'Use a number like 450 or 99.50' : null,
    split: badInput ? 'One of the values isn’t a number' : result?.error ?? null,
  };
  const valid = !errors.description && !errors.amount && !errors.split;

  // Live hint under exact/percent splits.
  let remaining = null;
  if (amountValid && splitType === 'exact' && !badInput) {
    remaining = amount - entries.reduce((a, e) => a + (e.value || 0), 0);
  }
  const percentLeft =
    splitType === 'percent' && !badInput ? Math.round((100 - entries.reduce((a, e) => a + (e.value || 0), 0)) * 100) / 100 : null;

  async function submit(e) {
    e.preventDefault();
    if (!valid) return setShowErrors(true);
    const keepValue = splitType === 'percent' || splitType === 'shares';
    await saveExpense(db, {
      ...(existing ?? {}),
      groupId: group.id,
      description: description.trim(),
      amount,
      paidBy,
      splitType,
      splits: result.splits.map((s) => {
        const v = entries.find((x) => x.memberId === s.memberId)?.value;
        return keepValue ? { ...s, value: v } : { memberId: s.memberId, amount: s.amount };
      }),
      category,
      date,
      note: note.trim(),
    });
    navigate(backTo, { replace: true });
  }

  const err = (k) =>
    showErrors && errors[k] ? (
      <p className="mt-1.5 text-sm font-semibold text-owe" role="alert">
        {errors[k]}
      </p>
    ) : null;

  return (
    <>
      <TopBar
        back={backTo}
        onBack={goBack}
        title={existing ? 'Edit expense' : 'Add expense'}
        right={
          existing && (
            <button type="button" aria-label="Delete expense" className="grid size-10 place-items-center rounded-full text-owe hover:bg-owe/10" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={20} />
            </button>
          )
        }
      />
      <Page>
        <form onSubmit={submit} noValidate className="space-y-6 px-4 pt-5">
          {template && (
            <p className="rounded-lg bg-haldi-soft px-3 py-2 text-sm">
              Copied from “{template.description}”. It's dated today; check the amount before saving.
            </p>
          )}
          <div className="grid grid-cols-[1fr_9rem] gap-3">
            <div>
              <label className="label" htmlFor="desc">
                What for?
              </label>
              <input id="desc" className="input" value={description} maxLength={100} placeholder="Dinner at the shack" onChange={(e) => setDescription(e.target.value)} autoFocus={!existing} />
              {err('description')}
            </div>
            <div>
              <label className="label" htmlFor="amount">
                Amount
              </label>
              <input
                id="amount"
                className="input num text-right text-lg font-bold"
                inputMode="decimal"
                value={amountText}
                placeholder="0"
                onChange={(e) => setAmountText(e.target.value.replace(/[^\d.,]/g, ''))}
              />
              {err('amount')}
            </div>
          </div>

          <fieldset>
            <legend className="label">Category</legend>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="chip"
                  aria-pressed={category === c.id}
                  onClick={() => {
                    categoryTouched.current = true;
                    setCategory(c.id);
                  }}
                >
                  <span aria-hidden="true">{c.emoji}</span> {c.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="label">Paid by</legend>
            <div className="flex flex-wrap gap-1.5">
              {members
                .filter((m) => !m.removed || m.id === paidBy)
                .map((m) => (
                  <button key={m.id} type="button" className="chip" aria-pressed={paidBy === m.id} onClick={() => setPaidBy(m.id)}>
                    {m.id === meId ? 'You' : m.name}
                  </button>
                ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="label">Split</legend>
            <Segmented label="How to split" value={splitType} onChange={setSplitType} options={SPLIT_TYPES} />
            <ul className="ledger -mx-4 mt-3">
              {members.map((m) => (
                <li key={m.id} className="ledger-row">
                  <Avatar name={m.name} size={30} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{m.id === meId ? `${m.name} (you)` : m.name}</span>
                    <span className="num text-sm text-ink-soft">{shareOf[m.id] ? formatMoney(shareOf[m.id], cur) : '—'}</span>
                  </span>
                  <SplitInput
                    type={splitType}
                    name={m.name}
                    checked={included.has(m.id)}
                    onToggle={() => {
                      const next = new Set(included);
                      next.has(m.id) ? next.delete(m.id) : next.add(m.id);
                      setIncluded(next);
                    }}
                    value={{ exact, percent, shares }[splitType]?.[m.id] ?? ''}
                    onChange={(v) => {
                      const set = { exact: setExact, percent: setPercent, shares: setShares }[splitType];
                      set((prev) => ({ ...prev, [m.id]: v }));
                    }}
                  />
                </li>
              ))}
            </ul>
            {remaining !== null && remaining !== 0 && (
              <p className={`mt-2 text-sm font-semibold ${remaining > 0 ? 'text-ink-soft' : 'text-owe'}`}>
                {remaining > 0 ? `${formatMoney(remaining, cur)} left to assign` : `${formatMoney(-remaining, cur)} over the total`}
              </p>
            )}
            {percentLeft !== null && percentLeft !== 0 && (
              <p className={`mt-2 text-sm font-semibold ${percentLeft > 0 ? 'text-ink-soft' : 'text-owe'}`}>
                {percentLeft > 0 ? `${percentLeft}% left to assign` : `${-percentLeft}% over 100%`}
              </p>
            )}
            {err('split')}
          </fieldset>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="date">
                Date
              </label>
              <input id="date" type="date" className="input" value={date} max="2100-12-31" onChange={(e) => setDate(e.target.value || today())} />
            </div>
            <div>
              <label className="label" htmlFor="note">
                Note <span className="font-normal text-ink-soft">(optional)</span>
              </label>
              <input id="note" className="input" value={note} maxLength={500} placeholder="Table for 6" onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>

          <button type="submit" className="btn btn-primary w-full py-3.5">
            {existing ? 'Save changes' : 'Add expense'}
          </button>
          {existing && (
            <Link to={`/g/${group.id}/expense/new?copy=${existing.id}`} replace className="btn btn-quiet w-full">
              <CopyPlus size={18} /> Add again today
            </Link>
          )}
        </form>
      </Page>

      {confirmDiscard && (
        <Sheet title="Discard unsaved changes?" onClose={() => setConfirmDiscard(false)}>
          <p className="text-ink-soft">You have unsaved changes to this expense. Leaving now will discard them.</p>
          <div className="mt-6 flex gap-3">
            <button type="button" className="btn btn-quiet flex-1" autoFocus onClick={() => setConfirmDiscard(false)}>
              Keep editing
            </button>
            <button type="button" className="btn flex-1 bg-owe text-white" onClick={() => navigate(backTo)}>
              Discard changes
            </button>
          </div>
        </Sheet>
      )}

      {confirmDelete && (
        <Sheet title="Delete this expense?" onClose={() => setConfirmDelete(false)}>
          <p className="text-ink-soft">
            “{existing.description}” for {formatMoney(existing.amount, cur)} will be removed for everyone in the group.
          </p>
          <div className="mt-6 flex gap-3">
            <button type="button" className="btn btn-quiet flex-1" onClick={() => setConfirmDelete(false)}>
              Keep it
            </button>
            <button
              type="button"
              className="btn flex-1 bg-owe text-white"
              onClick={async () => {
                await deleteExpense(db, existing.id);
                showToast({
                  message: `Deleted “${existing.description}”`,
                  action: { label: 'Undo', run: () => restoreDeleted(db, 'expense', existing.id) },
                });
                navigate(backTo, { replace: true });
              }}
            >
              Delete expense
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function SplitInput({ type, name, checked, onToggle, value, onChange }) {
  if (type === 'equal') {
    return (
      <input
        type="checkbox"
        aria-label={`Include ${name}`}
        checked={checked}
        onChange={onToggle}
        className="size-6 accent-[var(--color-ink)]"
      />
    );
  }
  const suffix = type === 'percent' ? '%' : type === 'shares' ? '×' : null;
  return (
    <span className="flex items-center gap-1">
      <input
        className="input num w-24 py-1.5 text-right"
        inputMode="decimal"
        aria-label={`${type === 'exact' ? 'Amount' : type === 'percent' ? 'Percent' : 'Shares'} for ${name}`}
        value={value}
        placeholder="0"
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))}
      />
      {suffix && <span className="w-4 text-ink-soft">{suffix}</span>}
    </span>
  );
}
