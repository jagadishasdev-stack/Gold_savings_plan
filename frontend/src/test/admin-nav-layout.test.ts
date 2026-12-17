import { describe, expect, it } from 'vitest';
import { ADMIN_NAV, applyNavLayout } from '@/layouts/admin-layout';

describe('admin sidebar layout', () => {
  it('keeps the default without a saved layout', () => {
    expect(applyNavLayout(undefined)).toBe(ADMIN_NAV);
  });
  it('orders saved groups first, keeps the rest in default order and hides items', () => {
    const nav = applyNavLayout({ groupOrder: ['system', 'family'], hiddenItems: ['/admin/gold-rates/history'] });
    expect(nav.slice(0, 2).map((g) => g.key)).toEqual(['system', 'family']);
    expect(nav.slice(2).map((g) => g.key)).toEqual(ADMIN_NAV.map((g) => g.key).filter((k) => !['system', 'family'].includes(k)));
    expect(nav.find((g) => g.key === 'gold')!.items.map((i) => i.to)).toEqual(['/admin/gold-rates']);
  });
});
