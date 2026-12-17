import { toCsv } from './csv';
import { addMonthsUTC, businessToday } from './dates';
import { maskMobile, normaliseMobile } from './mask';
import { formatINR, toPaise } from './money';

describe('money', () => {
  it('converts rupees to paise exactly', () => {
    expect(toPaise('5000')).toBe(500000);
    expect(toPaise('0.29')).toBe(29);
    expect(toPaise('1234.56')).toBe(123456);
  });
  it('refuses sub-paise amounts', () => expect(() => toPaise('1.001')).toThrow());
  it('formats Indian digit grouping', () => {
    expect(formatINR('5500000')).toBe('₹55,00,000');
    expect(formatINR('1234.5')).toBe('₹1,234.50');
    expect(formatINR('999')).toBe('₹999');
  });
});

describe('dates', () => {
  it('adds months across leap years', () => {
    expect(addMonthsUTC(new Date('2028-01-31T00:00:00Z'), 1).toISOString().slice(0, 10)).toBe('2028-02-29');
  });
  it('uses the business time zone for "today"', () => {
    // 20:00 UTC on 1 Mar is already 2 Mar in India.
    expect(businessToday(new Date('2026-03-01T20:00:00Z'), 'Asia/Kolkata').toISOString().slice(0, 10)).toBe('2026-03-02');
  });
});

describe('mobile numbers', () => {
  it.each([
    ['9876543210', '9876543210'],
    ['+91 98765 43210', '9876543210'],
    ['09876543210', '9876543210'],
    ['5876543210', null],
    ['12345', null],
  ])('normalises %s', (input, expected) => expect(normaliseMobile(input)).toBe(expected));
  it('masks all but the last four digits', () => expect(maskMobile('9876543210')).toBe('••••••3210'));
});

describe('csv', () => {
  it('escapes quotes, commas and newlines', () => {
    expect(toCsv(['a'], [['x,"y"\nz']])).toBe('a\r\n"x,""y""\nz"\r\n');
  });
  it('neutralises spreadsheet formulas but keeps negative numbers', () => {
    expect(toCsv(['a', 'b'], [['=HYPERLINK("x")', '-120.50']])).toBe(`a,b\r\n"'=HYPERLINK(""x"")",-120.50\r\n`);
  });
});
