import { useState } from 'react';
import { BookPlus, PencilLine, ShieldAlert } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { staffApi } from '@/api/client';
import { Amount } from '@/components/common/amount';
import { InfoRow, PageHeader } from '@/components/common/page';
import { DataTable, type Column } from '@/components/common/data-table';
import { Pagination } from '@/components/common/search-filter';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { LedgerTable } from '@/components/domain/ledger-table';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Avatar, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { CUSTOMER_STATUS, ENROLLMENT_STATUS, INSTALLMENT_STATUS, ORDER_PAYMENT_STATUS, ORDER_STATUS } from '@/constants/status';
import { useLedger } from '@/features/ledger/api';
import { Can, useCan } from '@/routes/guards';
import type { AdminCustomer, AppNotification, AuditLog, Enrollment, Order, Payment, Redemption } from '@/types/api';
import { formatDate, formatDateTime, maskMobile } from '@/utils/format';
import { useAdminGet, useAdminList } from '../api';
import { CustomerFormDialog, CustomerStatusDialog, EnrollCustomerDialog } from '../components/customer-dialogs';
import { AuditTable, EnrollmentsTable, NotificationsTable, PaymentsTable, RedemptionsTable } from '../components/tables';

type ErpSummary = { found: boolean; customerName?: string; totalPurchaseValue?: string; totalPurchaseCount?: number; lastPurchaseDate?: string | null };

export default function CustomerDetailPage() {
  const { id } = useParams();
  const q = useAdminGet<AdminCustomer>('customer', `/customers/${id}`);
  // Jewellery ERP integration — informational only; a customer with no ERP
  // purchase history, or the ERP being unreachable, both just show nothing.
  const erpQ = useAdminGet<ErpSummary>('customer-erp-summary', `/customers/${id}/erp-summary`);
  const [dialog, setDialog] = useState<'edit' | 'status' | 'enroll' | null>(null);
  const [tab, setTab] = useState('overview');
  const can = useCan();

  if (q.isPending) return <CardSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data;

  return (
    <>
      <PageHeader
        back="/admin/customers"
        eyebrow={c.customerCode}
        title={
          <span className="flex items-center gap-4">
            <Avatar src={c.photoUrl} name={c.fullName} className="size-12 text-lg" />
            {c.fullName}
          </span>
        }
        actions={
          <>
            <Can perm="enrollments.create">
              <Button variant="gold" onClick={() => setDialog('enroll')} disabled={c.status !== 'ACTIVE'}>
                <BookPlus /> Enroll in scheme
              </Button>
            </Can>
            <Can perm="customers.update">
              <Button variant="outline" onClick={() => setDialog('edit')} disabled={c.status === 'DELETED'}>
                <PencilLine /> Edit
              </Button>
            </Can>
            <Can perm="customers.deactivate">
              <Button variant="outline" onClick={() => setDialog('status')} disabled={c.status === 'DELETED'}>
                <ShieldAlert /> Status
              </Button>
            </Can>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <div className="space-y-6">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <p className="eyebrow">Personal information</p>
              <StatusBadge status={c.status} map={CUSTOMER_STATUS} />
            </div>
            <dl className="mt-2 divide-y divide-line">
              <InfoRow label="Mobile" value={maskMobile(c.mobile)} />
              <InfoRow label="Email" value={c.email ?? '—'} />
              <InfoRow label="PIN code" value={c.pincode ?? '—'} />
              <InfoRow label="Branch" value={c.branch?.name ?? '—'} />
              <InfoRow label="Joined" value={formatDate(c.createdAt)} />
              <InfoRow label="Last sign-in" value={c.lastLoginAt ? formatDateTime(c.lastLoginAt) : 'Never'} />
            </dl>
            {c.addresses?.[0] && (
              <p className="mt-3 border-t border-line pt-3 text-sm text-ink-2">
                {c.addresses[0].line1}
                {c.addresses[0].line2 && `, ${c.addresses[0].line2}`}, {c.addresses[0].city} {c.addresses[0].pincode}
              </p>
            )}
          </Card>
          {c.stats && (
            <Card className="p-5">
              <p className="eyebrow">Savings</p>
              <Amount value={c.stats.currentBalance} className="mt-2 block font-display text-[34px] text-ink" />
              <dl className="mt-3 divide-y divide-line">
                <InfoRow label="Total paid" value={<Amount value={c.stats.totalPaid} />} />
                <InfoRow label="Open redemptions" value={c.stats.openRedemptions} />
                <InfoRow label="Last payment" value={c.stats.lastPayment ? formatDate(c.stats.lastPayment.paidAt) : '—'} />
                {Object.entries(c.stats.enrollmentsByStatus).map(([s, n]) => (
                  <InfoRow key={s} label={<StatusBadge status={s} map={ENROLLMENT_STATUS} />} value={n} />
                ))}
              </dl>
            </Card>
          )}
          {erpQ.data?.found && (
            <Card className="p-5">
              <p className="eyebrow">Jewellery ERP</p>
              <Amount value={erpQ.data.totalPurchaseValue ?? 0} className="mt-2 block font-display text-[28px] text-ink" />
              <dl className="mt-3 divide-y divide-line">
                <InfoRow label="Purchases" value={erpQ.data.totalPurchaseCount ?? 0} />
                <InfoRow label="Last purchase" value={erpQ.data.lastPurchaseDate ? formatDate(erpQ.data.lastPurchaseDate) : '—'} />
              </dl>
            </Card>
          )}
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex-wrap">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="schemes">Schemes</TabsTrigger>
            {can('installments.read') && <TabsTrigger value="installments">Installments</TabsTrigger>}
            {can('payments.read') && <TabsTrigger value="payments">Payments</TabsTrigger>}
            {can('ledger.read') && <TabsTrigger value="ledger">Ledger</TabsTrigger>}
            {can('orders.read') && <TabsTrigger value="orders">Orders</TabsTrigger>}
            {can('redemptions.read') && <TabsTrigger value="redemptions">Redemptions</TabsTrigger>}
            {can('notifications.read') && <TabsTrigger value="notifications">Notifications</TabsTrigger>}
            {can('audit_logs.read') && <TabsTrigger value="audit">Activity</TabsTrigger>}
          </TabsList>
          <div className="mt-5">
            <TabsContent value="overview"><Overview c={c} onOpen={setTab} /></TabsContent>
            <TabsContent value="schemes"><CustomerTab kind="enrollments" id={c.id} /></TabsContent>
            <TabsContent value="installments"><CustomerTab kind="installments" id={c.id} /></TabsContent>
            <TabsContent value="orders"><CustomerTab kind="orders" id={c.id} /></TabsContent>
            <TabsContent value="payments"><CustomerTab kind="payments" id={c.id} /></TabsContent>
            <TabsContent value="ledger"><CustomerLedger id={c.id} /></TabsContent>
            <TabsContent value="redemptions"><CustomerTab kind="redemptions" id={c.id} /></TabsContent>
            <TabsContent value="notifications"><CustomerTab kind="notifications" id={c.id} /></TabsContent>
            <TabsContent value="audit"><CustomerTab kind="audit" id={c.id} /></TabsContent>
          </div>
        </Tabs>
      </div>

      {dialog === 'edit' && <CustomerFormDialog open onOpenChange={() => setDialog(null)} customer={c} />}
      {dialog === 'status' && <CustomerStatusDialog open onOpenChange={() => setDialog(null)} customer={c} />}
      {dialog === 'enroll' && <EnrollCustomerDialog open onOpenChange={() => setDialog(null)} customer={c} />}
    </>
  );
}

const TAB_SOURCES = {
  enrollments: { url: '/enrollments', param: 'customerId' },
  payments: { url: '/payments', param: 'customerId' },
  redemptions: { url: '/redemptions', param: 'customerId' },
  notifications: { url: '/notifications/admin', param: 'customerId' },
  // Everything the customer did, and everything done to their record
  audit: { url: '/audit-logs', param: 'subjectId' },
  installments: { url: '/installments', param: 'customerId' },
  orders: { url: '/admin/orders', param: 'customerId' },
} as const;

function CustomerTab({ kind, id }: { kind: keyof typeof TAB_SOURCES; id: string }) {
  const [page, setPage] = useState(1);
  const src = TAB_SOURCES[kind];
  const q = useAdminList<unknown>(`customer-${kind}`, src.url, { [src.param]: id, page, limit: 10 });
  const common = { loading: q.isPending, error: q.error, onRetry: () => q.refetch(), dim: q.isPlaceholderData, hideCustomer: true };
  return (
    <>
      {kind === 'enrollments' && <EnrollmentsTable rows={q.data?.items as Enrollment[]} {...common} />}
      {kind === 'payments' && <PaymentsTable rows={q.data?.items as Payment[]} {...common} />}
      {kind === 'redemptions' && <RedemptionsTable rows={q.data?.items as Redemption[]} {...common} />}
      {kind === 'notifications' && <NotificationsTable rows={q.data?.items as AppNotification[]} {...common} />}
      {kind === 'audit' && <AuditTable rows={q.data?.items as AuditLog[]} {...common} />}
      {kind === 'installments' && <InstallmentRows rows={q.data?.items as CustomerInstallment[]} {...common} />}
      {kind === 'orders' && <OrderRows rows={q.data?.items as Order[]} {...common} />}
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={setPage} />}
    </>
  );
}

function CustomerLedger({ id }: { id: string }) {
  const [page, setPage] = useState(1);
  const q = useLedger({ customerId: id, page, limit: 15 }, staffApi);
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <CardSkeleton />;
  if (!q.data.items.length) return <p className="py-10 text-center text-sm text-muted">No ledger entries yet.</p>;
  return (
    <>
      <LedgerTable entries={q.data.items} receiptBase="/admin/receipts" />
      <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={setPage} />
    </>
  );
}

interface CustomerInstallment {
  id: string;
  sequence: number;
  dueDate: string;
  amount: string;
  paidAt: string | null;
  displayStatus: string;
  isOverdue: boolean;
  enrollment: { schemeName: string; enrollmentNumber: string; installmentCount: number };
}

function InstallmentRows({ rows, ...rest }: { rows?: CustomerInstallment[]; loading?: boolean; error?: unknown; onRetry?: () => void; dim?: boolean }) {
  const cols: Column<CustomerInstallment>[] = [
    { key: 'e', header: 'Plan', cell: (i) => <span>{i.enrollment.schemeName}<span className="block font-mono text-[11px] text-muted">{i.enrollment.enrollmentNumber}</span></span> },
    { key: 'n', header: '#', align: 'center', cell: (i) => `${i.sequence}/${i.enrollment.installmentCount}` },
    { key: 'd', header: 'Due', cell: (i) => <span className={i.isOverdue ? 'font-semibold text-danger' : undefined}>{formatDate(i.dueDate)}</span> },
    { key: 'a', header: 'Amount', align: 'right', cell: (i) => <Amount value={i.amount} /> },
    { key: 'p', header: 'Paid', cell: (i) => (i.paidAt ? formatDateTime(i.paidAt) : '—') },
    { key: 's', header: 'Status', cell: (i) => <StatusBadge status={i.displayStatus} map={INSTALLMENT_STATUS} /> },
  ];
  return <DataTable columns={cols} rows={rows} empty="No installments" caption="Installments" {...rest} />;
}

function OrderRows({ rows, ...rest }: { rows?: Order[]; loading?: boolean; error?: unknown; onRetry?: () => void; dim?: boolean }) {
  const navigate = useNavigate();
  const cols: Column<Order>[] = [
    { key: 'd', header: 'Date', cell: (o) => formatDateTime(o.placedAt) },
    { key: 'n', header: 'Order', cell: (o) => <span className="font-mono text-xs font-semibold">{o.orderNumber}</span> },
    { key: 'a', header: 'Amount', align: 'right', cell: (o) => <Amount value={o.total} /> },
    { key: 'p', header: 'Payment', cell: (o) => <StatusBadge status={o.paymentStatus} map={ORDER_PAYMENT_STATUS} /> },
    { key: 's', header: 'Status', cell: (o) => <StatusBadge status={o.status} map={ORDER_STATUS} /> },
  ];
  return <DataTable columns={cols} rows={rows} onRowClick={(o) => navigate(`/admin/orders/${o.id}`)} empty="No orders" caption="Orders" {...rest} />;
}

/** Total rows of a filtered admin list (1-row page), for summary tiles. */
function useCount(url: string, params: Record<string, string>, enabled = true) {
  return useAdminList<unknown>(`customer-count-${url}`, url, { ...params, limit: 1 }, enabled).data?.meta.total;
}

/** Customer 360° overview: the whole relationship in one glance. */
function Overview({ c, onOpen }: { c: AdminCustomer; onOpen: (tab: string) => void }) {
  const can = useCan();
  const pending = useCount('/installments', { customerId: c.id, status: 'PENDING' }, can('installments.read'));
  const overdue = useCount('/installments', { customerId: c.id, status: 'OVERDUE' }, can('installments.read'));
  const payments = useCount('/payments', { customerId: c.id, status: 'SUCCESS' }, can('payments.read'));
  const orders = useCount('/admin/orders', { customerId: c.id }, can('orders.read'));
  const byStatus = c.stats?.enrollmentsByStatus ?? {};
  const active = (byStatus.ACTIVE ?? 0) + (byStatus.PENDING_PAYMENT ?? 0);
  const completed = (byStatus.COMPLETED ?? 0) + (byStatus.MATURED ?? 0) + (byStatus.REDEEMED ?? 0);
  const tiles: [string, React.ReactNode, string?][] = [
    ['Total saved', <Amount key="s" value={c.stats?.totalPaid ?? '0'} />],
    ['Active schemes', active, 'schemes'],
    ['Completed schemes', completed, 'schemes'],
    ['Pending installments', pending === undefined ? '—' : `${pending}${overdue ? ` (${overdue} overdue)` : ''}`, 'installments'],
    ['Successful payments', payments ?? '—', 'payments'],
    ['Ecommerce orders', orders ?? '—', 'orders'],
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {tiles.map(([label, value, tab]) => (
        <button key={label} type="button" disabled={!tab} onClick={() => tab && onOpen(tab)} className="rounded-xl border border-line bg-surface p-5 text-left shadow-soft transition-colors enabled:hover:border-line-strong">
          <p className="eyebrow">{label}</p>
          <p className="mt-2 font-display text-[28px] font-semibold text-ink tabular">{value}</p>
        </button>
      ))}
    </div>
  );
}
