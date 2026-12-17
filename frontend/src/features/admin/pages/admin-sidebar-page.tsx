import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/controls';
import { ADMIN_NAV, applyNavLayout, type AdminNavigationLayout } from '@/layouts/admin-layout';
import { useAdminGet, useAdminMutation } from '../api';
import { SortableList } from '../components/sortable-list';

const LOCKED = new Set(['/admin', '/admin/app-control/sidebar']);

/** Store-wide admin sidebar: drag groups into order and choose which pages appear. Pages stay permission-protected either way. */
export default function AdminSidebarPage() {
  const q = useAdminGet<AdminNavigationLayout>('admin-navigation', '/admin/navigation');
  const [groups, setGroups] = useState(ADMIN_NAV);
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    if (!q.data) return;
    setGroups(applyNavLayout({ groupOrder: q.data.groupOrder, hiddenItems: [] }));
    setHidden(q.data.hiddenItems);
  }, [q.data]);
  const save = useAdminMutation<AdminNavigationLayout>((v) => ({ method: 'PUT', url: '/admin/navigation', data: v }), { invalidate: ['admin-navigation'], success: 'Sidebar saved for every admin in this store' });

  if (q.isPending) return <CardSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return (
    <>
      <PageHeader
        eyebrow="App control"
        title="Admin sidebar"
        description="Drag groups into the order your team works in and hide pages you do not use. Each admin still only sees pages their role allows, and hidden pages stay reachable by link."
        actions={<>
          <Button variant="outline" onClick={() => { setGroups(ADMIN_NAV); setHidden([]); }}>Reset to default</Button>
          <Button loading={save.isPending} onClick={() => save.mutate({ groupOrder: groups.map((g) => g.key), hiddenItems: hidden })}>Save sidebar</Button>
        </>}
      />
      <SortableList
        items={groups}
        getKey={(g) => g.key}
        onChange={setGroups}
        render={(g) => (
          <Card className="w-full border-0 p-0 shadow-none">
            <p className="font-semibold text-ink">{g.title || 'Dashboard'}</p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {g.items.map((i) => (
                <label key={i.to} className="flex items-center gap-2 text-sm text-ink-2">
                  <Checkbox
                    checked={!hidden.includes(i.to)}
                    disabled={LOCKED.has(i.to)}
                    onCheckedChange={(on) => setHidden(on ? hidden.filter((x) => x !== i.to) : [...hidden, i.to])}
                  />
                  {i.label}
                </label>
              ))}
            </div>
          </Card>
        )}
      />
    </>
  );
}
