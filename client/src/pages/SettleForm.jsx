import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowDown } from 'lucide-react';
import { toMinor, fromMinor, formatMoney } from '@shared/money.js';
import { useApp, useGroup } from '../lib/app.jsx';
import { saveSettlement, today } from '../lib/data.js';
import { entryDateError, latestEntryDate } from '../lib/entry-date.js';
import { computeBalances, simplifyDebts } from '@shared/balances.js';
import { Page, TopBar, sortedMembers } from '../components/ui.jsx';

export default function SettleForm() {
  const { groupId } = useParams();
  const data = useGroup(groupId);
  if (!data?.group) return <TopBar back={`/g/${groupId}?tab=balances`} />;
  return <Form {...data} />;
}

function Form({ group, expenses, settlements, meId }) {
  const { db } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const backTo = `/g/${group.id}?tab=balances`;
  const members = sortedMembers(group, meId);

  // Default to the first suggested payment that involves you, if any.
  const suggestion = (() => {
    const payments = simplifyDebts(
      computeBalances(
        group.members.map((m) => m.id),
        expenses,
        settlements
      )
    );
    return payments.find((p) => p.from === meId || p.to === meId) ?? payments[0];
  })();

  const [from, setFrom] = useState(params.get('from') ?? suggestion?.from ?? meId ?? members[0]?.id);
  const [to, setTo] = useState(params.get('to') ?? suggestion?.to ?? members.find((m) => m.id !== from)?.id);
  const [amountText, setAmountText] = useState(() => {
    const a = Number(params.get('amount') ?? suggestion?.amount ?? 0);
    return a > 0 ? fromMinor(a) : '';
  });
  const [date, setDate] = useState(today());
  const [error, setError] = useState('');

  const amount = toMinor(amountText);
  const dateLimit = latestEntryDate();

  async function submit(e) {
    e.preventDefault();
    if (from === to) return setError('Pick two different people');
    if (!Number.isInteger(amount) || amount <= 0) return setError('Enter the amount that was paid');
    const dateError = entryDateError(date, dateLimit);
    if (dateError) return setError(dateError);
    await saveSettlement(db, { groupId: group.id, from, to, amount, date });
    navigate(backTo, { replace: true });
  }

  const select = (id, value, onChange, label) => (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <select id={id} className="input text-lg font-semibold" value={value} onChange={(e) => onChange(e.target.value)}>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.id === meId ? `${m.name} (you)` : m.name}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <>
      <TopBar back={backTo} title="Record a payment" />
      <Page>
        <form onSubmit={submit} className="space-y-4 px-4 pt-5" noValidate>
          <p className="text-ink-soft">Paid someone back in cash or UPI? Note it here so the balances update.</p>
          {select('from', from, setFrom, 'Who paid')}
          <ArrowDown className="mx-auto text-ink-soft" aria-hidden="true" />
          {select('to', to, setTo, 'Who got the money')}
          <div className="grid grid-cols-2 gap-3">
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
            </div>
            <div>
              <label className="label" htmlFor="date">
                Date
              </label>
              <input id="date" type="date" className="input" value={date} max={dateLimit} onChange={(e) => setDate(e.target.value || today())} />
            </div>
          </div>
          {error && (
            <p role="alert" className="rounded-lg bg-owe/10 px-3 py-2 font-semibold text-owe">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary w-full py-3.5">
            Record {Number.isInteger(amount) && amount > 0 ? formatMoney(amount, group.currency) : 'payment'}
          </button>
        </form>
      </Page>
    </>
  );
}
