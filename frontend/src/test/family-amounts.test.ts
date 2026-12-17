import { describe, expect, it } from 'vitest';
import { quickAmounts } from '@/features/family/family-payment';

describe('family quick amounts', () => {
  it('derives suggestions from the plan minimum, capped at the maximum', () => {
    expect(quickAmounts('500', '5000')).toEqual([500, 1000, 2500, 5000]);
    expect(quickAmounts('100', '600')).toEqual([100, 200, 500]);
  });
  it('offers nothing for an invalid range', () => {
    expect(quickAmounts('0', '1000')).toEqual([]);
    expect(quickAmounts('1000', '500')).toEqual([]);
  });
});
