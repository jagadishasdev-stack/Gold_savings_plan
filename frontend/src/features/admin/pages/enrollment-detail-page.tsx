import { useState } from 'react';
import { HandCoins, Scale, XCircle } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { staffApi } from '@/api/client';
import { Amount } from '@/components/common/amount';
import { ConfirmationDialog } from '@/components/common/confirm-dialog';
import { FormField } from '@/components/common/form-field';
import { InfoRow, PageHeader, SectionHeading } from '@/components/common/page';
import { ProgressBar } from '@/components/common/progress';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { InstallmentTimeline } from '@/components/domain/installment-timeline';
import { LedgerTable } from '@/components/domain/ledger-table';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AffixInput, Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ENROLLMENT_STATUS } from '@/constants/status';
import { useLedger } from '@/features/ledger/api';
import { Can } from '@/routes/guards';
import type { Enrollment, InstallmentView } from '@/types/api';
import { formatDate, formatMoney } from '@/utils/format';
import { newIdempotencyKey } from '@/utils/idempotency';
import { useAdminGet, useAdminMutation } from '../api';

export default function AdminEnrollmentDetailPage() {
  const { id } = useParams();
  const q = useAdminGet<Enrollment>('enrollment', `/enrollments/${id}`);
  const ledger = useLedger({ enrollmentId: id, limit: 50 }, staffApi);
  const [record, setRecord] = useState<InstallmentView | null>(null);
  const [adjust, setAdjust] = useState(false);
  const [cancel, setCancel] = useState(false);
  const cancelM = useAdminMutation<void>(() => ({ method: 'POST', url: `/enrollments/${id}/cancel`, data: { reason: 'Cancelled by staff before first payment' } }), { invalidate: ['enrollment', 'enrollments'], success: 'Enrollment cancelled' });

  if (q.isPending) return <CardSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const e = q.data;
  const open = ['PENDING_PAYMENT', 'ACTIVE'].includes(e.status);

  return (
    <>
      <PageHeader
        back
        eyebrow={e.enrollmentNumber}
        title={e.scheme.name}
        description={
          <Link to={`/admin/customers/${e.customer?.id}`} className="font-semibold text-brand-ink hover:underline">
            {e.customer?.fullName} · {e.customer?.customerCode}
          </Link>
        }
        actions={
          <>
            <StatusBadge status={e.status} map={ENROLLMENT_STATUS} className="h-7 px-3" />
            <Can perm="adjustments.request">
              {!['REDEEMED', 'CANCELLED'].includes(e.status) && (
                <Button variant="outline" onClick={() => setAdjust(true)}>
                  <Scale /> Request adjustment
                </Button>
              )}
            </Can>
            <Can perm="enrollments.cancel">
              {e.status === 'PENDING_PAYMENT' && e.paidInstallments === 0 && (
                <Button variant="danger-outline" onClick={() => setCancel(true)}>
                  <XCircle /> Cancel
                </Button>
              )}
            </Can>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card className="p-6">
            <div className="grid gap-6 sm:grid-cols-4">
              <Fig label="Balance" value={<span><Amount value={e.ledgerBalance} />{e.accountingMode === 'GOLD_WEIGHT_ACCUMULATION' && <span className="block text-sm text-brand-ink tabular">{e.goldBalance} g {e.goldPurity}</span>}</span>} />
              <Fig label="Paid" value={<Amount value={e.totalPaid} />} />
              <Fig label="Installments" value={`${e.paidInstallments} / ${e.installmentCount}`} />
              <Fig label="Overdue" value={e.summary.overdueCount ? <span className="text-danger">{e.summary.overdueCount}</span> : '0'} />
            </div>
            <ProgressBar value={e.summary.progressPercent} className="mt-6" label="Plan progress" />
          </Card>
          <section>
            <SectionHeading title="Installments" />
            <Card className="px-4 py-2 sm:px-6">
              <InstallmentTimeline
                installments={e.installments ?? []}
                receiptBase="/admin/receipts"
                action={(i) =>
                  open ? (
                    <Can perm="payments.record">
                      <button type="button" onClick={() => setRecord(i)} className="inline-flex items-center gap-1 font-semibold text-brand-ink hover:underline">
                        <HandCoins className="size-3.5" /> Record counter payment
                      </button>
                    </Can>
                  ) : null
                }
              />
            </Card>
          </section>
          <Can perm="ledger.read">
            <section>
              <SectionHeading title="Ledger" />
              {ledger.data?.items.length ? <LedgerTable entries={ledger.data.items} receiptBase="/admin/receipts" /> : <p className="text-sm text-muted">No entries yet.</p>}
            </section>
          </Can>
        </div>
        <Card className="h-fit p-5">
          <dl className="divide-y divide-line">
            <InfoRow label="Installment" value={<Amount value={e.installmentAmount} />} />
            <InfoRow label="Total contribution" value={<Amount value={e.totalContribution} />} />
            <InfoRow label="Benefit credited" value={<Amount value={e.benefitCredited} />} />
            <InfoRow label="Projected benefit" value={<Amount value={e.summary.projectedBenefit} />} />
            <InfoRow label="Start" value={formatDate(e.startDate)} />
            <InfoRow label="Maturity" value={formatDate(e.maturityDate)} />
            <InfoRow label="Redeem by" value={formatDate(e.redeemByDate)} />
            <InfoRow label="Branch" value={e.branch?.name ?? '—'} />
          </dl>
          <p className="eyebrow mt-5">Terms accepted</p>
          <ul className="mt-2 space-y-1.5 text-xs text-ink-2">
            {e.termsSnapshot.map((t, i) => <li key={i}>· {t.content}</li>)}
          </ul>
        </Card>
      </div>

      {record && <CounterPaymentDialog installment={record} enrollment={e} onClose={() => setRecord(null)} />}
      {adjust && <AdjustmentDialog enrollment={e} onClose={() => setAdjust(false)} />}
      <ConfirmationDialog open={cancel} onOpenChange={setCancel} title="Cancel enrollment?" description="No payments have been made. The enrollment and its schedule will be cancelled." tone="danger" confirmLabel="Cancel enrollment" loading={cancelM.isPending} onConfirm={async () => { await cancelM.mutateAsync(); setCancel(false); }} />
    </>
  );
}

function Fig({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className="mt-1.5 font-display text-2xl font-semibold text-ink">{value}</p>
    </div>
  );
}

function CounterPaymentDialog({ installment, enrollment, onClose }: { installment: InstallmentView; enrollment: Enrollment; onClose: () => void }) {
  const [method, setMethod] = useState('CASH');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [key] = useState(newIdempotencyKey);
  const m = useAdminMutation<void>(
    () => ({ method: 'POST', url: '/payments/counter', headers: { 'Idempotency-Key': key }, data: { installmentId: installment.id, method, reference: reference || undefined, notes: notes || undefined } }),
    { invalidate: ['enrollment', 'enrollments', 'payments', 'installments', 'dashboard'], success: 'Payment recorded and receipt issued' },
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record counter payment</DialogTitle>
          <DialogDescription>
            Installment {installment.sequence} of {enrollment.installmentCount} · {formatMoney(installment.amount)}. This posts to the ledger immediately and is audited under your name.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="Amount received">
            <AffixInput prefix="₹" value={Number(installment.amount).toLocaleString('en-IN')} disabled readOnly />
          </FormField>
          <FormField label="Payment method" required>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[['CASH', 'Cash'], ['CARD', 'Card (POS)'], ['UPI', 'UPI (QR at counter)'], ['BANK_TRANSFER', 'Bank transfer']].map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Reference" optional hint="POS slip, UTR or bank reference">
            <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} />
          </FormField>
          <FormField label="Notes" optional>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="gold" loading={m.isPending} disabled={method !== 'CASH' && !reference.trim()} onClick={async () => { await m.mutateAsync(); onClose(); }}>
            Confirm {formatMoney(installment.amount)} received
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AdjustmentDialog({ enrollment, onClose }: { enrollment: Enrollment; onClose: () => void }) {
  const [direction, setDirection] = useState('CREDIT');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const m = useAdminMutation<void>(() => ({ method: 'POST', url: '/ledger/adjustments', data: { enrollmentId: enrollment.id, direction, amount, reason } }), { invalidate: ['adjustments'], success: 'Adjustment submitted for approval' });
  const valid = /^\d{1,12}(\.\d{1,2})?$/.test(amount) && Number(amount) > 0 && reason.trim().length >= 10;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request ledger adjustment</DialogTitle>
          <DialogDescription>Financial records are never edited. An adjustment is a new ledger entry that must be approved by a different user.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Type">
            <Select value={direction} onValueChange={setDirection}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="CREDIT">Credit (increase balance)</SelectItem>
                <SelectItem value="DEBIT">Debit (decrease balance)</SelectItem>
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Amount" required>
            <AffixInput prefix="₹" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
          </FormField>
          <FormField label="Reason" required hint="At least 10 characters. Shown in the audit trail." className="sm:col-span-2">
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!valid} loading={m.isPending} onClick={async () => { await m.mutateAsync(); onClose(); }}>Submit for approval</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
