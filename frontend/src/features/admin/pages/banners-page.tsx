import { useState } from 'react';
import { Plus } from 'lucide-react';
import { DataTable, type Column } from '@/components/common/data-table';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page';
import { FilterBar, Pagination } from '@/components/common/search-filter';
import { Badge, StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { BANNER_STATUS } from '@/constants/status';
import { useListParams } from '@/hooks/use-list-params';
import { formatDate } from '@/utils/format';
import { useAdminList, useAdminMutation } from '../api';
import { SimpleSelect } from '../components/branch-select';
import { SingleImageField } from '../components/media';

interface Banner {
  id: string;
  name: string;
  title: string | null;
  subtitle: string | null;
  imageUrl: string;
  mobileImageUrl: string | null;
  desktopImageUrl: string | null;
  ctaText: string | null;
  ctaLink: string | null;
  startsAt: string | null;
  endsAt: string | null;
  status: 'DRAFT' | 'ACTIVE' | 'INACTIVE';
  priority: number;
  live: boolean;
}

export default function BannersPage() {
  const { values, page, set } = useListParams<{ status: string }>({ status: 'ALL' });
  const q = useAdminList<Banner>('banners', '/admin/banners', { page, status: values.status === 'ALL' ? undefined : values.status });
  const [editing, setEditing] = useState<Banner | 'new' | null>(null);
  const toggle = useAdminMutation<Banner>((b) => ({ method: 'PATCH', url: `/admin/banners/${b.id}`, data: { status: b.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' } }), { invalidate: ['banners'], success: 'Banner updated' });

  const cols: Column<Banner>[] = [
    { key: 'i', header: '', className: 'w-28', cell: (b) => <img src={b.imageUrl} alt="" className="h-12 w-24 rounded-md object-cover" /> },
    { key: 'n', header: 'Banner', cell: (b) => <span className="block"><span className="font-semibold text-ink">{b.name}</span><span className="block text-xs text-muted">{b.title}</span></span> },
    { key: 'l', header: 'Link', cell: (b) => (b.ctaLink ? <span className="font-mono text-xs">{b.ctaText} → {b.ctaLink}</span> : '—') },
    { key: 'd', header: 'Schedule', cell: (b) => `${b.startsAt ? formatDate(b.startsAt) : 'Now'} – ${b.endsAt ? formatDate(b.endsAt) : 'open'}` },
    { key: 'p', header: 'Priority', align: 'center', cell: (b) => b.priority },
    { key: 's', header: 'Status', cell: (b) => <span className="inline-flex items-center gap-1.5"><StatusBadge status={b.status} map={BANNER_STATUS} />{b.live && <Badge tone="success" dot={false}>Live</Badge>}</span> },
    {
      key: 't',
      header: <span className="sr-only">Active</span>,
      cell: (b) => (
        <span onClick={(e) => e.stopPropagation()}>
          <Switch checked={b.status === 'ACTIVE'} onCheckedChange={() => toggle.mutate(b)} aria-label={b.status === 'ACTIVE' ? `Deactivate ${b.name}` : `Activate ${b.name}`} />
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Marketing"
        title="Banners"
        description="Promotional banners on the customer home screen. Active banners inside their schedule appear automatically, highest priority first."
        actions={<Button onClick={() => setEditing('new')}><Plus /> New banner</Button>}
      />
      <FilterBar>
        <SimpleSelect label="Status" value={values.status} onChange={(v) => set({ status: v })} options={[['ALL', 'All statuses'], ['ACTIVE', 'Active'], ['DRAFT', 'Draft'], ['INACTIVE', 'Inactive']]} />
      </FilterBar>
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} dim={q.isPlaceholderData} onRowClick={setEditing} empty="No banners yet" caption="Banners" />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
      {editing && <BannerDialog banner={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function BannerDialog({ banner, onClose }: { banner?: Banner; onClose: () => void }) {
  const [v, setV] = useState({
    name: banner?.name ?? '', title: banner?.title ?? '', subtitle: banner?.subtitle ?? '', imageUrl: banner?.imageUrl ?? '', mobileImageUrl: banner?.mobileImageUrl ?? '',
    desktopImageUrl: banner?.desktopImageUrl ?? '', ctaText: banner?.ctaText ?? '', ctaLink: banner?.ctaLink ?? '', startsAt: banner?.startsAt?.slice(0, 10) ?? '',
    endsAt: banner?.endsAt?.slice(0, 10) ?? '', status: banner?.status ?? 'DRAFT', priority: String(banner?.priority ?? 0),
  });
  const s = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((x) => ({ ...x, [k]: e.target.value }));
  const opt = (x: string) => (x.trim() ? x.trim() : banner ? null : undefined);
  const data = {
    name: v.name.trim(), title: opt(v.title), subtitle: opt(v.subtitle), imageUrl: v.imageUrl, mobileImageUrl: opt(v.mobileImageUrl), desktopImageUrl: opt(v.desktopImageUrl),
    ctaText: opt(v.ctaText), ctaLink: opt(v.ctaLink), startsAt: v.startsAt ? new Date(`${v.startsAt}T00:00:00`).toISOString() : banner ? null : undefined,
    endsAt: v.endsAt ? new Date(`${v.endsAt}T23:59:59`).toISOString() : banner ? null : undefined, status: v.status, priority: Number(v.priority) || 0,
  };
  const save = useAdminMutation<void>(() => (banner ? { method: 'PATCH', url: `/admin/banners/${banner.id}`, data } : { method: 'POST', url: '/admin/banners', data }), { invalidate: ['banners'], success: 'Banner saved' });
  const remove = useAdminMutation<void>(() => ({ method: 'DELETE', url: `/admin/banners/${banner?.id}` }), { invalidate: ['banners'], success: 'Banner deleted' });
  const linkOk = !v.ctaLink || /^(https?:\/\/|\/)\S+$/.test(v.ctaLink);
  const valid = v.name.trim().length >= 2 && !!v.imageUrl && linkOk && (!v.startsAt || !v.endsAt || v.endsAt >= v.startsAt);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{banner ? 'Edit banner' : 'New banner'}</DialogTitle>
          <DialogDescription>Use a wide image (about 1600 × 700). Add a separate mobile image if the main one crops badly on phones.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Banner name" required hint="Internal, e.g. Dussehra Offer"><Input value={v.name} onChange={s('name')} /></FormField>
          <FormField label="Priority" hint="Higher shows first"><Input inputMode="numeric" value={v.priority} onChange={(e) => setV((x) => ({ ...x, priority: e.target.value.replace(/\D/g, '') }))} /></FormField>
          <FormField label="Title" optional><Input value={v.title} onChange={s('title')} /></FormField>
          <FormField label="Subtitle" optional><Input value={v.subtitle} onChange={s('subtitle')} /></FormField>
          <FormField label="Image" required className="sm:col-span-2"><SingleImageField value={v.imageUrl} onChange={(url) => setV((x) => ({ ...x, imageUrl: url }))} folder="banners" /></FormField>
          <FormField label="Mobile image" optional><SingleImageField value={v.mobileImageUrl} onChange={(url) => setV((x) => ({ ...x, mobileImageUrl: url }))} folder="banners" /></FormField>
          <FormField label="Desktop image" optional><SingleImageField value={v.desktopImageUrl} onChange={(url) => setV((x) => ({ ...x, desktopImageUrl: url }))} folder="banners" /></FormField>
          <FormField label="Button text" optional><Input value={v.ctaText} onChange={s('ctaText')} placeholder="Shop now" /></FormField>
          <FormField label="Button link" optional error={linkOk ? undefined : 'Use an app path like /shop or a full https:// link'}><Input value={v.ctaLink} onChange={s('ctaLink')} placeholder="/shop?category=bangles" /></FormField>
          <FormField label="Start date" optional><Input type="date" value={v.startsAt} onChange={s('startsAt')} /></FormField>
          <FormField label="End date" optional><Input type="date" value={v.endsAt} onChange={s('endsAt')} /></FormField>
          <FormField label="Status"><SimpleSelect label="Status" value={v.status} onChange={(x) => setV((y) => ({ ...y, status: x as Banner['status'] }))} options={[['DRAFT', 'Draft'], ['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']]} className="w-full" /></FormField>
        </div>
        <DialogFooter>
          {banner && <Button variant="danger-outline" className="sm:mr-auto" loading={remove.isPending} onClick={async () => { await remove.mutateAsync(); onClose(); }}>Delete</Button>}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!valid} loading={save.isPending} onClick={async () => { await save.mutateAsync(); onClose(); }}>Save banner</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
