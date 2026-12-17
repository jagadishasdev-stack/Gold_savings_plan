import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Amount } from '@/components/common/amount';
import { ChartCard, chartAxis, chartTooltip } from '@/components/common/chart-card';
import { DataTable, type Column } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page';
import { DatePicker, FilterBar, FilterChips, Pagination } from '@/components/common/search-filter';
import { Badge } from '@/components/common/status-badge';
import { useListParams } from '@/hooks/use-list-params';
import type { GoldRate } from '@/types/api';
import { formatDate, formatDateTime, formatMoney, purityLabel } from '@/utils/format';
import { useAdminList } from '../api';
import { ExportButton } from '../components/export-button';

/** Rate history and changes over time, one purity at a time. */
export default function GoldRateHistoryPage() {
  const { values, page, set } = useListParams<{ purity: string; from: string; to: string }>({ purity: 'K22', from: '', to: '' });
  const params = { purity: values.purity, from: values.from || undefined, to: values.to || undefined };
  const table = useAdminList<GoldRate>('gold-rates', '/gold-rates', { ...params, page, limit: 25 });
  const series = useAdminList<GoldRate>('gold-rates', '/gold-rates', { ...params, limit: 100, order: 'asc' });
  const points = (series.data?.items ?? []).filter((r) => !r.isSuperseded).map((r) => ({ date: r.effectiveFrom, value: Number(r.ratePerGram) }));
  const first = points[0]?.value;
  const last = points[points.length - 1]?.value;
  const change = first && last ? last - first : 0;

  const cols: Column<GoldRate>[] = [
    { key: 'e', header: 'Effective from', cell: (r) => formatDateTime(r.effectiveFrom) },
    { key: 'r', header: 'Rate / gram', align: 'right', cell: (r) => <Amount value={r.ratePerGram} className={r.isSuperseded ? 'text-muted line-through' : 'text-ink'} /> },
    { key: 's', header: 'Source', cell: (r) => r.source },
    { key: 'b', header: 'Recorded by', cell: (r) => <span>{r.createdBy?.name ?? 'System'}<span className="block text-[11px] text-muted">{formatDateTime(r.createdAt)}</span></span> },
    { key: 'x', header: '', cell: (r) => r.isSuperseded && <Badge tone="neutral" dot={false}>Corrected</Badge> },
  ];

  return (
    <>
      <PageHeader eyebrow="Gold" title="Rate history" description="Every published rate, including corrections. Records are append-only." actions={<ExportButton reportType="gold-rates" params={{ from: params.from, to: params.to }} />} />
      <FilterBar>
        <FilterChips label="Purity" options={[{ value: 'K24', label: '24K' }, { value: 'K22', label: '22K' }, { value: 'K18', label: '18K' }]} value={values.purity} onChange={(v) => set({ purity: v })} />
        <div className="flex items-center gap-2">
          <DatePicker size="sm" aria-label="From" value={values.from} onChange={(e) => set({ from: e.target.value })} />
          <span className="text-muted">–</span>
          <DatePicker size="sm" aria-label="To" value={values.to} onChange={(e) => set({ to: e.target.value })} />
        </div>
      </FilterBar>
      <ChartCard
        className="mb-6"
        title={`${purityLabel(values.purity)} rate per gram`}
        subtitle={points.length ? `${formatDate(points[0].date)} – ${formatDate(points[points.length - 1].date)} · up to 100 rates` : undefined}
        headline={
          last ? (
            <div>
              <Amount value={String(last)} className="font-display text-2xl text-ink" />
              <p className={`text-xs font-semibold ${change >= 0 ? 'text-success' : 'text-danger'}`}>{change >= 0 ? '▲' : '▼'} {formatMoney(Math.abs(change))} over the period</p>
            </div>
          ) : undefined
        }
        table={{ headers: ['Date', 'Rate'], rows: points.map((p) => [formatDate(p.date), formatMoney(p.value)]) }}
      >
        <ResponsiveContainer>
          <LineChart data={points} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="date" tickFormatter={(v) => formatDate(v).slice(0, 6)} minTickGap={32} {...chartAxis} />
            <YAxis domain={['auto', 'auto']} tickFormatter={(v) => `₹${Math.round(v / 100) / 10}k`} width={52} {...chartAxis} />
            <Tooltip {...chartTooltip} labelFormatter={(v) => formatDateTime(String(v))} formatter={(v) => [formatMoney(Number(v)), 'Rate / gram']} />
            <Line type="monotone" dataKey="value" stroke="var(--chart-1)" strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      </ChartCard>
      <DataTable columns={cols} rows={table.data?.items} loading={table.isPending} error={table.error} dim={table.isPlaceholderData} empty="No rates in this range" caption="Gold rate history" />
      {table.data && <Pagination page={page} totalPages={table.data.meta.totalPages} total={table.data.meta.total} onChange={(p) => set({ page: p })} />}
    </>
  );
}
