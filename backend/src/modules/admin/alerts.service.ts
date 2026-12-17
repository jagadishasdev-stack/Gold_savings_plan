import { Injectable } from '@nestjs/common';
import { StaffActor } from '../../common/context/actor';
import { PERMISSIONS } from '../../common/rbac';
import { businessToday } from '../../common/utils/dates';
import { PrismaService } from '../../prisma/prisma.service';

export interface AdminAlert {
  key: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  message: string;
  count: number;
  url: string;
  since?: Date | null;
}

/** Above this many failed payments in an hour the alert is raised as critical. */
const FAILED_SPIKE = 5;

/**
 * Admin notification centre. Alerts are derived live from the data (never stored),
 * so they clear themselves when the underlying work is done. Each alert is shown
 * only to users who can act on it.
 */
@Injectable()
export class AlertsService {
  constructor(private readonly prisma: PrismaService) {}

  async alerts(actor: StaffActor): Promise<{ alerts: AdminAlert[]; total: number; generatedAt: Date }> {
    const can = (p: string) => actor.permissions.includes(p);
    const tenantId = actor.tenantId;
    const b = actor.branchId ? { branchId: actor.branchId } : {};
    const hourAgo = new Date(Date.now() - 3_600_000);
    const dayAgo = new Date(Date.now() - 86_400_000);
    const today = businessToday();
    const out: AdminAlert[] = [];
    const jobs: Promise<void>[] = [];

    if (can(PERMISSIONS.PAYMENTS_READ)) {
      jobs.push(
        (async () => {
          const [lastHour, lastDay, attention] = await Promise.all([
            this.prisma.payment.count({ where: { tenantId, ...b, status: 'FAILED', updatedAt: { gte: hourAgo } } }),
            this.prisma.payment.findMany({ where: { tenantId, ...b, status: 'FAILED', updatedAt: { gte: dayAgo } }, select: { updatedAt: true }, orderBy: { updatedAt: 'desc' } }),
            this.prisma.payment.count({ where: { tenantId, ...b, requiresAttention: true } }),
          ]);
          if (lastHour >= FAILED_SPIKE) {
            out.push({ key: 'failed-spike', severity: 'critical', title: 'Unusual number of failed payments', message: `${lastHour} payments failed in the last hour. Check the payment gateway status.`, count: lastHour, url: '/admin/payments?status=FAILED' });
          } else if (lastDay.length) {
            out.push({ key: 'failed-payments', severity: 'warning', title: 'Failed payments', message: `${lastDay.length} payment${lastDay.length > 1 ? 's' : ''} failed in the last 24 hours.`, count: lastDay.length, url: '/admin/payments?status=FAILED', since: lastDay[0].updatedAt });
          }
          if (attention) {
            out.push({ key: 'payment-attention', severity: 'critical', title: 'Payments need a refund', message: `${attention} captured payment${attention > 1 ? 's were' : ' was'} not applied (for example duplicates).`, count: attention, url: '/admin/payments?requiresAttention=true' });
          }
        })(),
      );
    }

    if (can(PERMISSIONS.INSTALLMENTS_READ)) {
      jobs.push(
        this.prisma.installment
          .count({ where: { tenantId, status: { in: ['PENDING', 'PROCESSING'] }, dueDate: { lt: today }, enrollment: { status: { in: ['ACTIVE', 'PENDING_PAYMENT'] }, ...b } } })
          .then((n) => {
            if (n) out.push({ key: 'overdue', severity: 'warning', title: 'Overdue installments', message: `${n} installment${n > 1 ? 's are' : ' is'} past due.`, count: n, url: '/admin/installments?status=OVERDUE' });
          }),
      );
    }

    if (can(PERMISSIONS.REDEMPTIONS_READ)) {
      jobs.push(
        this.prisma.redemptionRequest.findMany({ where: { tenantId, ...b, status: 'REQUESTED' }, select: { createdAt: true }, orderBy: { createdAt: 'desc' } }).then((rows) => {
          if (rows.length) out.push({ key: 'redemptions', severity: 'info', title: 'New redemption requests', message: `${rows.length} request${rows.length > 1 ? 's are' : ' is'} waiting for review.`, count: rows.length, url: '/admin/redemptions', since: rows[0].createdAt });
        }),
      );
    }

    if (can(PERMISSIONS.ORDERS_READ)) {
      jobs.push(
        this.prisma.order.findMany({ where: { tenantId, ...b, status: 'PLACED' }, select: { createdAt: true }, orderBy: { createdAt: 'desc' } }).then((rows) => {
          if (rows.length) out.push({ key: 'orders', severity: 'info', title: 'New ecommerce orders', message: `${rows.length} order${rows.length > 1 ? 's' : ''} to confirm.`, count: rows.length, url: '/admin/orders?status=PLACED', since: rows[0].createdAt });
        }),
      );
      jobs.push(
        this.prisma.order.count({ where: { tenantId, ...b, status: 'RETURN_REQUESTED' } }).then((n) => {
          if (n) out.push({ key: 'returns', severity: 'warning', title: 'Return requests', message: `${n} order${n > 1 ? 's have' : ' has'} a pending return.`, count: n, url: '/admin/orders?status=RETURN_REQUESTED' });
        }),
      );
    }

    if (can(PERMISSIONS.PRODUCTS_READ)) {
      jobs.push(
        this.prisma
          .$queryRaw<{ low: bigint; out: bigint }[]>`
            SELECT COUNT(*) FILTER (WHERE i.quantity > 0 AND i.quantity <= i.low_stock_threshold) AS low,
                   COUNT(*) FILTER (WHERE i.quantity = 0) AS out
              FROM inventory i JOIN products p ON p.id = i.product_id
             WHERE i.tenant_id = ${tenantId}::uuid AND p.deleted_at IS NULL AND p.status IN ('ACTIVE','OUT_OF_STOCK') AND p.visible`
          .then(([r]) => {
            const low = Number(r?.low ?? 0);
            const none = Number(r?.out ?? 0);
            if (none) out.push({ key: 'out-of-stock', severity: 'warning', title: 'Out of stock', message: `${none} listed item${none > 1 ? 's are' : ' is'} out of stock.`, count: none, url: '/admin/inventory?stock=OUT' });
            if (low) out.push({ key: 'low-stock', severity: 'info', title: 'Low inventory', message: `${low} item${low > 1 ? 's are' : ' is'} at or below the low-stock level.`, count: low, url: '/admin/inventory?stock=LOW' });
          }),
      );
    }

    if (can(PERMISSIONS.SUPPORT_MANAGE)) {
      jobs.push(
        this.prisma.supportRequest.findMany({ where: { tenantId, ...b, status: 'OPEN' }, select: { createdAt: true }, orderBy: { createdAt: 'desc' } }).then((rows) => {
          if (rows.length) out.push({ key: 'support', severity: 'info', title: 'Customer support requests', message: `${rows.length} open request${rows.length > 1 ? 's' : ''}.`, count: rows.length, url: '/admin/support', since: rows[0].createdAt });
        }),
      );
    }

    if (can(PERMISSIONS.SETTINGS_READ) || can(PERMISSIONS.PAYMENTS_READ)) {
      jobs.push(
        Promise.all([
          this.prisma.paymentWebhook.count({ where: { processingError: { not: null }, receivedAt: { gte: dayAgo } } }),
          this.prisma.reportExport.count({ where: { tenantId, status: 'FAILED', createdAt: { gte: dayAgo } } }),
          this.prisma.notificationCampaign.count({ where: { tenantId, status: 'FAILED', updatedAt: { gte: dayAgo } } }),
        ]).then(([webhooks, exportsFailed, campaigns]) => {
          const n = webhooks + exportsFailed + campaigns;
          if (!n) return;
          const parts = [webhooks && `${webhooks} gateway webhook error${webhooks > 1 ? 's' : ''}`, exportsFailed && `${exportsFailed} failed export${exportsFailed > 1 ? 's' : ''}`, campaigns && `${campaigns} failed notification campaign${campaigns > 1 ? 's' : ''}`].filter(Boolean);
          out.push({ key: 'system', severity: 'critical', title: 'System errors', message: `${parts.join(', ')} in the last 24 hours.`, count: n, url: webhooks ? '/admin/payments' : exportsFailed ? '/admin/reports/exports' : '/admin/notifications' });
        }),
      );
    }

    await Promise.all(jobs);
    const rank = { critical: 0, warning: 1, info: 2 };
    out.sort((a, b2) => rank[a.severity] - rank[b2.severity]);
    return { alerts: out, total: out.reduce((n, a) => n + a.count, 0), generatedAt: new Date() };
  }
}
