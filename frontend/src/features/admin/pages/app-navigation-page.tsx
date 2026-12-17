import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/common/page';
import { ErrorState, ListSkeleton } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { navIcon } from '@/features/app-config/icons';
import { useCan } from '@/routes/guards';
import { cn } from '@/utils/cn';
import { useAdminMutation } from '../api';
import { SimpleSelect } from '../components/branch-select';
import { SortableList } from '../components/sortable-list';
import { useAdminFeatures, type AdminFeature } from './app-features-page';

type Placement = AdminFeature['navPlacement'];

/** Navigation of the customer app: which features form the bottom bar, which go under "More", their order and labels. */
export default function AppNavigationPage() {
  const q = useAdminFeatures();
  const can = useCan();
  const editable = can('app_features.update');
  const [items, setItems] = useState<AdminFeature[]>([]);
  useEffect(() => {
    if (q.data) setItems([...q.data].sort((a, b) => a.displayOrder - b.displayOrder));
  }, [q.data]);
  const save = useAdminMutation<void>(
    () => ({ method: 'PATCH', url: '/admin/app-config/navigation', data: { items: items.map((f, i) => ({ featureKey: f.featureKey, navPlacement: f.navPlacement, navLabel: f.navLabel ?? null, displayOrder: i })) } }),
    { invalidate: ['app-features'], success: 'Navigation saved' },
  );
  const patch = (key: string, p: Partial<AdminFeature>) => setItems((xs) => xs.map((x) => (x.featureKey === key ? { ...x, ...p } : x)));
  const bottom = items.filter((f) => f.navPlacement === 'BOTTOM' && f.visibility === 'VISIBLE');
  const tooMany = items.filter((f) => f.navPlacement === 'BOTTOM').length > 5;

  return (
    <>
      <PageHeader
        eyebrow="App control"
        title="Navigation"
        description="Arrange the customer app menu. Up to 5 items fit in the bottom bar; the rest appear under “More”. Disabled or hidden features never show, whatever their position."
        actions={editable && <Button onClick={() => (tooMany ? toast.error('The bottom bar can hold at most 5 items') : save.mutate())} loading={save.isPending}><Save /> Save navigation</Button>}
      />
      {q.isPending ? (
        <ListSkeleton rows={8} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
          <SortableList
            items={items}
            getKey={(f) => f.featureKey}
            onChange={setItems}
            disabled={!editable}
            render={(f) => {
              const Icon = navIcon(f.icon);
              return (
                <div className={cn('flex flex-col gap-2 sm:flex-row sm:items-center', f.visibility !== 'VISIBLE' && 'opacity-60')}>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Icon className="size-5 shrink-0 text-brand-ink" strokeWidth={1.6} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">{f.featureName}</p>
                      <p className="text-[11px] text-muted">{f.route}{f.visibility !== 'VISIBLE' && ` · ${f.visibility.toLowerCase()} — not shown`}</p>
                    </div>
                  </div>
                  <Input value={f.navLabel ?? ''} onChange={(e) => patch(f.featureKey, { navLabel: e.target.value.slice(0, 40) || null })} placeholder={f.featureName} className="h-9 sm:w-40" aria-label={`Menu label for ${f.featureName}`} disabled={!editable} />
                  <SimpleSelect label={`${f.featureName} placement`} value={f.navPlacement} onChange={(v) => patch(f.featureKey, { navPlacement: v as Placement })} options={[['BOTTOM', 'Bottom bar'], ['MENU', 'More menu'], ['NONE', 'Not in menu']]} className="sm:w-36" />
                </div>
              );
            }}
          />
          <aside>
            <p className="eyebrow mb-3">Preview · phone</p>
            <Card className="overflow-hidden">
              <div className="h-40 bg-[radial-gradient(circle_at_30%_20%,var(--brand-soft),transparent_60%)]" />
              <div className="grid border-t border-line" style={{ gridTemplateColumns: `repeat(${Math.max(bottom.length, 1)}, minmax(0, 1fr))` }}>
                {bottom.slice(0, 5).map((f) => {
                  const Icon = navIcon(f.icon);
                  return (
                    <div key={f.featureKey} className="flex flex-col items-center gap-1 py-3 text-[10px] font-semibold text-muted">
                      <Icon className="size-5" strokeWidth={1.5} />
                      <span className="truncate">{f.navLabel || f.featureName}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
            {tooMany && <p className="mt-3 text-sm font-medium text-danger">More than 5 items are set to the bottom bar.</p>}
          </aside>
        </div>
      )}
    </>
  );
}
