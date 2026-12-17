import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { DataTable, type Column } from '@/components/common/data-table';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page';
import { FilterChips, Pagination } from '@/components/common/search-filter';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { GENERIC_STATUS } from '@/constants/status';
import { useListParams } from '@/hooks/use-list-params';
import { useCan } from '@/routes/guards';
import { useSession } from '@/store/session.store';
import type { Adjustment } from '@/types/api';
import { formatDateTime, formatMoney } from '@/utils/format';
import { useAdminList, useAdminMutation } from '../api';

/** Maker-checker queue for ledger corrections. */
export default function AdjustmentsPage() {
  const { values, page, set } = useListParams<{ status: string }>({ status: 'PENDING' });
  const q = useAdminList<Adjustment>('adjustments', '/ledger/adjustments', { page, status: values.status === 'ALL' ? undefined : values.status });
  const [review, setReview] = useState<{ adj: Adjustment; action: 'APPROVE' | 'REJECT' } | null>(null);
  const can = useCan();
  const me = useSession((s) => s.staff.profile?.id);
  const cols: Column<Adjustment>[] = [
    { key: 'd', header: 'Requested', cell: (a) => <span className="whitespace-nowrap">{formatDateTime(a.createdAt)}</span> },
    { key: 'e', header: 'Enrollment', cell: (a) => <Link onClick={(e) => e.stopPropagation()} to={`/admin/enrollments/${a.enrollment.id}`} className="font-mono text-xs text-brand-ink hover:underline">{a.enrollment.enrollmentNumber}</Link> },
    { key: 'c', header: 'Customer', cell: (a) => a.enrollment.customer.fullName },
    { key: 'a', header: 'Amount', align: 'right', cell: (a) => <Amount value={a.amount} sign={a.direction === 'DEBIT' ? '−' : '+'} className={a.direction === 'CREDIT' ? 'text-success' : 'text-ink'} /> },
    { key: 'r', header: 'Reason', cell: (a) => <span className="line-clamp-2 max-w-xs">{a.reason}</span> },
    { key: 'by', header: 'By', cell: (a) => <span>{a.requestedBy.name}{a.reviewedBy && <span className="block text-xs text-muted">Reviewed: {a.reviewedBy.name}</span>}</span> },
    { key: 's', header: 'Status', cell: (a) => <StatusBadge status={a.status} map={GENERIC_STATUS} /> },
    {
      key: 'x',
      header: <span className="sr-only">Actions</span>,
      cell: (a) =>
        a.status === 'PENDING' && can('adjustments.approve') && a.requestedBy.id !== me ? (
          <span className="flex gap-1.5">
            <Button size="sm" variant="outline" onClick={() => setReview({ adj: a, action: 'APPROVE' })}><Check /> Approve</Button>
            <Button size="sm" variant="ghost" onClick={() => setReview({ adj: a, action: 'REJECT' })} aria-label="Reject"><X /></Button>
          </span>
        ) : a.status === 'PENDING' && a.requestedBy.id === me ? <span className="text-xs text-muted">Awaiting another approver</span> : null,
    },
  ];
  return (
    <>
      <PageHeader eyebrow="Finance" title="Ledger adjustments" description="Corrections are posted as new ledger entries only after a second person approves them." />
      <FilterChips label="Status" className="mb-5" value={values.status} onChange={(v) => set({ status: v })} options={[{ value: 'PENDING', label: 'Pending' }, { value: 'APPROVED', label: 'Approved' }, { value: 'REJECTED', label: 'Rejected' }, { value: 'ALL', label: 'All' }]} />
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} dim={q.isPlaceholderData} empty="No adjustments" caption="Adjustments" />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
      {review && <ReviewDialog {...review} onClose={() => setReview(null)} />}
    </>
  );
}

function ReviewDialog({ adj, action, onClose }: { adj: Adjustment; action: 'APPROVE' | 'REJECT'; onClose: () => void }) {
  const [notes, setNotes] = useState('');
  const m = useAdminMutation<void>(() => ({ method: 'PATCH', url: `/ledger/adjustments/${adj.id}`, data: { action, notes: notes || undefined } }), { invalidate: ['adjustments', 'enrollment'], success: action === 'APPROVE' ? 'Adjustment approved and posted' : 'Adjustment rejected' });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{action === 'APPROVE' ? 'Approve' : 'Reject'} adjustment</DialogTitle>
          <DialogDescription>
            {adj.direction === 'CREDIT' ? 'Credit' : 'Debit'} {formatMoney(adj.amount)} on {adj.enrollment.enrollmentNumber}: “{adj.reason}”
          </DialogDescription>
        </DialogHeader>
        <FormField label="Notes" optional>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} />
        </FormField>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant={action === 'APPROVE' ? 'primary' : 'danger'} loading={m.isPending} onClick={async () => { await m.mutateAsync(); onClose(); }}>{action === 'APPROVE' ? 'Approve & post' : 'Reject'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
