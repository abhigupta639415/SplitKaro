import { useSyncExternalStore } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CloudOff, RefreshCw, Check, AlertTriangle, Smartphone } from 'lucide-react';
import { formatMoney } from '@shared/money.js';
import { useSyncState, usePendingCount, useApp } from '../lib/app.jsx';
import { toastStore, dismissToast } from '../lib/toast.js';

export function Money({ amount, currency = 'INR', absolute = false, className = '' }) {
  return <span className={`num ${className}`}>{formatMoney(amount, currency, { absolute })}</span>;
}

/** "you get back ₹200" / "you owe ₹50" / "settled up" */
export function BalanceText({ amount, currency, you = true, className = '' }) {
  if (amount === 0) return <span className={`text-ink-soft ${className}`}>settled up</span>;
  const gets = amount > 0;
  return (
    <span className={`${gets ? 'text-gets' : 'text-owe'} ${className}`}>
      {you ? (gets ? 'you get back ' : 'you owe ') : gets ? 'gets back ' : 'owes '}
      <Money amount={amount} currency={currency} absolute className="font-bold" />
    </span>
  );
}

const AVATAR_COLORS = ['#3D5A80', '#1D7A4C', '#8A4FBF', '#B35C1E', '#2C6FB0', '#A23B62', '#4F6B2C', '#6B4E3D'];
export function Avatar({ name = '?', size = 36, className = '' }) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  return (
    <span
      aria-hidden="true"
      className={`inline-grid shrink-0 place-items-center rounded-full font-display font-bold text-white ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.4, background: AVATAR_COLORS[h % AVATAR_COLORS.length] }}
    >
      {initials || '?'}
    </span>
  );
}

export function SyncBadge() {
  const { status } = useSyncState();
  const pending = usePendingCount();
  const { engine } = useApp();

  let icon;
  let text;
  let tone = 'text-ink-soft';
  if (status === 'offline') {
    icon = <CloudOff size={15} />;
    text = pending ? `Offline, ${pending} saved here` : 'Offline';
    tone = 'text-ink';
  } else if (status === 'syncing') {
    icon = <RefreshCw size={15} className="animate-spin" />;
    text = 'Syncing';
  } else if (status === 'error') {
    icon = <AlertTriangle size={15} />;
    text = pending ? `${pending} waiting` : 'Sync failed';
    tone = 'text-owe';
  } else if (status === 'synced') {
    icon = <Check size={15} />;
    text = pending ? `${pending} waiting` : 'Synced';
  } else {
    icon = <Smartphone size={15} />;
    text = 'On this device';
  }
  return (
    <button
      type="button"
      onClick={() => engine.syncNow()}
      title="Sync now"
      className={`inline-flex items-center gap-1.5 rounded-full border border-rule bg-sheet px-2.5 py-1 text-xs font-semibold ${tone}`}
    >
      {icon}
      <span>{text}</span>
    </button>
  );
}

export function TopBar({ title, back, onBack, right, children }) {
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-20 border-b border-rule bg-paper/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-xl items-center gap-2 px-3">
        {back && (
          <button
            type="button"
            aria-label="Back"
            onClick={onBack ?? (() => (typeof back === 'string' ? navigate(back) : navigate(-1)))}
            className="grid size-10 place-items-center rounded-full hover:bg-rule/50"
          >
            <ArrowLeft size={20} />
          </button>
        )}
        <div className="min-w-0 flex-1">{title && <h1 className="truncate text-lg font-bold">{title}</h1>}</div>
        {right}
      </div>
      {children}
    </header>
  );
}

export function Page({ children, className = '' }) {
  return <main className={`mx-auto w-full max-w-xl pb-28 ${className}`}>{children}</main>;
}

export function Segmented({ value, onChange, options, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-xl bg-rule/60 p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`flex-1 rounded-lg px-2 py-2 text-sm font-semibold transition-colors ${
            value === o.id ? 'bg-sheet text-ink shadow-[0_1px_0_var(--color-rule)]' : 'text-ink-soft'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, children, action }) {
  return (
    <div className="px-6 py-12 text-center">
      <h2 className="text-xl font-bold">{title}</h2>
      <p className="mx-auto mt-2 max-w-xs text-ink-soft">{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Fab({ to, children }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-xl justify-end p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <Link to={to} className="btn btn-haldi pointer-events-auto shadow-[0_6px_0_-2px_#b98c17] px-5 py-3.5">
        {children}
      </Link>
    </div>
  );
}

export function Sheet({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="sheet-enter max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-sheet p-5 sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-xl font-bold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function sortedMembers(group, meId, { includeRemoved = false } = {}) {
  return group.members
    .filter((m) => includeRemoved || !m.removed)
    .sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : a.name.localeCompare(b.name)));
}

/** Display name; "You" for this device's person ("you" mid-sentence with { lower: true }). */
export function memberName(group, id, meId, { lower = false } = {}) {
  if (id === meId) return lower ? 'you' : 'You';
  return group.members.find((m) => m.id === id)?.name ?? 'Someone';
}

export function MyBalanceBand({ balance, currency }) {
  if (balance == null) return null;
  const tone = balance > 0 ? 'text-gets' : balance < 0 ? 'text-owe' : 'text-ink';
  return (
    <section className="border-b border-rule bg-haldi-soft px-4 py-4" aria-label="Your balance in this group">
      <p className="text-sm font-semibold text-ink-soft">
        {balance > 0 ? 'Overall, you get back' : balance < 0 ? 'Overall, you owe' : 'You are'}
      </p>
      <p className={`text-3xl font-bold ${tone}`}>
        {balance === 0 ? <span className="font-display">all settled up</span> : <Money amount={balance} currency={currency} absolute />}
      </p>
    </section>
  );
}

/** Bottom toast with an optional action, e.g. Undo. Announced to screen readers. */
export function Toaster() {
  const toast = useSyncExternalStore(toastStore.subscribe, toastStore.get);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-xl justify-center p-4 pb-[calc(max(1rem,env(safe-area-inset-bottom))+4.75rem)]">
      {toast && (
        <div key={toast.id} role="status" className="sheet-enter pointer-events-auto flex w-full items-center gap-3 rounded-xl bg-ink px-4 py-3 text-sheet shadow-lg">
          <span className="min-w-0 flex-1 text-sm">{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              className="shrink-0 rounded-lg px-2 py-1 font-bold text-haldi hover:bg-white/10"
              onClick={() => {
                toast.action.run();
                dismissToast();
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
