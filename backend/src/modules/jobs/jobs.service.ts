import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { addDaysUTC, businessToday, formatDisplayDate, toDateOnly } from '../../common/utils/dates';
import { formatINR } from '../../common/utils/money';
import { NotificationService } from '../notifications/notification.service';
import { PaymentsService } from '../payments/payments.service';
import { MaturityService } from '../redemptions/maturity.service';

/**
 * Scheduled background work. Every job is idempotent (dedupe keys / state checks)
 * so running on multiple instances or re-running after a crash is safe.
 */
@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);
  private running = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly maturity: MaturityService,
    private readonly notifications: NotificationService,
  ) {}

  private async once(name: string, fn: () => Promise<unknown>) {
    if (this.running.has(name) || process.env.NODE_ENV === 'test') return;
    this.running.add(name);
    try {
      const result = await fn();
      this.logger.log({ job: name, result });
    } catch (err) {
      this.logger.error({ err, job: name }, 'Job failed');
    } finally {
      this.running.delete(name);
    }
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  reconcilePayments() {
    return this.once('reconcile-payments', () => this.payments.reconcileStale());
  }

  @Cron('0 30 0 * * *', { timeZone: 'Asia/Kolkata' })
  processMaturity() {
    return this.once('process-maturity', () => this.maturity.processDue());
  }

  @Cron('0 0 10 * * *', { timeZone: 'Asia/Kolkata' })
  sendReminders() {
    return this.once('payment-reminders', async () => ({ payments: await this.paymentReminders(), maturity: await this.maturityReminders() }));
  }

  /** One reminder per enrollment in the week before it matures. */
  async maturityReminders(today = businessToday()) {
    const rows = await this.prisma.enrollment.findMany({
      where: { status: { in: ['ACTIVE', 'COMPLETED'] }, maturityDate: { gt: today, lte: addDaysUTC(today, 7) }, customer: { status: 'ACTIVE' } },
      select: { id: true, tenantId: true, customerId: true, enrollmentNumber: true, maturityDate: true, ledgerBalance: true, scheme: { select: { name: true } } },
      take: 5000,
    });
    let sent = 0;
    for (const e of rows) {
      const ok = await this.notifications.notify(null, {
        tenantId: e.tenantId, customerId: e.customerId, type: 'MATURITY_REMINDER', title: 'Your savings mature soon',
        body: `${e.scheme.name} (${e.enrollmentNumber}) matures on ${formatDisplayDate(e.maturityDate)} with ${formatINR(e.ledgerBalance)} saved. Visit the showroom to choose your jewellery.`,
        data: { enrollmentId: e.id, link: `/savings/${e.id}` }, dedupeKey: `maturity-soon-${e.id}`,
      });
      if (ok) sent++;
    }
    return sent;
  }

  /** Reminds customers 3 days before and on the due date, and weekly while overdue. */
  async paymentReminders() {
    const today = businessToday();
    const soon = addDaysUTC(today, 3);
    const due = await this.prisma.installment.findMany({
      where: {
        status: 'PENDING',
        dueDate: { lte: soon },
        enrollment: { status: { in: ['ACTIVE'] }, customer: { status: 'ACTIVE' } },
      },
      include: { enrollment: { select: { id: true, tenantId: true, customerId: true, scheme: { select: { name: true } } } } },
      take: 5000,
    });
    let sent = 0;
    for (const i of due) {
      const days = Math.round((i.dueDate.getTime() - today.getTime()) / 86_400_000);
      const overdue = days < 0;
      if (!(days === 3 || days === 0 || (overdue && -days % 7 === 1))) continue;
      const ok = await this.notifications.notify(null, {
        tenantId: i.enrollment.tenantId,
        customerId: i.enrollment.customerId,
        type: 'PAYMENT_REMINDER',
        title: overdue ? 'Installment overdue' : days === 0 ? 'Installment due today' : 'Upcoming installment',
        body: overdue
          ? `Installment ${i.sequence} of ${i.enrollment.scheme.name} (${formatINR(i.amount)}) was due on ${formatDisplayDate(i.dueDate)}. Pay now to keep your benefits.`
          : `Installment ${i.sequence} of ${i.enrollment.scheme.name} (${formatINR(i.amount)}) is due ${days === 0 ? 'today' : `on ${formatDisplayDate(i.dueDate)}`}.`,
        data: { installmentId: i.id, enrollmentId: i.enrollment.id },
        dedupeKey: `reminder:${i.id}:${toDateOnly(today)}`,
      });
      if (ok) sent++;
    }
    return { candidates: due.length, sent };
  }
}
