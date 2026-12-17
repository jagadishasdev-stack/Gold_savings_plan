import { useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader } from '@/components/common/page';
import { FilterChips } from '@/components/common/search-filter';
import { ErrorState } from '@/components/common/states';
import { GoldRateCard } from '@/components/domain/gold-rate-card';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate, formatMoney } from '@/utils/format';
import { useCurrentGoldRates, useGoldRateHistory } from './api';

export default function GoldRatesPage() {
  const current = useCurrentGoldRates();
  const [purity, setPurity] = useState<'K22' | 'K24' | 'K18'>('K22');
  const history = useGoldRateHistory({ purity, limit: 100 });

  const series = useMemo(() => {
    const byDay = new Map<string, number>();
    for (const r of [...(history.data?.items ?? [])].reverse()) {
      if (r.isSuperseded) continue;
      byDay.set(r.effectiveFrom.slice(0, 10), Number(r.ratePerGram));
    }
    return [...byDay.entries()].map(([date, rate]) => ({ date, rate }));
  }, [history.data]);

  return (
    <>
      <PageHeader back eyebrow="Market" title="Gold rates" description="Rates are published by the store each day. Jewellery is billed at the rate on the day of purchase." />
      <GoldRateCard data={current.data} loading={current.isPending} linkTo={null} />
      <Card className="mt-6 p-5 sm:p-6">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-2xl font-semibold text-ink">Rate history</h2>
          <FilterChips label="Purity" value={purity} onChange={setPurity} options={[{ value: 'K22', label: '22K' }, { value: 'K24', label: '24K' }, { value: 'K18', label: '18K' }]} />
        </div>
        {history.isPending ? (
          <Skeleton className="h-72" />
        ) : history.isError ? (
          <ErrorState compact error={history.error} onRetry={() => history.refetch()} />
        ) : series.length < 2 ? (
          <p className="py-16 text-center text-sm text-muted">Not enough history to chart yet.</p>
        ) : (
          <div className="h-72" role="img" aria-label={`${purity.replace('K', '')} karat gold rate over time`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="goldFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="date" tickFormatter={(d) => formatDate(d).slice(0, 6)} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={32} />
                <YAxis domain={['auto', 'auto']} tickFormatter={(v) => `₹${(v / 1000).toFixed(1)}k`} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} width={56} />
                <Tooltip
                  contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, fontSize: 13 }}
                  labelFormatter={(d) => formatDate(String(d))}
                  formatter={(v) => [formatMoney(Number(v)), 'Rate / g']}
                />
                <Area type="monotone" dataKey="rate" stroke="var(--chart-1)" strokeWidth={2} fill="url(#goldFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </>
  );
}
