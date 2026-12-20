import { useEffect, useState } from 'react';
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { summarize } from '@shared/balances.js';
import { CATEGORIES } from '@shared/index.js';
import { formatMoney } from '@shared/money.js';
import { Empty, Money, sortedMembers } from '../../components/ui.jsx';

// One hue family per meaning: categories use a fixed, distinguishable set.
const CATEGORY_COLORS = {
  food: '#E9B428',
  travel: '#2C6FB0',
  stay: '#8A4FBF',
  groceries: '#1D7A4C',
  rent: '#5B7A99',
  bills: '#B35C1E',
  fun: '#D2454B',
  shopping: '#A23B62',
  other: '#8C978F',
};
const SHARE = '#E9B428';

/** Chart colours that follow light/dark mode, read from the CSS theme variables. */
function useThemeColors() {
  const read = () => {
    const css = getComputedStyle(document.documentElement);
    const v = (name) => css.getPropertyValue(name).trim();
    return { ink: v('--color-ink'), inkSoft: v('--color-ink-soft'), rule: v('--color-rule'), highlight: v('--color-haldi-soft') };
  };
  const [colors, setColors] = useState(read);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setColors(read());
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return colors;
}

export default function InsightsTab({ group, expenses, meId }) {
  const cur = group.currency;
  const theme = useThemeColors();
  const PAID = theme.ink;
  if (expenses.length === 0) {
    return <Empty title="No spending yet">Charts show up here once the group has a few expenses.</Empty>;
  }
  const members = sortedMembers(group, meId, { includeRemoved: true });
  const s = summarize(
    group.members.map((m) => m.id),
    expenses
  );
  const money = (v) => formatMoney(v, cur);

  const categories = CATEGORIES.filter((c) => s.byCategory[c.id]).map((c) => ({
    id: c.id,
    name: `${c.emoji} ${c.label}`,
    value: s.byCategory[c.id],
  }));
  categories.sort((a, b) => b.value - a.value);

  const people = members
    .filter((m) => s.paid[m.id] || s.share[m.id])
    .map((m) => ({ name: m.id === meId ? 'You' : m.name.split(' ')[0], paid: s.paid[m.id] ?? 0, share: s.share[m.id] ?? 0 }));

  const days = Object.entries(s.byDay)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .slice(-14)
    .map(([date, value]) => ({
      date: new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      value,
    }));

  const axis = { fontSize: 12, fill: theme.inkSoft };
  const tooltip = { contentStyle: { background: 'var(--color-sheet)', border: '1px solid var(--color-rule)', borderRadius: 8, color: 'var(--color-ink)' }, itemStyle: { color: 'var(--color-ink)' } };
  const shortMoney = (v) =>
    new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(v / 100);

  return (
    <div className="space-y-8 px-4 pt-5">
      <section>
        <p className="text-sm font-semibold text-ink-soft">Total group spending</p>
        <Money amount={s.total} currency={cur} className="text-4xl font-bold" />
        <p className="text-sm text-ink-soft">
          across {expenses.length} {expenses.length === 1 ? 'expense' : 'expenses'}
        </p>
      </section>

      <section aria-labelledby="cat-h">
        <h2 id="cat-h" className="text-lg font-bold">
          Where the money went
        </h2>
        <div className="mt-2 grid items-center gap-4 sm:grid-cols-[180px_1fr]">
          <div className="mx-auto h-44 w-44">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={categories} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="100%" paddingAngle={2} stroke="none" isAnimationActive={false}>
                  {categories.map((c) => (
                    <Cell key={c.id} fill={CATEGORY_COLORS[c.id]} />
                  ))}
                </Pie>
                <Tooltip formatter={money} {...tooltip} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="space-y-1.5">
            {categories.map((c) => (
              <li key={c.id} className="flex items-center gap-2 text-sm">
                <span className="size-3 shrink-0 rounded-sm" style={{ background: CATEGORY_COLORS[c.id] }} aria-hidden="true" />
                <span className="flex-1">{c.name}</span>
                <Money amount={c.value} currency={cur} className="font-semibold" />
                <span className="w-10 text-right text-ink-soft">{Math.round((c.value / s.total) * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="people-h">
        <h2 id="people-h" className="text-lg font-bold">
          Paid vs. share
        </h2>
        <p className="text-sm text-ink-soft">
          <span className="mr-1 inline-block size-2.5 rounded-sm" style={{ background: PAID }} /> Paid at the counter
          <span className="mr-1 ml-4 inline-block size-2.5 rounded-sm" style={{ background: SHARE }} /> Their share of the bills
        </p>
        <div className="mt-3 h-64">
          <ResponsiveContainer>
            <BarChart data={people} margin={{ left: 0, right: 8, top: 8 }} barGap={2}>
              <CartesianGrid vertical={false} stroke={theme.rule} />
              <XAxis dataKey="name" tick={axis} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={shortMoney} tick={axis} axisLine={false} tickLine={false} width={44} />
              <Tooltip formatter={money} cursor={{ fill: theme.highlight }} {...tooltip} />
              <Bar dataKey="paid" name="Paid" fill={PAID} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="share" name="Share" fill={SHARE} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {days.length > 1 && (
        <section aria-labelledby="days-h">
          <h2 id="days-h" className="text-lg font-bold">
            Spending by day
          </h2>
          <div className="mt-3 h-52">
            <ResponsiveContainer>
              <BarChart data={days} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} stroke={theme.rule} />
                <XAxis dataKey="date" tick={axis} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={shortMoney} tick={axis} axisLine={false} tickLine={false} width={44} />
                <Tooltip formatter={money} cursor={{ fill: theme.highlight }} {...tooltip} />
                <Bar dataKey="value" name="Spent" fill={PAID} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}
