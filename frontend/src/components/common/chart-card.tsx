import { cn } from '@/utils/cn';

/**
 * Chart frame: title, optional headline figure, the plot, and a visually hidden
 * data table so screen-reader users get the same numbers.
 */
export function ChartCard({
  title,
  subtitle,
  headline,
  children,
  table,
  className,
}: {
  title: string;
  subtitle?: string;
  headline?: React.ReactNode;
  children: React.ReactNode;
  table: { headers: string[]; rows: (string | number)[][] };
  className?: string;
}) {
  return (
    <figure className={cn('rounded-xl border border-line bg-surface p-5 shadow-soft sm:p-6', className)}>
      <figcaption className="flex items-start justify-between gap-4">
        <div>
          <p className="font-display text-xl font-semibold text-ink">{title}</p>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
        {headline && <div className="text-right">{headline}</div>}
      </figcaption>
      <div className="mt-5 h-64" aria-hidden>
        {children}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>{table.headers.map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export const chartAxis = { tick: { fill: 'var(--muted)', fontSize: 11 }, axisLine: false, tickLine: false } as const;
export const chartTooltip = {
  contentStyle: { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, fontSize: 13, boxShadow: 'var(--shadow-lift)' },
  labelStyle: { color: 'var(--ink)', fontWeight: 600 },
  itemStyle: { color: 'var(--ink-2)' },
  cursor: { stroke: 'var(--line-strong)', strokeWidth: 1 },
} as const;

/** Compact INR axis labels (₹1.2L, ₹3.4Cr). */
export function compactInr(v: number) {
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(1)}Cr`;
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(1)}L`;
  if (v >= 1e3) return `₹${(v / 1e3).toFixed(0)}k`;
  return `₹${v}`;
}
