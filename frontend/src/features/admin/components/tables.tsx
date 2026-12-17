import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { DataTable, type Column } from '@/components/common/data-table';
import { Badge, StatusBadge } from '@/components/common/status-badge';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { ENROLLMENT_STATUS, NOTIFICATION_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS, REDEMPTION_STATUS } from '@/constants/status';
import type { AppNotification, AuditLog, Enrollment, Payment, Redemption } from '@/types/api';
import { formatAuditTime, formatDate, formatDateTime } from '@/utils/format';

type TableProps<T> = { rows?: T[]; loading?: boolean; error?: unknown; onRetry?: () => void; dim?: boolean; hideCustomer?: boolean };

export function EnrollmentsTable({ rows, hideCustomer, ...rest }: TableProps<Enrollment>) {
  const navigate = useNavigate();
  const cols: Column<Enrollment>[] = [
    { key: 'no', header: 'Enrollment', cell: (e) => <span className="font-mono text-xs font-semibold text-ink">{e.enrollmentNumber}</span> },
    ...(!hideCustomer ? [{ key: 'c', header: 'Customer', cell: (e: Enrollment) => <CustomerCell name={e.customer?.fullName} code={e.customer?.customerCode} /> }] : []),
    { key: 's', header: 'Scheme', cell: (e) => e.scheme.name },
    { key: 'a', header: 'Installment', align: 'right', cell: (e) => <Amount value={e.installmentAmount} /> },
    { key: 'p', header: 'Paid', align: 'center', cell: (e) => <span className="tabular">{e.paidInstallments}/{e.installmentCount}</span> },
    { key: 'b', header: 'Balance', align: 'right', cell: (e) => <Amount value={e.ledgerBalance} className="text-ink" /> },
    { key: 'n', header: 'Next due', cell: (e) => (e.summary.nextInstallment ? <span className={e.summary.nextInstallment.isOverdue ? 'font-semibold text-danger' : undefined}>{formatDate(e.summary.nextInstallment.dueDate)}</span> : '—') },
    { key: 'st', header: 'Status', cell: (e) => <StatusBadge status={e.status} map={ENROLLMENT_STATUS} /> },
    { key: 'go', header: <span className="sr-only">Open</span>, cell: () => <ChevronRight className="size-4 text-muted" />, className: 'w-8' },
  ];
  return <DataTable columns={cols} rows={rows} onRowClick={(e) => navigate(`/admin/enrollments/${e.id}`)} empty="No enrollments" caption="Enrollments" {...rest} />;
}

export function PaymentsTable({ rows, hideCustomer, onSelect, ...rest }: TableProps<Payment> & { onSelect?: (p: Payment) => void }) {
  const navigate = useNavigate();
  const cols: Column<Payment>[] = [
    { key: 'd', header: 'Date', cell: (p) => <span className="whitespace-nowrap">{formatDateTime(p.paidAt ?? p.createdAt)}</span> },
    { key: 'r', header: 'Receipt', cell: (p) => <span className="font-mono text-xs">{p.receiptNumber ?? '—'}</span> },
    ...(!hideCustomer ? [{ key: 'c', header: 'Customer', cell: (p: Payment) => <CustomerCell name={p.customer.fullName} code={p.customer.customerCode} /> }] : []),
    { key: 's', header: 'Scheme', cell: (p) => <span>{p.enrollment.schemeName} <span className="text-muted">· #{p.installment.sequence}</span></span> },
    { key: 'm', header: 'Method', cell: (p) => <span>{p.method ? PAYMENT_METHOD_LABEL[p.method] : '—'}{p.channel === 'COUNTER' && <span className="ml-1 text-xs text-muted">(counter)</span>}</span> },
    { key: 'a', header: 'Amount', align: 'right', cell: (p) => <Amount value={p.amount} className="text-ink" /> },
    {
      key: 'st',
      header: 'Status',
      cell: (p) => (
        <span className="inline-flex items-center gap-1.5">
          <StatusBadge status={p.status} map={PAYMENT_STATUS} />
          {p.requiresAttention && <Badge tone="danger">Review</Badge>}
        </span>
      ),
    },
  ];
  return <DataTable columns={cols} rows={rows} onRowClick={onSelect ?? ((p) => p.receiptNumber && navigate(`/admin/receipts/${p.id}`))} empty="No payments" caption="Payments" {...rest} />;
}

export function RedemptionsTable({ rows, hideCustomer, onSelect, ...rest }: TableProps<Redemption> & { onSelect?: (r: Redemption) => void }) {
  const cols: Column<Redemption>[] = [
    { key: 'n', header: 'Request', cell: (r) => <span className="font-mono text-xs font-semibold text-ink">{r.requestNumber}</span> },
    ...(!hideCustomer ? [{ key: 'c', header: 'Customer', cell: (r: Redemption) => <CustomerCell name={r.customer?.fullName} code={r.customer?.customerCode} /> }] : []),
    { key: 'e', header: 'Plan', cell: (r) => <span>{r.enrollment?.scheme.name} <span className="font-mono text-xs text-muted">{r.enrollment?.enrollmentNumber}</span></span> },
    { key: 'a', header: 'Eligible', align: 'right', cell: (r) => <Amount value={r.eligibleAmount} className="text-ink" /> },
    { key: 'p', header: 'Type', cell: (r) => (r.isPremature ? <Badge tone="warning" dot={false}>Early</Badge> : <Badge tone="brand" dot={false}>Matured</Badge>) },
    { key: 'd', header: 'Requested', cell: (r) => formatDate(r.createdAt) },
    { key: 's', header: 'Status', cell: (r) => <StatusBadge status={r.status} map={REDEMPTION_STATUS} /> },
  ];
  return <DataTable columns={cols} rows={rows} onRowClick={onSelect} empty="No redemption requests" caption="Redemptions" {...rest} />;
}

export function NotificationsTable({ rows, ...rest }: TableProps<AppNotification>) {
  const cols: Column<AppNotification>[] = [
    { key: 'd', header: 'Sent', cell: (n) => <span className="whitespace-nowrap">{formatDateTime(n.createdAt)}</span> },
    { key: 'c', header: 'Customer', cell: (n) => n.customer?.fullName ?? '—' },
    { key: 't', header: 'Type', cell: (n) => <Badge tone="neutral" dot={false}>{NOTIFICATION_LABEL[n.type]}</Badge> },
    { key: 'm', header: 'Message', cell: (n) => <span><span className="font-semibold text-ink">{n.title}</span><span className="block max-w-md truncate text-xs text-muted">{n.body}</span></span> },
    { key: 'r', header: 'Read', cell: (n) => (n.readAt ? formatDate(n.readAt) : <span className="text-muted">Unread</span>) },
  ];
  return <DataTable columns={cols} rows={rows} empty="No notifications" caption="Notifications" {...rest} />;
}

/** Audit trail with an inspector drawer showing before/after JSON. */
export function AuditTable({ rows, ...rest }: TableProps<AuditLog>) {
  const [open, setOpen] = useState<AuditLog | null>(null);
  const cols: Column<AuditLog>[] = [
    { key: 't', header: 'Time (IST)', cell: (a) => <time dateTime={a.createdAt} className="whitespace-nowrap">{formatAuditTime(a.createdAt)}</time> },
    { key: 'ac', header: 'Changed by', cell: (a) => <span>{a.actorName ?? '—'} <span className="text-xs text-muted">({a.actorType === 'USER' ? 'admin / staff' : a.actorType.toLowerCase()})</span>{a.actorId && <span className="block font-mono text-xs text-muted" title={a.actorId}>ID: {a.actorId.slice(0, 8)}</span>}</span> },
    { key: 'a', header: 'Action', cell: (a) => <span className="font-mono text-xs font-semibold text-ink">{a.action}</span> },
    { key: 'e', header: 'Entity', cell: (a) => <span>{a.entityType} <span className="font-mono text-[11px] text-muted">{a.entityId?.slice(0, 8)}</span></span> },
    { key: 'ip', header: 'IP', cell: (a) => <span className="font-mono text-xs">{a.ip ?? '—'}</span> },
  ];
  return (
    <>
      <DataTable columns={cols} rows={rows} onRowClick={setOpen} empty="No audit events" caption="Audit log" {...rest} />
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent width="sm:max-w-2xl">
          {open && (
            <div className="overflow-y-auto p-6 sm:p-8">
              <p className="eyebrow">{formatAuditTime(open.createdAt)}</p>
              <h2 className="mt-1 font-mono text-lg font-semibold text-ink">{open.action}</h2>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                {[
                  ['Actor', `${open.actorName ?? '—'} (${open.actorType})`],
                  ['Actor ID', open.actorId ?? '—'],
                  ['Entity', `${open.entityType} ${open.entityId ?? ''}`],
                  ['IP address', open.ip ?? '—'],
                  ['Request ID', open.requestId ?? '—'],
                ].map(([l, v]) => (
                  <div key={l}>
                    <dt className="text-xs text-muted">{l}</dt>
                    <dd className="break-all font-mono text-xs text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
              {open.userAgent && <p className="mt-3 break-all text-xs text-muted">{open.userAgent}</p>}
              {[['Before', open.oldValue], ['After', open.newValue]].map(([l, v]) =>
                v ? (
                  <div key={String(l)} className="mt-5">
                    <p className="eyebrow mb-2">{String(l)}</p>
                    <pre className="max-h-80 overflow-auto rounded-lg bg-surface-2 p-4 text-[11.5px] leading-relaxed text-ink-2">{JSON.stringify(v, null, 2)}</pre>
                  </div>
                ) : null,
              )}
            </div>
          )}
        </SheetContent>
      </Dialog>
    </>
  );
}

export function CustomerCell({ name, code }: { name?: string; code?: string }) {
  return (
    <span className="block">
      <span className="font-semibold text-ink">{name ?? '—'}</span>
      {code && <span className="block font-mono text-[11px] text-muted">{code}</span>}
    </span>
  );
}
