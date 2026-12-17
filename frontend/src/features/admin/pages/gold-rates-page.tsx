import { useState } from 'react';
import { PencilLine } from 'lucide-react';
import { Amount } from '@/components/common/amount';
import { DataTable, type Column } from '@/components/common/data-table';
import { FormField } from '@/components/common/form-field';
import { PageHeader, SectionHeading } from '@/components/common/page';
import { FilterChips, Pagination } from '@/components/common/search-filter';
import { Badge } from '@/components/common/status-badge';
import { GoldRateCard } from '@/components/domain/gold-rate-card';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AffixInput, Input } from '@/components/ui/input';
import { useCurrentGoldRates } from '@/features/gold-rates/api';
import { useListParams } from '@/hooks/use-list-params';
import { Can, useCan } from '@/routes/guards';
import type { GoldRate } from '@/types/api';
import { formatDateTime, formatMoney, purityLabel } from '@/utils/format';
import { useAdminList, useAdminMutation } from '../api';
import { useQueryClient } from '@tanstack/react-query';

const RATE = /^\d{1,8}(\.\d{1,2})?$/;

export default function AdminGoldRatesPage() {
  const current = useCurrentGoldRates();
  const { values, page, set } = useListParams<{ purity: string }>({ purity: 'ALL' });
  const history = useAdminList<GoldRate>('gold-rates', '/gold-rates', { page, purity: values.purity === 'ALL' ? undefined : values.purity });
  const [correcting, setCorrecting] = useState<GoldRate | null>(null);
  const can = useCan();
  const cols: Column<GoldRate>[] = [
    { key: 'e', header: 'Effective from', cell: (r) => formatDateTime(r.effectiveFrom) },
    { key: 'p', header: 'Purity', cell: (r) => <span className="font-display text-lg font-semibold text-brand-ink">{purityLabel(r.purity)}</span> },
    { key: 'r', header: 'Rate / gram', align: 'right', cell: (r) => <Amount value={r.ratePerGram} className={r.isSuperseded ? 'text-muted line-through' : 'text-ink'} /> },
    { key: 's', header: 'Source', cell: (r) => r.source },
    { key: 'b', header: 'Created by', cell: (r) => <span>{r.createdBy?.name ?? 'System'}<span className="block text-[11px] text-muted">{formatDateTime(r.createdAt)}</span></span> },
    { key: 'x', header: '', cell: (r) => (r.isSuperseded ? <Badge tone="neutral" dot={false}>Corrected</Badge> : can('gold_rates.manage') ? <Button size="sm" variant="ghost" onClick={() => setCorrecting(r)}><PencilLine /> Correct</Button> : null) },
  ];
  return (
    <>
      <PageHeader eyebrow="Gold" title="Gold rates" description="Publish 18K, 22K and 24K rates per gram. Every change creates a new record, history is never overwritten, and rate-linked jewellery is repriced automatically." />
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <GoldRateCard data={current.data} loading={current.isPending} linkTo={null} />
        <Can perm="gold_rates.manage"><PublishForm current={current.data?.rates ?? []} /></Can>
      </div>
      <SectionHeading title="Rate history" className="mt-10" action={<FilterChips label="Purity" value={values.purity} onChange={(v) => set({ purity: v })} options={[{ value: 'ALL', label: 'All' }, { value: 'K24', label: '24K' }, { value: 'K22', label: '22K' }, { value: 'K18', label: '18K' }]} />} />
      <DataTable columns={cols} rows={history.data?.items} loading={history.isPending} error={history.error} dim={history.isPlaceholderData} empty="No rates published" caption="Gold rate history" />
      {history.data && <Pagination page={page} totalPages={history.data.meta.totalPages} total={history.data.meta.total} onChange={(p) => set({ page: p })} />}
      {correcting && <CorrectDialog rate={correcting} onClose={() => setCorrecting(null)} />}
    </>
  );
}

function PublishForm({ current }: { current: GoldRate[] }) {
  const qc = useQueryClient();
  const init = (p: string) => (current.find((r) => r.purity === p) ? String(Number(current.find((r) => r.purity === p)!.ratePerGram)) : '');
  const [rates, setRates] = useState<Record<string, string>>({});
  const [source, setSource] = useState('Board rate');
  const m = useAdminMutation<void>(
    () => ({ method: 'POST', url: '/gold-rates', data: { source, rates: Object.entries(rates).filter(([, v]) => v).map(([purity, ratePerGram]) => ({ purity, ratePerGram })) } }),
    { invalidate: ['gold-rates', 'products', 'dashboard'], success: "Today's rates published — rate-linked products repriced" },
  );
  const filled = Object.entries(rates).filter(([, v]) => v);
  const valid = filled.length > 0 && filled.every(([, v]) => RATE.test(v) && Number(v) > 0) && source.trim().length >= 2;
  return (
    <Card className="p-6">
      <h2 className="font-display text-xl font-semibold text-ink">Publish today&apos;s rates</h2>
      <p className="mt-1 text-sm text-muted">Enter the rates you are updating; others stay unchanged.</p>
      <div className="mt-5 grid grid-cols-3 gap-3">
        {['K24', 'K22', 'K18'].map((p) => (
          <FormField key={p} label={`${purityLabel(p)} / gram`} hint={init(p) ? `Now ${formatMoney(init(p))}` : 'Not set'}>
            <AffixInput prefix="₹" inputMode="decimal" className="pl-12" value={rates[p] ?? ''} onChange={(e) => setRates((r) => ({ ...r, [p]: e.target.value.replace(/[^\d.]/g, '') }))} />
          </FormField>
        ))}
      </div>
      <FormField label="Source" className="mt-4"><Input value={source} onChange={(e) => setSource(e.target.value)} maxLength={120} /></FormField>
      <Button className="mt-5" disabled={!valid} loading={m.isPending} onClick={async () => { await m.mutateAsync(); setRates({}); void qc.invalidateQueries({ queryKey: ['gold-rates'] }); }}>Publish rates</Button>
    </Card>
  );
}

function CorrectDialog({ rate, onClose }: { rate: GoldRate; onClose: () => void }) {
  const qc = useQueryClient();
  const [value, setValue] = useState(String(Number(rate.ratePerGram)));
  const [source, setSource] = useState('');
  const m = useAdminMutation<void>(() => ({ method: 'PATCH', url: `/gold-rates/${rate.id}`, data: { ratePerGram: value, source } }), { invalidate: ['gold-rates'], success: 'Correction recorded' });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Correct {purityLabel(rate.purity)} rate</DialogTitle>
          <DialogDescription>The original {formatMoney(rate.ratePerGram)} record stays in history and is marked as corrected.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="Correct rate / gram"><AffixInput prefix="₹" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, ''))} /></FormField>
          <FormField label="Reason" required><Input value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. Typo in board rate" maxLength={120} /></FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!RATE.test(value) || source.trim().length < 5} loading={m.isPending} onClick={async () => { await m.mutateAsync(); void qc.invalidateQueries({ queryKey: ['gold-rates'] }); onClose(); }}>Save correction</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
