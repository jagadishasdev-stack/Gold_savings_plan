import { Prisma } from '@prisma/client';
import { buildSchedule, maturityDate, monetaryBenefit, progressPercent, totalContribution, validateInstallmentAmount } from './scheme-math';

const rules = { minInstallmentAmount: '1000', maxInstallmentAmount: '100000', amountStep: '500' };
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('scheme math', () => {
  describe('validateInstallmentAmount', () => {
    it.each(['1000', '1500', '5000', '100000'])('accepts %s', (a) => expect(validateInstallmentAmount(rules, a)).toBeNull());
    it('rejects amounts below the minimum', () => expect(validateInstallmentAmount(rules, '999')).toMatch(/between/));
    it('rejects amounts above the maximum', () => expect(validateInstallmentAmount(rules, '100500')).toMatch(/between/));
    it('rejects amounts off the step grid', () => expect(validateInstallmentAmount(rules, '1250')).toMatch(/multiples/));
    it('rejects more than two decimal places', () => expect(validateInstallmentAmount(rules, '1000.005')).toMatch(/decimal/));
  });

  it('builds a monthly schedule that clamps month-end dates', () => {
    const rows = buildSchedule(d('2026-01-31'), 'MONTHLY', 4, '5000');
    expect(rows.map((r) => r.dueDate.toISOString().slice(0, 10))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(rows.every((r) => r.amount.equals(new Prisma.Decimal(5000)))).toBe(true);
    expect(rows.map((r) => r.sequence)).toEqual([1, 2, 3, 4]);
  });

  it('builds weekly schedules', () => {
    const rows = buildSchedule(d('2026-03-01'), 'WEEKLY', 3, '100');
    expect(rows[2].dueDate.toISOString().slice(0, 10)).toBe('2026-03-15');
  });

  it('matures one period after the final installment plus extra days', () => {
    expect(maturityDate(d('2026-01-15'), 'MONTHLY', 11, 0).toISOString().slice(0, 10)).toBe('2026-12-15');
    expect(maturityDate(d('2026-01-15'), 'MONTHLY', 11, 5).toISOString().slice(0, 10)).toBe('2026-12-20');
  });

  it('computes total contribution without floating point error', () => {
    expect(totalContribution('3333.33', 3).toString()).toBe('9999.99');
    expect(totalContribution('0.1', 3).toString()).toBe('0.3');
  });

  describe('monetaryBenefit', () => {
    it('bonus installment = N × installment', () => {
      expect(monetaryBenefit([{ type: 'BONUS_INSTALLMENT', title: '', value: '1' }], '5000', 11).toString()).toBe('5000');
    });
    it('percent of total contribution', () => {
      expect(monetaryBenefit([{ type: 'PERCENT_OF_CONTRIBUTION', title: '', value: '5' }], '3000', 12).toString()).toBe('1800');
    });
    it('rounds half-up to paise', () => {
      expect(monetaryBenefit([{ type: 'PERCENT_OF_CONTRIBUTION', title: '', value: '2.5' }], '333.33', 3).toString()).toBe('25');
    });
    it('ignores non-monetary benefits and sums the rest', () => {
      const b = monetaryBenefit(
        [
          { type: 'MAKING_CHARGE_DISCOUNT', title: '', value: '50' },
          { type: 'INFORMATIONAL', title: '', value: '0' },
          { type: 'FIXED_AMOUNT', title: '', value: '1000' },
          { type: 'BONUS_INSTALLMENT', title: '', value: '1' },
        ],
        '10000',
        11,
      );
      expect(b.toString()).toBe('11000');
    });
  });

  it('progress percent floors and caps', () => {
    expect(progressPercent(8, 11)).toBe(72);
    expect(progressPercent(11, 11)).toBe(100);
    expect(progressPercent(12, 11)).toBe(100);
    expect(progressPercent(0, 0)).toBe(0);
  });
});
