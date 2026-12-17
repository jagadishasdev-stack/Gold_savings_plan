import { Injectable, Logger } from '@nestjs/common';
import { PrismaService, Tx } from '../../prisma/prisma.service';
import { businessToday, formatDisplayDate } from '../../common/utils/dates';
import { formatINR } from '../../common/utils/money';
import { AuditService } from '../audit-logs/audit.service';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationService } from '../notifications/notification.service';
import { monetaryBenefit } from '../schemes/scheme-math';

/**
 * Moves fully-paid enrollments to MATURED on their maturity date and credits the
 * scheme benefit (from the snapshot the customer agreed to) to the ledger.
 */
@Injectable()
export class MaturityService {
  private readonly logger = new Logger(MaturityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  /** Idempotent; must run inside a transaction. Returns true when the enrollment is matured afterwards. */
  async matureIfDue(tx: Tx, enrollmentId: string, today = businessToday()): Promise<boolean> {
    const e = await this.ledger.lockEnrollment(tx, enrollmentId);
    if (e.status === 'MATURED') return true;
    const flexible=e.contributionModel==='FLEXIBLE_CONTRIBUTION';
    if(e.maturityDate>today)return false;
    if(flexible?(!['ACTIVE','COMPLETED'].includes(e.status)||e.totalPaid.lte(0)):(e.status!=='COMPLETED'||e.paidInstallments<e.installmentCount))return false;

    const benefit = monetaryBenefit((e.benefitsSnapshot as any[]) ?? [], flexible?e.totalPaid:e.installmentAmount, flexible?1:e.installmentCount);
    if (benefit.gt(0) && e.benefitCredited.isZero()) {
      await this.ledger.post(tx, {
        enrollmentId: e.id,
        type: 'BENEFIT_CREDIT',
        direction: 'CREDIT',
        amount: benefit,
        description: 'Scheme maturity benefit',
        reference: `BEN-${e.enrollmentNumber}`,
      });
    }
    await tx.enrollment.update({ where: { id: e.id }, data: { status: 'MATURED', maturedAt: new Date(), benefitCredited: benefit.gt(0) ? benefit : e.benefitCredited } });
    await this.notifications.notify(tx, {
      tenantId: e.tenantId,
      customerId: e.customerId,
      type: 'MATURITY_REMINDER',
      title: 'Your savings have matured',
      body: `Enrollment ${e.enrollmentNumber} has matured${benefit.gt(0) ? ` and a benefit of ${formatINR(benefit)} has been added` : ''}. Redeem by ${formatDisplayDate(e.redeemByDate)}.`,
      data: { enrollmentId: e.id },
      dedupeKey: `matured:${e.id}`,
    });
    await this.audit.record(tx, {
      tenantId: e.tenantId, actor: { type: 'system' }, action: 'ENROLLMENT_MATURED', entityType: 'Enrollment', entityId: e.id,
      oldValue: { status: e.status }, newValue: { status: 'MATURED', benefitCredited: benefit },
    });
    return true;
  }

  async processDue(): Promise<number> {
    const today = businessToday();
    const due = await this.prisma.enrollment.findMany({ where: { OR:[{status:'COMPLETED'},{status:'ACTIVE',contributionModel:'FLEXIBLE_CONTRIBUTION'}], maturityDate: { lte: today } }, select: { id: true }, take: 500 });
    let matured = 0;
    for (const { id } of due) {
      try {
        if (await this.prisma.runInTransaction((tx) => this.matureIfDue(tx, id, today))) matured++;
      } catch (err) {
        this.logger.error({ err, enrollmentId: id }, 'Maturity processing failed');
      }
    }
    return matured;
  }
}
