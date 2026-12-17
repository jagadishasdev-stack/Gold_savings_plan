import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { PageHeader } from '@/components/common/page';
import { ErrorState, ListSkeleton } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { useCan } from '@/routes/guards';
import { cn } from '@/utils/cn';
import { useAdminGet, useAdminMutation } from '../api';
import { SortableList } from '../components/sortable-list';
import { useAdminFeatures } from './app-features-page';

interface Section {
  id: string;
  key: string;
  title: string;
  enabled: boolean;
  sortOrder: number;
  dependsOn: string | null;
}

const DESCRIBE: Record<string, string> = {
  HERO_BANNER: 'Rotating promotional banners (Marketing → Banners)',
  SAVINGS_SUMMARY: 'Total saved, primary plan progress and overdue alert',
  QUICK_ACTIONS: 'Pay installment, ledger, schemes, shop shortcuts',
  ACTIVE_SCHEME: 'Details of the customer’s main savings plan',
  GOLD_RATE: 'Today’s 18K / 22K / 24K rates',
  SHOP: 'Category tiles linking into the shop',
  FEATURED_PRODUCTS: 'Products marked “Featured”',
  LATEST_PRODUCTS: 'Newest products',
  OFFERS: 'Active offers',
  NOTIFICATIONS: 'The latest three notifications',
  BRANCH_INFO: 'Address, hours and call button for the showroom',
  FAMILY_SAVINGS: 'Family groups the customer belongs to, with their shared balance',
  REWARDS: 'The customer’s latest family rewards (hidden until one is earned)',
  TESTIMONIALS: 'Customer quotes managed under App control → Content (hidden when empty)',
};

/** Homepage control: enable, disable and drag to reorder the sections of the customer home screen. */
export default function AppHomepagePage() {
  const q = useAdminGet<Section[]>('homepage', '/admin/app-config/homepage');
  const features = useAdminFeatures();
  const can = useCan();
  const editable = can('app_features.update');
  const [items, setItems] = useState<Section[]>([]);
  useEffect(() => {
    if (q.data) setItems([...q.data].sort((a, b) => a.sortOrder - b.sortOrder));
  }, [q.data]);
  const save = useAdminMutation<void>(() => ({ method: 'PATCH', url: '/admin/app-config/homepage', data: { sections: items.map((s, i) => ({ key: s.key, enabled: s.enabled, title: s.title, sortOrder: i })) } }), {
    invalidate: ['homepage'],
    success: 'Homepage saved',
  });
  const disabledFeature = (key: string | null) => !!key && features.data?.find((f) => f.featureKey === key)?.visibility === 'DISABLED';

  return (
    <>
      <PageHeader
        eyebrow="App control"
        title="Homepage sections"
        description="Choose what customers see on the home screen and in what order. Drag to reorder."
        actions={editable && <Button onClick={() => save.mutate()} loading={save.isPending}><Save /> Save homepage</Button>}
      />
      {q.isPending ? (
        <ListSkeleton rows={8} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
          <SortableList
            items={items}
            getKey={(s) => s.key}
            onChange={setItems}
            disabled={!editable}
            render={(s) => {
              const blocked = disabledFeature(s.dependsOn);
              return (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <Input value={s.title} onChange={(e) => setItems((xs) => xs.map((x) => (x.key === s.key ? { ...x, title: e.target.value } : x)))} className="h-9 max-w-xs font-semibold" aria-label="Section title" disabled={!editable} />
                    <p className="mt-1 text-xs text-muted">
                      {DESCRIBE[s.key]}
                      {blocked && <span className="font-semibold text-warning"> · hidden while {s.dependsOn?.toLowerCase().replace('_', ' ')} is disabled</span>}
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={s.enabled} disabled={!editable} onCheckedChange={(on) => setItems((xs) => xs.map((x) => (x.key === s.key ? { ...x, enabled: on } : x)))} aria-label={`${s.title} ${s.enabled ? 'on' : 'off'}`} />
                    <span className={cn('w-8 font-semibold', s.enabled ? 'text-success' : 'text-muted')}>{s.enabled ? 'ON' : 'OFF'}</span>
                  </label>
                </div>
              );
            }}
          />
          <aside>
            <p className="eyebrow mb-3">Preview · order on the home screen</p>
            <Card className="space-y-2 p-3">
              {items.filter((s) => s.enabled && !disabledFeature(s.dependsOn)).map((s, i) => (
                <div key={s.key} className={cn('rounded-md border border-line px-3 text-xs font-semibold text-ink-2', s.key === 'HERO_BANNER' || s.key === 'SAVINGS_SUMMARY' ? 'bg-night py-6 text-on-night' : 'bg-surface-2 py-3')}>
                  {i + 1}. {s.title}
                </div>
              ))}
            </Card>
          </aside>
        </div>
      )}
    </>
  );
}
