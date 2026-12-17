import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { publicApi } from '@/api/client';
import { FormField } from '@/components/common/form-field';
import { InfoRow, PageHeader, SectionHeading } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { DOCUMENT_ROUTES } from '@/constants/status';
import { useCan } from '@/routes/guards';
import type { Store } from '@/types/api';
import { formatDate } from '@/utils/format';
import { useAdminGet, useAdminMutation } from '../api';
import { SimpleSelect } from '../components/branch-select';
import { SingleImageField } from '../components/media';

export interface SettingsData {
  tenant: Store & { gstin: string | null };
  settings: { key: string; value: unknown }[];
  documents: { id: string; kind: string; title: string; version: number; publishedAt: string | null }[];
}

export default function SettingsPage() {
  const q = useAdminGet<SettingsData>('settings', '/settings');
  const can = useCan();
  const [doc, setDoc] = useState<string | null>(null);
  if (q.isPending) return <CardSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const latest = Object.keys(DOCUMENT_ROUTES).map((k) => q.data.documents.find((d) => d.kind === k) ?? { id: k, kind: k, title: DOCUMENT_ROUTES[k].label, version: 0, publishedAt: null });
  return (
    <>
      <PageHeader eyebrow="Administration" title="Settings" description="Branding and contact details drive the white-label customer app. Changes apply immediately." />
      <Branding tenant={q.data.tenant} readOnly={!can('settings.manage')} />
      <SectionHeading title="Policies" eyebrow="Customer-facing documents" className="mt-10" />
      <Card className="divide-y divide-line">
        {latest.map((d) => (
          <div key={d.kind} className="flex items-center justify-between gap-4 px-5 py-4">
            <div>
              <p className="font-semibold text-ink">{d.title}</p>
              <p className="text-xs text-muted">{d.version ? `Version ${d.version} · published ${formatDate(d.publishedAt)}` : 'Not published'}</p>
            </div>
            {can('settings.manage') && <Button variant="outline" size="sm" onClick={() => setDoc(d.kind)}>Publish new version</Button>}
          </div>
        ))}
      </Card>
      <SectionHeading title="App settings" className="mt-10" />
      <Card className="px-5">
        <dl className="divide-y divide-line">{q.data.settings.map((s) => <InfoRow key={s.key} label={<span className="font-mono text-xs">{s.key}</span>} value={<span className="font-mono text-xs">{JSON.stringify(s.value)}</span>} />)}</dl>
      </Card>
      {doc && <DocumentDialog kind={doc} onClose={() => setDoc(null)} />}
    </>
  );
}

export function Branding({ tenant, readOnly }: { tenant: SettingsData['tenant']; readOnly: boolean }) {
  const qc = useQueryClient();
  const pick = (t: SettingsData['tenant']) => ({
    name: t.name, legalName: t.legalName ?? '', tagline: t.tagline ?? '', logoUrl: t.logoUrl ?? '', logoLightUrl: t.logoLightUrl ?? '', primaryColor: t.primaryColor, secondaryColor: t.secondaryColor, themeId: t.themeId,
    supportPhone: t.supportPhone ?? '', whatsappNumber: t.whatsappNumber ?? '', supportEmail: t.supportEmail ?? '', websiteUrl: t.websiteUrl ?? '', address: t.address ?? '', gstin: t.gstin ?? '',
    instagram: t.socialLinks?.instagram ?? '', facebook: t.socialLinks?.facebook ?? '', youtube: t.socialLinks?.youtube ?? '',
  });
  const [v, setV] = useState(pick(tenant));
  useEffect(() => setV(pick(tenant)), [tenant]);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { instagram, facebook, youtube, ...rest } = v;
  const data = { ...Object.fromEntries(Object.entries(rest).map(([k, x]) => [k, x === '' ? undefined : x])), socialLinks: Object.fromEntries(Object.entries({ instagram, facebook, youtube }).filter(([, x]) => x)) };
  const save = useAdminMutation<void>(() => ({ method: 'PATCH', url: '/settings/branding', data }), { invalidate: ['settings'], success: 'Branding updated' });
  const F = ({ k, label, type = 'text', span }: { k: keyof typeof v; label: string; type?: string; span?: boolean }) => (
    <FormField label={label} className={span ? 'sm:col-span-2' : undefined}><Input type={type} value={v[k]} onChange={set(k)} disabled={readOnly} /></FormField>
  );
  return (
    <Card className="p-6">
      <h2 className="font-display text-xl font-semibold text-ink">Brand & contact</h2>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {F({ k: 'name', label: 'Store name' })}
        {F({ k: 'legalName', label: 'Legal name' })}
        {F({ k: 'tagline', label: 'Tagline' })}
        <FormField label="Logo"><SingleImageField value={v.logoUrl} onChange={(url) => setV((s) => ({ ...s, logoUrl: url }))} folder="content" label="Upload logo" /></FormField>
        <FormField label="Logo for dark backgrounds" optional hint="Light version shown on photos and the admin sidebar"><SingleImageField value={v.logoLightUrl} onChange={(url) => setV((s) => ({ ...s, logoLightUrl: url }))} folder="content" label="Upload light logo" /></FormField>
        <FormField label="Primary colour"><div className="flex gap-2"><input type="color" value={v.primaryColor} onChange={set('primaryColor')} disabled={readOnly} className="h-12 w-14 cursor-pointer rounded-md border border-line-strong bg-surface p-1" aria-label="Pick primary colour" /><Input value={v.primaryColor} onChange={set('primaryColor')} disabled={readOnly} className="font-mono" /></div></FormField>
        <FormField label="Theme"><SimpleSelect label="Theme" value={v.themeId} onChange={(t) => setV((s) => ({ ...s, themeId: t as 'ivory' }))} options={[['ivory', 'Ivory (light)'], ['rose', 'Rose (light)'], ['noir', 'Noir (dark)']]} className="w-full" /></FormField>
        {F({ k: 'supportPhone', label: 'Support phone' })}
        {F({ k: 'whatsappNumber', label: 'WhatsApp number' })}
        {F({ k: 'supportEmail', label: 'Support email', type: 'email' })}
        {F({ k: 'websiteUrl', label: 'Website', type: 'url' })}
        {F({ k: 'gstin', label: 'GSTIN' })}
        {F({ k: 'address', label: 'Registered address' })}
        {F({ k: 'instagram', label: 'Instagram URL' })}
        {F({ k: 'facebook', label: 'Facebook URL' })}
        {F({ k: 'youtube', label: 'YouTube URL' })}
      </div>
      {!readOnly && <Button className="mt-6" loading={save.isPending} onClick={async () => { await save.mutateAsync(); void qc.invalidateQueries({ queryKey: ['public-config'] }); }}>Save branding</Button>}
    </Card>
  );
}

export function DocumentDialog({ kind, onClose }: { kind: string; onClose: () => void }) {
  const [title, setTitle] = useState(DOCUMENT_ROUTES[kind]?.label ?? kind);
  const [content, setContent] = useState('');
  // Start from the published version so admins edit rather than retype.
  useEffect(() => {
    let alive = true;
    publicApi
      .get(`/public/documents/${kind}`)
      .then((r) => {
        if (!alive) return;
        setTitle(r.data.data.title);
        setContent(r.data.data.content);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [kind]);
  const m = useAdminMutation<void>(() => ({ method: 'POST', url: '/settings/documents', data: { kind, title, content } }), { invalidate: ['settings'], success: 'New version published' });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="xl">
        <DialogHeader><DialogTitle>Publish {DOCUMENT_ROUTES[kind]?.label}</DialogTitle><DialogDescription>Previous versions are kept. Supports ## headings, **bold**, - lists and &gt; notes.</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <FormField label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} /></FormField>
          <FormField label="Content" required><Textarea value={content} onChange={(e) => setContent(e.target.value)} rows={14} className="font-mono text-sm" /></FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={content.trim().length < 20} loading={m.isPending} onClick={async () => { await m.mutateAsync(); onClose(); }}>Publish</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
