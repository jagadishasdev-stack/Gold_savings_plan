import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Send, Users, X } from 'lucide-react';
import { request, staffApi } from '@/api/client';
import { ConfirmationDialog } from '@/components/common/confirm-dialog';
import { DataTable, type Column } from '@/components/common/data-table';
import { FormField } from '@/components/common/form-field';
import { PageHeader, SectionHeading } from '@/components/common/page';
import { FilterChips, Pagination, SearchBar } from '@/components/common/search-filter';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { Input, Textarea } from '@/components/ui/input';
import { CAMPAIGN_STATUS } from '@/constants/status';
import { useBranding } from '@/hooks/use-branding';
import { useDebounce } from '@/hooks/use-utils';
import { useListParams } from '@/hooks/use-list-params';
import { Can, useCan } from '@/routes/guards';
import type { AdminCustomer, AppNotification, Paginated } from '@/types/api';
import { formatDateTime } from '@/utils/format';
import { useAdminList, useAdminMutation } from '../api';
import { SimpleSelect } from '../components/branch-select';
import { SingleImageField } from '../components/media';
import { NotificationsTable } from '../components/tables';
import { useSchemeOptions } from './enrollments-page';

type TargetKind = 'ALL' | 'SELECTED' | 'BRANCH' | 'SCHEME' | 'OVERDUE' | 'UPCOMING';
interface Campaign {
  id: string;
  type: string;
  title: string;
  body: string;
  imageUrl: string | null;
  deepLink: string | null;
  target: { kind: TargetKind; days?: number };
  scheduledAt: string;
  status: keyof typeof CAMPAIGN_STATUS;
  recipients: number;
  sentAt: string | null;
  createdByName: string | null;
  error: string | null;
}

const TARGETS: { value: TargetKind; label: string }[] = [
  { value: 'ALL', label: 'All customers' },
  { value: 'SELECTED', label: 'Selected customers' },
  { value: 'BRANCH', label: 'Customers of a branch' },
  { value: 'SCHEME', label: 'Enrolled in a scheme' },
  { value: 'OVERDUE', label: 'With overdue installments' },
  { value: 'UPCOMING', label: 'With upcoming installments' },
];

const LINKS: [string, string][] = [
  ['NONE', 'No link'], ['/', 'Home'], ['/schemes', 'Schemes'], ['/savings', 'My savings'], ['/shop', 'Shop'], ['/offers', 'Offers'], ['/gold-rates', 'Gold rates'], ['/orders', 'My orders'], ['/profile/contact', 'Contact us'], ['CUSTOM', 'Custom path…'],
];

export default function AdminNotificationsPage() {
  const { values, page, set } = useListParams<{ tab: string; type: string }>({ tab: 'campaigns', type: 'ALL' });
  const can = useCan();
  const history = useAdminList<AppNotification>('notifications', '/notifications/admin', { page, search: values.search, type: values.type === 'ALL' ? undefined : values.type }, values.tab === 'inbox');
  const campaigns = useAdminList<Campaign>('campaigns', '/admin/notification-campaigns', { page }, values.tab === 'campaigns');
  const cancel = useAdminMutation<string>((id) => ({ method: 'POST', url: `/admin/notification-campaigns/${id}/cancel` }), { invalidate: ['campaigns'], success: 'Campaign cancelled' });

  const cols: Column<Campaign>[] = [
    { key: 'w', header: 'Send time', cell: (c) => <span className="whitespace-nowrap">{formatDateTime(c.sentAt ?? c.scheduledAt)}</span> },
    { key: 't', header: 'Notification', cell: (c) => <span className="block max-w-md"><span className="font-semibold text-ink">{c.title}</span><span className="block truncate text-xs text-muted">{c.body}</span></span> },
    { key: 'a', header: 'Audience', cell: (c) => TARGETS.find((t) => t.value === c.target.kind)?.label ?? c.target.kind },
    { key: 'r', header: 'Recipients', align: 'right', cell: (c) => c.recipients },
    { key: 'b', header: 'By', cell: (c) => c.createdByName ?? '—' },
    { key: 's', header: 'Status', cell: (c) => <span title={c.error ?? undefined}><StatusBadge status={c.status} map={CAMPAIGN_STATUS} /></span> },
    { key: 'x', header: <span className="sr-only">Actions</span>, cell: (c) => c.status === 'SCHEDULED' && can('notifications.send') && <Button size="sm" variant="ghost" onClick={() => cancel.mutate(c.id)}>Cancel</Button> },
  ];

  return (
    <>
      <PageHeader eyebrow="Marketing" title="Notifications" description="Send or schedule messages to the right customers. Customers who opted out of a topic are skipped automatically." />
      <Can perm="notifications.send"><Composer /></Can>
      <Tabs value={values.tab} onValueChange={(t) => set({ tab: t })} className="mt-10">
        <TabsList className="mb-5">
          <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
          <TabsTrigger value="inbox">Delivered notifications</TabsTrigger>
        </TabsList>
        <TabsContent value="campaigns">
          <DataTable columns={cols} rows={campaigns.data?.items} loading={campaigns.isPending} error={campaigns.error} dim={campaigns.isPlaceholderData} empty="No campaigns yet" caption="Notification campaigns" />
          {campaigns.data && <Pagination page={page} totalPages={campaigns.data.meta.totalPages} total={campaigns.data.meta.total} onChange={(p) => set({ page: p })} />}
        </TabsContent>
        <TabsContent value="inbox">
          <SectionHeading title="Delivered notifications" action={<SearchBar className="w-64" placeholder="Search title" value={values.search} onChange={(v) => set({ search: v })} />} />
          <NotificationsTable rows={history.data?.items} loading={history.isPending} error={history.error} dim={history.isPlaceholderData} />
          {history.data && <Pagination page={page} totalPages={history.data.meta.totalPages} total={history.data.meta.total} onChange={(p) => set({ page: p })} />}
        </TabsContent>
      </Tabs>
    </>
  );
}

function Composer() {
  const schemes = useSchemeOptions().filter(([id]) => id !== 'ALL');
  const { branches } = useBranding();
  const [v, setV] = useState({
    type: 'ANNOUNCEMENT', kind: 'ALL' as TargetKind, branchId: '', schemeId: '', days: '3', title: '', body: '', imageUrl: '', link: 'NONE', customLink: '', when: 'now', at: '',
  });
  const [picked, setPicked] = useState<{ id: string; name: string }[]>([]);
  const [confirm, setConfirm] = useState(false);
  const deepLink = v.link === 'CUSTOM' ? v.customLink.trim() : v.link === 'NONE' ? undefined : v.link;
  const target = {
    kind: v.kind,
    ...(v.kind === 'SELECTED' && { customerIds: picked.map((p) => p.id) }),
    ...(v.kind === 'BRANCH' && { branchId: v.branchId || undefined }),
    ...(v.kind === 'SCHEME' && { schemeId: v.schemeId || undefined }),
    ...(v.kind === 'UPCOMING' && { days: Number(v.days) || 3 }),
  };
  const targetReady = (v.kind !== 'SELECTED' || picked.length > 0) && (v.kind !== 'BRANCH' || !!v.branchId) && (v.kind !== 'SCHEME' || !!v.schemeId);
  const preview = useQuery({
    queryKey: ['admin', 'campaign-preview', v.type, target],
    queryFn: () => request<{ recipients: number }>(staffApi, { method: 'POST', url: '/admin/notification-campaigns/preview', data: { type: v.type, target } }),
    enabled: targetReady,
  });
  const send = useAdminMutation<void, { estimatedRecipients: number; scheduledAt: string }>(
    () => ({
      method: 'POST',
      url: '/admin/notification-campaigns',
      data: { type: v.type, title: v.title.trim(), body: v.body.trim(), imageUrl: v.imageUrl || undefined, deepLink, target, scheduledAt: v.when === 'later' && v.at ? new Date(v.at).toISOString() : undefined },
    }),
    { invalidate: ['campaigns', 'notifications'], success: (r) => (v.when === 'later' ? `Scheduled for ${formatDateTime(r.scheduledAt)}` : `Sending to ${r.estimatedRecipients} customers`) },
  );
  const valid = targetReady && v.title.trim().length >= 3 && v.body.trim().length >= 5 && (v.when === 'now' || (!!v.at && new Date(v.at) > new Date())) && (!deepLink || deepLink.startsWith('/'));

  return (
    <Card className="p-6">
      <h2 className="font-display text-xl font-semibold text-ink">New notification</h2>
      <div className="mt-5 grid gap-4 md:grid-cols-3">
        <FormField label="Type">
          <SimpleSelect label="Type" value={v.type} onChange={(t) => setV((s) => ({ ...s, type: t }))} options={[['ANNOUNCEMENT', 'Announcement'], ['OFFER', 'Offer'], ['SCHEME_UPDATE', 'Scheme update'], ['PAYMENT_REMINDER', 'Payment reminder']]} className="w-full" />
        </FormField>
        <FormField label="Send to" className="md:col-span-2">
          <SimpleSelect label="Audience" value={v.kind} onChange={(k) => setV((s) => ({ ...s, kind: k as TargetKind }))} options={TARGETS.map((t) => [t.value, t.label])} className="w-full" />
        </FormField>
        {v.kind === 'BRANCH' && <FormField label="Branch" className="md:col-span-3"><SimpleSelect label="Branch" value={v.branchId || 'NONE'} onChange={(b) => setV((s) => ({ ...s, branchId: b === 'NONE' ? '' : b }))} options={[['NONE', 'Choose a branch'], ...branches.map((b) => [b.id, b.name] as [string, string])]} className="w-full" /></FormField>}
        {v.kind === 'SCHEME' && <FormField label="Scheme" className="md:col-span-3"><SimpleSelect label="Scheme" value={v.schemeId || 'NONE'} onChange={(x) => setV((s) => ({ ...s, schemeId: x === 'NONE' ? '' : x }))} options={[['NONE', 'Choose a scheme'], ...schemes]} className="w-full" /></FormField>}
        {v.kind === 'UPCOMING' && <FormField label="Due within (days)" className="md:col-span-1"><Input inputMode="numeric" value={v.days} onChange={(e) => setV((s) => ({ ...s, days: e.target.value.replace(/\D/g, '').slice(0, 2) }))} /></FormField>}
        {v.kind === 'SELECTED' && <CustomerPicker picked={picked} onChange={setPicked} />}
        <FormField label="Title" required className="md:col-span-3"><Input value={v.title} maxLength={160} onChange={(e) => setV((s) => ({ ...s, title: e.target.value }))} placeholder="Your monthly GOLD savings installment is due tomorrow" /></FormField>
        <FormField label="Message" required className="md:col-span-3"><Textarea value={v.body} maxLength={1000} rows={3} onChange={(e) => setV((s) => ({ ...s, body: e.target.value }))} /></FormField>
        <FormField label="Image" optional><SingleImageField value={v.imageUrl} onChange={(url) => setV((s) => ({ ...s, imageUrl: url }))} folder="banners" /></FormField>
        <FormField label="Opens in the app" optional>
          <SimpleSelect label="Deep link" value={v.link} onChange={(l) => setV((s) => ({ ...s, link: l }))} options={LINKS} className="w-full" />
        </FormField>
        {v.link === 'CUSTOM' ? (
          <FormField label="Custom path" error={v.customLink && !v.customLink.startsWith('/') ? 'Start with /' : undefined}><Input value={v.customLink} onChange={(e) => setV((s) => ({ ...s, customLink: e.target.value }))} placeholder="/shop/products/…" /></FormField>
        ) : <div />}
        <div className="md:col-span-3">
          <FilterChips label="When" options={[{ value: 'now', label: 'Send now' }, { value: 'later', label: 'Schedule' }]} value={v.when} onChange={(w) => setV((s) => ({ ...s, when: w }))} />
          {v.when === 'later' && <Input type="datetime-local" className="mt-3 max-w-xs" value={v.at} onChange={(e) => setV((s) => ({ ...s, at: e.target.value }))} aria-label="Schedule date and time" />}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <Button disabled={!valid || preview.data?.recipients === 0} onClick={() => setConfirm(true)}>
          {v.when === 'later' ? <CalendarClock /> : <Send />} {v.when === 'later' ? 'Schedule' : 'Send now'}
        </Button>
        <p className="flex items-center gap-2 text-sm text-muted" aria-live="polite">
          <Users className="size-4" />
          {!targetReady ? 'Choose the audience' : preview.isFetching ? 'Counting recipients…' : `${preview.data?.recipients ?? 0} customers will receive this`}
        </p>
      </div>
      <ConfirmationDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={v.when === 'later' ? 'Schedule this notification?' : 'Send this notification?'}
        description={`It will reach about ${preview.data?.recipients ?? 0} customers and cannot be recalled once sent.`}
        confirmLabel={v.when === 'later' ? 'Schedule' : 'Send'}
        loading={send.isPending}
        onConfirm={async () => {
          await send.mutateAsync();
          setConfirm(false);
          setV((s) => ({ ...s, title: '', body: '', imageUrl: '' }));
          setPicked([]);
        }}
      />
    </Card>
  );
}

function CustomerPicker({ picked, onChange }: { picked: { id: string; name: string }[]; onChange: (p: { id: string; name: string }[]) => void }) {
  const [text, setText] = useState('');
  const q = useDebounce(text.trim(), 250);
  const res = useQuery({ queryKey: ['admin', 'customer-picker', q], queryFn: () => request<Paginated<AdminCustomer>>(staffApi, { url: '/customers', params: { search: q, limit: 8 } }), enabled: q.length >= 2 });
  return (
    <div className="md:col-span-3">
      <FormField label="Customers">
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search name, mobile or customer ID" />
      </FormField>
      {res.data && q.length >= 2 && (
        <ul className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-line bg-surface">
          {res.data.items.filter((c) => !picked.some((p) => p.id === c.id)).map((c) => (
            <li key={c.id}>
              <button type="button" className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-surface-2" onClick={() => { onChange([...picked, { id: c.id, name: c.fullName }]); setText(''); }}>
                <span className="font-semibold text-ink">{c.fullName}</span>
                <span className="font-mono text-xs text-muted">{c.customerCode}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {picked.map((p) => (
          <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-ink">
            {p.name}
            <button type="button" onClick={() => onChange(picked.filter((x) => x.id !== p.id))} aria-label={`Remove ${p.name}`}><X className="size-3" /></button>
          </span>
        ))}
      </div>
    </div>
  );
}

