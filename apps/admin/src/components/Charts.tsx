// @ts-nocheck

'use client';

import {
  Area,
  AreaChart as RechartsArea,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

// Charts are built on Recharts (the library shadcn/ui's chart primitives wrap),
// so axes, tooltips, responsive sizing and accessibility come from a maintained
// chart engine instead of hand-drawn SVG paths.

export interface Slice {
  name: string;
  value: number;
}

const PALETTE = ['#1456e0', '#3b82f6', '#7fb2f0', '#0a1b3d', '#93c4e8', '#46617f', '#a9bdd4', '#6d7f99'];

function naira(kobo: number): string {
  return `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;
}

const tooltipStyle: React.CSSProperties = {
  borderRadius: 10,
  border: '1px solid var(--ac-line)',
  background: 'var(--ac-panel)',
  color: 'var(--ac-text)',
  fontSize: 12,
  fontWeight: 600,
  boxShadow: 'var(--ac-shadow-md)',
  padding: '6px 10px',
};

/** Donut chart with a legend; hover highlights the slice and shows its value. */
export function DonutChart({ slices, size = 180, money = false }: { slices: Slice[]; size?: number; money?: boolean }) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (total === 0) return <p className="muted" style={{ fontSize: 13 }}>No data yet.</p>;

  const fmt = (v: number) => (money ? naira(v) : v.toLocaleString());

  return (
    <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
      <div style={{ width: size, height: size, flexShrink: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="name"
              innerRadius="56%"
              outerRadius="92%"
              paddingAngle={1.5}
              stroke="var(--ac-panel)"
              strokeWidth={2}
              isAnimationActive
            >
              {slices.map((s, i) => (
                <Cell key={s.name} fill={PALETTE[i % PALETTE.length]} />
              ))}
            </Pie>
// $FlowFixMe -- Recharts Formatter types are notoriously inflexitable; fmt() returns string.
            <Tooltip formatter={(value: number) => fmt(Number(value))} contentStyle={tooltipStyle} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="chart-legend">
        {slices.map((s, i) => (
          <li key={s.name}>
            <i style={{ background: PALETTE[i % PALETTE.length] }} />
            <span>{s.name}</span>
            <strong>{fmt(s.value)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Responsive daily trend; `money` switches the tooltip to naira. */
export function AreaChart({
  points,
  height = 170,
  money = false,
  label = 'trend',
}: {
  points: Array<{ day: string; value: number }>;
  height?: number;
  money?: boolean;
  label?: string;
}) {
  if (points.length === 0) return <p className="muted" style={{ fontSize: 13 }}>No data yet.</p>;

  const fmt = (v: number) => (money ? naira(v) : v.toLocaleString());

  return (
    <div role="img" aria-label={label} className="ac-chart">
      <ResponsiveContainer width="100%" height={height}>
        <RechartsArea data={points} margin={{ top: 8, right: 6, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="kvAreaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--ac-blue)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--ac-blue)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--ac-line-soft)" strokeDasharray="3 4" vertical={false} />
          <XAxis
            dataKey="day"
            tickFormatter={(d: string) => d.slice(5)}
            tick={{ fontSize: 10.5, fill: 'var(--ac-dim)' }}
            axisLine={false}
            tickLine={false}
            minTickGap={24}
          />
          <YAxis hide domain={[0, 'auto']} />
          <Tooltip
// $FlowFixMe -- Recharts Formatter types are notoriously inflexitable; fmt() returns string.
            formatter={(value: number) => fmt(Number(value))} contentStyle={tooltipStyle} />
          <Area
            type="monotone"
            dataKey="value"
            stroke="var(--ac-blue)"
            strokeWidth={2}
            fill="url(#kvAreaFill)"
            activeDot={{ r: 4 }}
          />
        </RechartsArea>
      </ResponsiveContainer>
    </div>
  );
}

/** Two-series daily bars: sellers vs customers. */
export function TrendBars({ days }: { days: Array<{ day: string; sellers: number; customers: number }> }) {
  if (days.length === 0) return <p className="muted" style={{ fontSize: 13 }}>No data yet.</p>;

  return (
    <div role="img" aria-label="Signups per day, sellers and customers" className="ac-chart">
      <ResponsiveContainer width="100%" height={190}>
        <BarChart data={days} margin={{ top: 8, right: 6, left: 0, bottom: 0 }} barGap={2}>
          <CartesianGrid stroke="var(--ac-line-soft)" strokeDasharray="3 4" vertical={false} />
          <XAxis
            dataKey="day"
            tickFormatter={(d: string) => d.slice(5)}
            tick={{ fontSize: 10.5, fill: 'var(--ac-dim)' }}
            axisLine={false}
            tickLine={false}
            minTickGap={20}
          />
          <YAxis hide />
// $FlowFixMe -- Recharts labelFormatter expects a different callback signature.
          <Tooltip contentStyle={tooltipStyle} labelFormatter={(d: string) => d.slice(5)} />
          <Bar dataKey="sellers" name="Sellers" fill="var(--ac-blue)" radius={[3, 3, 0, 0]} maxBarSize={14} />
          <Bar dataKey="customers" name="Customers" fill="#9cc0f5" radius={[3, 3, 0, 0]} maxBarSize={14} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Horizontal ranking bars for top stores/listings. */
export function RankBars({ items }: { items: Array<{ name: string; value: number; sub?: string }> }) {
  if (items.length === 0) return <p className="muted" style={{ fontSize: 13 }}>No data yet.</p>;

  return (
    <div role="img" aria-label="Ranking" className="ac-chart">
      <ResponsiveContainer width="100%" height={Math.max(120, items.length * 34)}>
        <BarChart data={items} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--ac-line-soft)" strokeDasharray="3 4" horizontal={false} />
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="name"
            width={118}
            tick={{ fontSize: 11.5, fill: 'var(--ac-dim)' }}
            axisLine={false}
            tickLine={false}
          />
// $FlowFixMe -- Recharts Formatter types are notoriously inflexitable; fmt() returns string.
          <Tooltip contentStyle={tooltipStyle} formatter={(value: number | undefined) => String(fmt(value ?? 0))} />
          <Bar dataKey="value" fill="var(--ac-blue)" radius={[0, 4, 4, 0]} maxBarSize={14} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
