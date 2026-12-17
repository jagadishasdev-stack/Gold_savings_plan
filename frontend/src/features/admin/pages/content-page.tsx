import { useState } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, FileText, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Badge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { DOCUMENT_ROUTES } from '@/constants/status';
import { useCan } from '@/routes/guards';
import { formatDate } from '@/utils/format';
import type { Testimonial } from '@/types/api';
import { useAdminGet, useAdminMutation } from '../api';
import { DocumentDialog, type SettingsData } from './settings-page';

/**
 * Content management: About Us, Contact Us, Terms, Privacy, Refund and
 * Cancellation policies, Scheme terms and FAQ. Each publish creates a new
 * version (older versions are kept) and appears in the customer app at once.
 */
export default function ContentPage() {
  const q = useAdminGet<SettingsData>('settings', '/settings');
  const can = useCan();
  const [doc, setDoc] = useState<string | null>(null);
  if (q.isPending) return <CardSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const editable = can('settings.manage');
  return (
    <>
      <PageHeader eyebrow="App control" title="Content & policies" description="Pages shown in the customer app under Profile. Publishing keeps every previous version for your records." />
      <Card className="divide-y divide-line">
        {Object.entries(DOCUMENT_ROUTES).map(([kind, meta]) => {
          const versions = q.data.documents.filter((d) => d.kind === kind);
          const latest = versions[0];
          return (
            <div key={kind} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
              <FileText className="size-5 shrink-0 text-brand-ink" strokeWidth={1.6} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{latest?.title ?? meta.label}</p>
                <p className="text-xs text-muted">{latest ? `Version ${latest.version} · published ${formatDate(latest.publishedAt)} · ${versions.length} version${versions.length > 1 ? 's' : ''}` : 'Not published — hidden from the app'}</p>
              </div>
              {latest ? <Badge tone="success">Live</Badge> : <Badge tone="neutral">Draft</Badge>}
              {latest && (
                <Button asChild variant="ghost" size="sm">
                  <a href={`/profile/policies/${meta.slug}`} target="_blank" rel="noreferrer"><ExternalLink /> View</a>
                </Button>
              )}
              {editable && <Button variant="outline" size="sm" onClick={() => setDoc(kind)}>{latest ? 'Edit & publish' : 'Write & publish'}</Button>}
            </div>
          );
        })}
      </Card>
      <TestimonialsEditor initial={(q.data.settings.find((x) => x.key === 'testimonials')?.value as Testimonial[] | undefined) ?? []} editable={editable} />
      {doc && <DocumentDialog kind={doc} onClose={() => setDoc(null)} />}
    </>
  );
}

const EMPTY: Testimonial = { name: '', location: null, quote: '', rating: 5 };

/** Customer quotes for the app homepage "Testimonials" section. Order here is the order shown. */
function TestimonialsEditor({ initial, editable }: { initial: Testimonial[]; editable: boolean }) {
  const [items, setItems] = useState<Testimonial[]>(initial);
  const save = useAdminMutation<Testimonial[]>((v) => ({ method: 'PUT', url: '/settings/testimonials', data: { items: v } }), { invalidate: ['settings'], success: 'Testimonials saved' });
  const set = (i: number, patch: Partial<Testimonial>) => setItems(items.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setItems(next);
  };
  const valid = items.every((t) => t.name.trim().length >= 2 && t.quote.trim().length >= 10);
  return (
    <Card className="mt-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">Testimonials</h2>
          <p className="text-sm text-muted">Shown in the homepage "Testimonials" section (enable it under App control → Homepage). Only publish quotes customers have agreed to share.</p>
        </div>
        {editable && <Button variant="outline" size="sm" disabled={items.length >= 30} onClick={() => setItems([...items, { ...EMPTY }])}><Plus /> Add</Button>}
      </div>
      {!items.length ? <p className="mt-4 text-sm text-muted">No testimonials yet — the section stays hidden until you add one.</p> : (
        <ol className="mt-4 space-y-4">
          {items.map((t, i) => (
            <li key={i} className="grid gap-3 rounded-lg border border-line p-4 sm:grid-cols-[1fr_1fr_120px_auto]">
              <Input aria-label="Customer name" placeholder="Customer name" value={t.name} disabled={!editable} onChange={(e) => set(i, { name: e.target.value })} maxLength={80} />
              <Input aria-label="Location" placeholder="City (optional)" value={t.location ?? ''} disabled={!editable} onChange={(e) => set(i, { location: e.target.value || null })} maxLength={80} />
              <select aria-label="Rating" className="h-11 rounded-md border border-line bg-surface px-3 text-sm" value={t.rating ?? ''} disabled={!editable} onChange={(e) => set(i, { rating: e.target.value ? Number(e.target.value) : null })}>
                <option value="">No rating</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
              </select>
              {editable && (
                <div className="flex gap-1">
                  <Button size="icon-sm" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Remove" onClick={() => setItems(items.filter((_, j) => j !== i))}><Trash2 /></Button>
                </div>
              )}
              <Textarea aria-label="Quote" placeholder="What the customer said (10–500 characters)" className="sm:col-span-4" rows={2} maxLength={500} value={t.quote} disabled={!editable} onChange={(e) => set(i, { quote: e.target.value })} />
            </li>
          ))}
        </ol>
      )}
      {editable && <Button className="mt-4" disabled={!valid} loading={save.isPending} onClick={() => save.mutate(items)}>Save testimonials</Button>}
    </Card>
  );
}
