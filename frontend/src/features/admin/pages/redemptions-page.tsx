import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { FormField } from '@/components/common/form-field';
import { InfoRow, PageHeader } from '@/components/common/page';
import { FilterBar, FilterChips, Pagination, SearchBar } from '@/components/common/search-filter';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { REDEMPTION_STATUS } from '@/constants/status';
import { useListParams } from '@/hooks/use-list-params';
import { useCan } from '@/routes/guards';
import type { Redemption } from '@/types/api';
import { formatDate, formatDateTime, maskMobile } from '@/utils/format';
import { useAdminList, useAdminMutation } from '../api';
import { BranchFilter } from '../components/branch-select';
import { RedemptionsTable } from '../components/tables';

export default function RedemptionsPage() {
  const { values, page, set } = useListParams<{ status: string; branchId: string }>({ status: 'OPEN', branchId: '' });
  const [selected, setSelected] = useState<Redemption | null>(null);
  const status = values.status === 'ALL' || values.status === 'OPEN' ? undefined : values.status;
  const q = useAdminList<Redemption>('redemptions', '/redemptions', { page, search: values.search, status, branchId: values.branchId || undefined, limit: 20 });
  const rows = values.status === 'OPEN' ? q.data?.items.filter((r) => ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(r.status)) : q.data?.items;
  return (
    <>
      <PageHeader eyebrow="Members" title="Redemptions" description="Review requests, confirm eligibility and complete redemptions against a jewellery invoice." />
      <FilterChips
        label="Status"
        className="mb-4"
        value={values.status}
        onChange={(v) => set({ status: v })}
        options={[{ value: 'OPEN', label: 'Open' }, { value: 'REQUESTED', label: 'Requested' }, { value: 'UNDER_REVIEW', label: 'Under review' }, { value: 'APPROVED', label: 'Approved' }, { value: 'COMPLETED', label: 'Completed' }, { value: 'REJECTED', label: 'Rejected' }, { value: 'ALL', label: 'All' }]}
      />
      <FilterBar>
        <SearchBar className="sm:w-72" placeholder="Request no., enrollment, customer" value={values.search} onChange={(v) => set({ search: v })} />
        <BranchFilter value={values.branchId} onChange={(v) => set({ branchId: v })} />
      </FilterBar>
      <RedemptionsTable rows={rows} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} dim={q.isPlaceholderData} onSelect={setSelected} />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
      <RedemptionDrawer r={selected} onClose={() => setSelected(null)} />
    </>
  );
}

function RedemptionDrawer({ r, onClose }: { r: Redemption | null; onClose: () => void }) {
  const can = useCan();
  const [notes, setNotes] = useState('');
  const [invoice, setInvoice] = useState('');
  const [articleNumbers, setArticleNumbers] = useState('');
  const m = useAdminMutation<{ action: string }>((v) => ({ method: 'PATCH', url: `/redemptions/${r?.id}`, data: { action: v.action, notes: notes || undefined, invoiceReference: invoice || undefined } }), {
    invalidate: ['redemptions', 'dashboard', 'enrollment'],
    success: 'Redemption updated',
  });
  // Phase 2 of the ERP integration: creates the real ERP sale for the items
  // the customer is taking, then hands the resulting invoice number
  // straight to the existing "Jewellery invoice number" field above — staff
  // still review it and hit Complete redemption as before.
  const erpSaleM = useAdminMutation<{ articleNumbers: string[] }, { invoiceNumber: string }>(
    (v) => ({ method: 'POST', url: `/redemptions/${r?.id}/create-erp-sale`, data: v }),
    { invalidate: [], success: (res) => `ERP sale ${res.invoiceNumber} created` },
  );
  const act = async (action: string) => {
    await m.mutateAsync({ action });
    setNotes('');
    setInvoice('');
    onClose();
  };
  const createErpSale = async () => {
    const parsed = articleNumbers.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
    if (!parsed.length) return;
    const res = await erpSaleM.mutateAsync({ articleNumbers: parsed });
    setInvoice(res.invoiceNumber);
  };
  return (
    <Dialog open={!!r} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        {r && (
          <div className="overflow-y-auto p-6 sm:p-8">
            <p className="eyebrow">{r.requestNumber}</p>
            <Amount value={r.eligibleAmount} className="mt-2 block font-display text-[40px] text-ink" />
            <div className="mt-2"><StatusBadge status={r.status} map={REDEMPTION_STATUS} /></div>
            <dl className="mt-6 divide-y divide-line border-y border-line">
              <InfoRow label="Customer" value={<Link to={`/admin/customers/${r.customer?.id}`} className="text-brand-ink hover:underline">{r.customer?.fullName}</Link>} />
              <InfoRow label="Mobile" value={maskMobile(r.customer?.mobile)} />
              <InfoRow label="Plan" value={<Link to={`/admin/enrollments/${r.enrollmentId}`} className="text-brand-ink hover:underline">{r.enrollment?.scheme.name} · {r.enrollment?.enrollmentNumber}</Link>} />
              <InfoRow label="Contribution" value={<Amount value={r.totalContribution} />} />
              <InfoRow label="Benefit" value={<Amount value={r.benefitAmount} />} />
              <InfoRow label="Type" value={r.isPremature ? 'Early (no benefit)' : 'Matured'} />
              <InfoRow label="Preferred showroom" value={r.preferredBranch?.name ?? '—'} />
              <InfoRow label="Preferred date" value={formatDate(r.preferredDate)} />
              <InfoRow label="Requested" value={formatDateTime(r.createdAt)} />
              {r.reviewedBy && <InfoRow label="Reviewed by" value={`${r.reviewedBy.name} · ${formatDateTime(r.reviewedAt)}`} />}
              {r.invoiceReference && <InfoRow label="Invoice" value={r.invoiceReference} />}
            </dl>
            {r.customerNotes && <p className="mt-4 rounded-lg bg-surface-2 p-3 text-sm text-ink-2">“{r.customerNotes}”</p>}

            {['REQUESTED', 'UNDER_REVIEW', 'APPROVED'].includes(r.status) && (
              <div className="mt-6 space-y-4">
                <FormField label="Notes" optional hint="Required when rejecting. Shared with the customer.">
                  <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} />
                </FormField>
                {r.status === 'APPROVED' && can('redemptions.approve') && (
                  <>
                    <FormField label="ERP item(s) the customer is taking" optional hint="Article Number(s) from the Jewellery ERP, comma or space separated.">
                      <div className="flex gap-2">
                        <Input value={articleNumbers} onChange={(e) => setArticleNumbers(e.target.value)} placeholder="ART-00123, ART-00124" />
                        <Button type="button" variant="outline" disabled={!articleNumbers.trim()} loading={erpSaleM.isPending} onClick={() => void createErpSale()}>
                          Create matching ERP sale
                        </Button>
                      </div>
                    </FormField>
                    <FormField label="Jewellery invoice number" required>
                      <Input value={invoice} onChange={(e) => setInvoice(e.target.value)} maxLength={80} placeholder="INV-…" />
                    </FormField>
                  </>
                )}
                <div className="flex flex-wrap gap-2">
                  {r.status === 'REQUESTED' && can('redemptions.review') && <Button variant="outline" loading={m.isPending} onClick={() => void act('REVIEW')}>Start review</Button>}
                  {r.status !== 'APPROVED' && can('redemptions.approve') && <Button loading={m.isPending} onClick={() => void act('APPROVE')}>Approve</Button>}
                  {r.status === 'APPROVED' && can('redemptions.approve') && <Button variant="gold" disabled={!invoice.trim()} loading={m.isPending} onClick={() => void act('COMPLETE')}>Complete redemption</Button>}
                  {can('redemptions.approve') && <Button variant="danger-outline" disabled={notes.trim().length < 3} loading={m.isPending} onClick={() => void act('REJECT')}>Reject</Button>}
                </div>
                <p className="text-xs text-muted">Completing posts a redemption debit for the full balance to the ledger and closes the plan. Amounts are re-checked on the server.</p>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Dialog>
  );
}
