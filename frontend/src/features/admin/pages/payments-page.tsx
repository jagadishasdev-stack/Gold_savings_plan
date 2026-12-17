import { useState } from 'react';
import { AlertTriangle, FileText, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { FormField } from '@/components/common/form-field';
import { InfoRow, PageHeader } from '@/components/common/page';
import { DatePicker, FilterBar, Pagination, SearchBar } from '@/components/common/search-filter';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, SheetContent } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { PAYMENT_METHOD_LABEL, PAYMENT_STATUS } from '@/constants/status';
import { useListParams } from '@/hooks/use-list-params';
import { Can } from '@/routes/guards';
import type { Payment } from '@/types/api';
import { formatDateTime, formatMoney, maskMobile } from '@/utils/format';
import { useAdminList, useAdminMutation } from '../api';
import { BranchFilter, SimpleSelect } from '../components/branch-select';
import { PaymentsTable } from '../components/tables';

export default function PaymentsPage() {
  const { values, page, set } = useListParams<{ status: string; method: string; channel: string; branchId: string; from: string; to: string; requiresAttention: string }>({
    status: 'ALL', method: 'ALL', channel: 'ALL', branchId: '', from: '', to: '', requiresAttention: '',
  });
  const [selected, setSelected] = useState<Payment | null>(null);
  const all = (v: string) => (v === 'ALL' ? undefined : v);
  const q = useAdminList<Payment>('payments', '/payments', {
    page, search: values.search, status: all(values.status), method: all(values.method), channel: all(values.channel),
    branchId: values.branchId || undefined, from: values.from || undefined, to: values.to ? `${values.to}T23:59:59` : undefined, requiresAttention: values.requiresAttention || undefined,
  });

  return (
    <>
      <PageHeader eyebrow="Finance" title="Payments" description="Online and counter payments. Only gateway-verified payments are marked successful." />
      <FilterBar>
        <SearchBar className="sm:w-64" placeholder="Receipt, order ID, customer" value={values.search} onChange={(v) => set({ search: v })} />
        <SimpleSelect label="Status" value={values.status} onChange={(v) => set({ status: v })} options={[['ALL', 'All statuses'], ...Object.entries(PAYMENT_STATUS).map(([k, m]) => [k, m.label] as [string, string])]} />
        <SimpleSelect label="Method" value={values.method} onChange={(v) => set({ method: v })} options={[['ALL', 'All methods'], ...Object.entries(PAYMENT_METHOD_LABEL)]} className="sm:w-40" />
        <SimpleSelect label="Channel" value={values.channel} onChange={(v) => set({ channel: v })} options={[['ALL', 'All channels'], ['ONLINE', 'Online'], ['COUNTER', 'Counter']]} className="sm:w-36" />
        <BranchFilter value={values.branchId} onChange={(v) => set({ branchId: v })} />
        <div className="flex items-center gap-2">
          <DatePicker size="sm" aria-label="From" value={values.from} onChange={(e) => set({ from: e.target.value })} />
          <span className="text-muted">–</span>
          <DatePicker size="sm" aria-label="To" value={values.to} onChange={(e) => set({ to: e.target.value })} />
        </div>
      </FilterBar>
      {values.requiresAttention === 'true' && (
        <p className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">
          <span className="flex items-center gap-2"><AlertTriangle className="size-4" /> Showing payments that need review</span>
          <button type="button" className="font-semibold underline" onClick={() => set({ requiresAttention: '' })}>Clear</button>
        </p>
      )}
      <PaymentsTable rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} dim={q.isPlaceholderData} onSelect={setSelected} />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
      <PaymentDrawer payment={selected} onClose={() => setSelected(null)} />
    </>
  );
}

function PaymentDrawer({ payment: p, onClose }: { payment: Payment | null; onClose: () => void }) {
  const [refunding, setRefunding] = useState(false);
  return (
    <Dialog open={!!p} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        {p && (
          <div className="flex h-full flex-col overflow-y-auto p-6 sm:p-8">
            <p className="eyebrow">Payment</p>
            <Amount value={p.amount} className="mt-2 block font-display text-[40px] text-ink" />
            <div className="mt-2 flex items-center gap-2">
              <StatusBadge status={p.status} map={PAYMENT_STATUS} />
              {p.requiresAttention && <span className="text-xs font-semibold text-danger">Needs review</span>}
            </div>
            {p.failureReason && <p className="mt-4 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">{p.failureReason}</p>}
            <dl className="mt-6 divide-y divide-line border-y border-line">
              <InfoRow label="Customer" value={<Link className="text-brand-ink hover:underline" to={`/admin/customers/${p.customer.id}`}>{p.customer.fullName}</Link>} />
              <InfoRow label="Mobile" value={maskMobile(p.customer.mobile)} />
              <InfoRow label="Scheme" value={`${p.enrollment.schemeName} · #${p.installment.sequence}`} />
              <InfoRow label="Enrollment" value={<Link className="font-mono text-xs text-brand-ink hover:underline" to={`/admin/enrollments/${p.enrollment.id}`}>{p.enrollment.enrollmentNumber}</Link>} />
              <InfoRow label="Channel" value={p.channel === 'COUNTER' ? 'Showroom counter' : `Online · ${p.provider}`} />
              <InfoRow label="Method" value={p.method ? PAYMENT_METHOD_LABEL[p.method] : '—'} />
              <InfoRow label="Receipt" value={<span className="font-mono text-xs">{p.receiptNumber ?? '—'}</span>} />
              <InfoRow label="Created" value={formatDateTime(p.createdAt)} />
              <InfoRow label="Paid" value={formatDateTime(p.paidAt)} />
              {Number(p.refundedAmount) > 0 && <InfoRow label="Refunded" value={formatMoney(p.refundedAmount)} />}
              <InfoRow label="Payment ID" value={<span className="font-mono text-[11px]">{p.id}</span>} />
            </dl>
            <div className="mt-6 flex flex-wrap gap-3">
              {p.receiptNumber && (
                <Button asChild variant="outline">
                  <Link to={`/admin/receipts/${p.id}`}><FileText /> Receipt</Link>
                </Button>
              )}
              {p.status === 'SUCCESS' && (
                <Can perm="payments.refund">
                  <Button variant="danger-outline" onClick={() => setRefunding(true)}><RotateCcw /> Refund</Button>
                </Can>
              )}
            </div>
            {refunding && <RefundDialog payment={p} onClose={() => { setRefunding(false); onClose(); }} />}
          </div>
        )}
      </SheetContent>
    </Dialog>
  );
}

function RefundDialog({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const m = useAdminMutation<void>(() => ({ method: 'POST', url: `/payments/${payment.id}/refund`, data: { reason } }), { invalidate: ['payments', 'enrollment', 'dashboard'], success: 'Refund processed' });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Refund {formatMoney(payment.amount)}?</DialogTitle>
          <DialogDescription>
            {payment.channel === 'COUNTER' ? 'Hand the cash back at the counter.' : 'The amount is returned through the payment gateway.'} The installment returns to pending and a debit is posted to the ledger. This is audited.
          </DialogDescription>
        </DialogHeader>
        <FormField label="Reason" required>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} />
        </FormField>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={reason.trim().length < 5} loading={m.isPending} onClick={async () => { await m.mutateAsync(); onClose(); }}>Refund payment</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
