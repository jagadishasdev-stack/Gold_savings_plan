import { formatAuditTime, formatMoney, maskMobile, moneyParts, initials, ordinal } from '@/utils/format';

it('shows audit timestamps in IST with seconds across the UTC date boundary', () => {
  const text = formatAuditTime('2026-09-30T20:35:47Z');
  expect(text).toContain('01 Oct 2026');
  expect(text).toContain('02:05:47');
  expect(text).toMatch(/IST$/);
});

describe('money formatting (display only)', () => {
  it('uses Indian digit grouping and hides zero paise', () => {
    expect(formatMoney('5500000')).toBe('₹55,00,000');
    expect(formatMoney('5000.00')).toBe('₹5,000');
  });
  it('shows paise when present', () => {
    expect(formatMoney('1234.5')).toBe('₹1,234.50');
  });
  it('renders a dash for missing values', () => {
    expect(formatMoney(undefined)).toBe('—');
    expect(formatMoney('not-a-number')).toBe('—');
  });
  it('splits amounts for typographic display', () => {
    expect(moneyParts('25000.75')).toEqual({ sign: '', symbol: '₹', whole: '25,000', fraction: '.75' });
  });
});

describe('text helpers', () => {
  it('formats mobile numbers', () => expect(maskMobile('9876543210')).toBe('+91 98765 43210'));
  it('builds initials', () => {
    expect(initials('Ananya Rao')).toBe('AR');
    expect(initials('Meera')).toBe('M');
  });
  it('pads installment numbers', () => expect(ordinal(3)).toBe('03'));
});
