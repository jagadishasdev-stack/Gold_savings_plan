import { Injectable } from '@nestjs/common';
import { Enrollment, LedgerDirection, LedgerEntryType, Prisma } from '@prisma/client';
import { lockRow, Tx } from '../../prisma/prisma.service';
import { SequenceService } from '../../prisma/sequence.service';
import { AppException } from '../../common/errors/app.exception';
import { money } from '../../common/utils/money';

export interface PostingInput {
  enrollmentId: string;
  type: LedgerEntryType;
  direction: LedgerDirection;
  amount: Prisma.Decimal.Value;
  description: string;
  reference?: string | null;
  installmentId?: string | null;
  paymentId?: string | null;
  createdById?: string | null;
  /** Gold moved with this entry (gold-accumulation enrollments); same direction as the amount. */
  goldWeight?: Prisma.Decimal.Value | null;
}

/**
 * The only code path allowed to write ledger entries. Each posting locks the
 * enrollment row, derives the running balance from it and updates it in the
 * same transaction, so balances can never drift or interleave.
 */
@Injectable()
export class LedgerService {
  constructor(private readonly sequences: SequenceService) {}

  async lockEnrollment(tx: Tx, enrollmentId: string): Promise<Enrollment> {
    await lockRow(tx, 'enrollments', enrollmentId);
    return tx.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
  }

  async post(tx: Tx, input: PostingInput) {
    const amount = money(input.amount);
    if (amount.lte(0)) throw new AppException('INVALID_AMOUNT', 'Ledger amount must be positive');
    const enrollment = await this.lockEnrollment(tx, input.enrollmentId);

    const balanceAfter =
      input.direction === 'CREDIT' ? enrollment.ledgerBalance.plus(amount) : enrollment.ledgerBalance.minus(amount);
    if (balanceAfter.isNegative()) {
      throw AppException.unprocessable('INSUFFICIENT_BALANCE', 'This entry would make the savings balance negative');
    }
    const goldWeight = new Prisma.Decimal(input.goldWeight ?? 0);
    if (goldWeight.isNegative()) throw new AppException('INVALID_GOLD_WEIGHT', 'Gold weight must not be negative');
    const goldBalanceAfter = input.direction === 'CREDIT' ? enrollment.goldBalance.plus(goldWeight) : enrollment.goldBalance.minus(goldWeight);
    if (goldBalanceAfter.isNegative()) throw AppException.unprocessable('INSUFFICIENT_GOLD', 'This entry would make the gold balance negative');

    const entry = await tx.ledgerEntry.create({
      data: {
        tenantId: enrollment.tenantId,
        branchId: enrollment.branchId,
        customerId: enrollment.customerId,
        enrollmentId: enrollment.id,
        installmentId: input.installmentId,
        paymentId: input.paymentId,
        entryNumber: await this.sequences.next(tx, enrollment.tenantId, 'LEDGER'),
        type: input.type,
        direction: input.direction,
        amount,
        balanceAfter,
        goldWeight,
        goldBalanceAfter,
        description: input.description,
        reference: input.reference,
        createdById: input.createdById,
      },
    });
    await tx.enrollment.update({ where: { id: enrollment.id }, data: { ledgerBalance: balanceAfter, goldBalance: goldBalanceAfter } });
    return entry;
  }
}
