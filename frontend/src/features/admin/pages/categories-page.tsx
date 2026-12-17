import { useState } from 'react';
import { ChevronRight, FolderTree, Pencil, Plus } from 'lucide-react';
import { PageHeader } from '@/components/common/page';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { FormField } from '@/components/common/form-field';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { GENERIC_STATUS } from '@/constants/status';
import { useCan } from '@/routes/guards';
import { useAdminGet, useAdminMutation } from '../api';
import { SimpleSelect } from '../components/branch-select';
import { SingleImageField } from '../components/media';
import type { AdminCategory } from './products-page';

interface Collection {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  sortOrder: number;
  status: 'ACTIVE' | 'INACTIVE';
  productCount: number;
}

/** Categories are admin-defined (nothing hard-coded): two levels, e.g. Gold Jewellery → Bangles. */
export default function CategoriesPage() {
  const cats = useAdminGet<AdminCategory[]>('categories', '/admin/categories');
  const cols = useAdminGet<Collection[]>('collections', '/admin/collections');
  const can = useCan();
  const [editCat, setEditCat] = useState<Partial<AdminCategory> | null>(null);
  const [editCol, setEditCol] = useState<Partial<Collection> | null>(null);
  const [tab, setTab] = useState('categories');
  const roots = (cats.data ?? []).filter((c) => !c.parentId);

  return (
    <>
      <PageHeader
        eyebrow="Ecommerce"
        title="Categories & collections"
        description="Organise the shop. Categories drive the customer app filters; collections group pieces across categories (e.g. The Bridal Edit)."
        actions={can('products.create') && (tab === 'categories' ? <Button onClick={() => setEditCat({})}><Plus /> New category</Button> : <Button onClick={() => setEditCol({})}><Plus /> New collection</Button>)}
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-5">
          <TabsTrigger value="categories">Categories</TabsTrigger>
          <TabsTrigger value="collections">Collections</TabsTrigger>
        </TabsList>
        <TabsContent value="categories">
          {cats.isPending ? <ListSkeleton /> : cats.isError ? <ErrorState error={cats.error} onRetry={() => cats.refetch()} /> : roots.length === 0 ? (
            <EmptyState icon={FolderTree} title="No categories yet" description="Create categories such as Gold Jewellery, Necklaces, Bangles or Bridal." />
          ) : (
            <div className="space-y-3">
              {roots.map((r) => (
                <Card key={r.id} className="overflow-hidden">
                  <Row c={r} onEdit={can('products.update') ? () => setEditCat(r) : undefined} onAdd={can('products.create') ? () => setEditCat({ parentId: r.id }) : undefined} />
                  {(cats.data ?? []).filter((c) => c.parentId === r.id).map((c) => (
                    <div key={c.id} className="border-t border-line pl-8">
                      <Row c={c} child onEdit={can('products.update') ? () => setEditCat(c) : undefined} />
                    </div>
                  ))}
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="collections">
          {cols.isPending ? <ListSkeleton /> : cols.isError ? <ErrorState error={cols.error} onRetry={() => cols.refetch()} /> : !cols.data.length ? (
            <EmptyState icon={FolderTree} title="No collections yet" />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {cols.data.map((c) => (
                <Card key={c.id} className="overflow-hidden">
                  <div className="aspect-[16/9] bg-surface-2">{c.imageUrl && <img src={c.imageUrl} alt="" className="size-full object-cover" />}</div>
                  <div className="flex items-start justify-between gap-3 p-4">
                    <div>
                      <p className="font-display text-lg font-semibold text-ink">{c.name}</p>
                      <p className="text-xs text-muted">{c.productCount} products · /{c.slug}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={c.status} map={GENERIC_STATUS} />
                      {can('products.update') && <Button variant="ghost" size="icon-sm" aria-label={`Edit ${c.name}`} onClick={() => setEditCol(c)}><Pencil /></Button>}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
      {editCat && <CategoryDialog value={editCat} roots={roots} onClose={() => setEditCat(null)} />}
      {editCol && <CollectionDialog value={editCol} onClose={() => setEditCol(null)} />}
    </>
  );
}

function Row({ c, child, onEdit, onAdd }: { c: AdminCategory; child?: boolean; onEdit?: () => void; onAdd?: () => void }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      {child ? <ChevronRight className="size-4 text-muted" /> : <span className="flex size-9 items-center justify-center rounded-full bg-brand-soft font-display font-semibold text-brand-ink">{c.name.charAt(0)}</span>}
      <div className="min-w-0 flex-1">
        <p className={child ? 'text-sm font-semibold text-ink' : 'font-semibold text-ink'}>{c.name}</p>
        <p className="text-xs text-muted">{c.productCount} products · /{c.slug}</p>
      </div>
      <StatusBadge status={c.status} map={GENERIC_STATUS} />
      {onAdd && <Button variant="ghost" size="sm" onClick={onAdd}><Plus /> Sub-category</Button>}
      {onEdit && <Button variant="ghost" size="icon-sm" aria-label={`Edit ${c.name}`} onClick={onEdit}><Pencil /></Button>}
    </div>
  );
}

function CategoryDialog({ value, roots, onClose }: { value: Partial<AdminCategory>; roots: AdminCategory[]; onClose: () => void }) {
  const [v, setV] = useState({ name: value.name ?? '', parentId: value.parentId ?? '', description: value.description ?? '', imageUrl: value.imageUrl ?? '', sortOrder: String(value.sortOrder ?? 0), status: value.status ?? 'ACTIVE' });
  const data = { name: v.name.trim(), parentId: v.parentId || null, description: v.description || undefined, imageUrl: v.imageUrl || null, sortOrder: Number(v.sortOrder) || 0, status: v.status };
  const save = useAdminMutation<void>(() => (value.id ? { method: 'PATCH', url: `/admin/categories/${value.id}`, data } : { method: 'POST', url: '/admin/categories', data }), { invalidate: ['categories'], success: 'Category saved' });
  const remove = useAdminMutation<void>(() => ({ method: 'DELETE', url: `/admin/categories/${value.id}` }), { invalidate: ['categories'], success: 'Category deleted' });
  const can = useCan();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{value.id ? 'Edit category' : v.parentId ? 'New sub-category' : 'New category'}</DialogTitle></DialogHeader>
        <div className="grid gap-4">
          <FormField label="Name" required><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} autoFocus /></FormField>
          <FormField label="Parent"><SimpleSelect label="Parent" value={v.parentId || 'NONE'} onChange={(x) => setV({ ...v, parentId: x === 'NONE' ? '' : x })} options={[['NONE', 'None (top level)'], ...roots.filter((r) => r.id !== value.id).map((r) => [r.id, r.name] as [string, string])]} className="w-full" /></FormField>
          <FormField label="Description" optional><Textarea rows={2} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></FormField>
          <FormField label="Image" optional><SingleImageField value={v.imageUrl} onChange={(url) => setV({ ...v, imageUrl: url })} folder="products" /></FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Display order"><Input inputMode="numeric" value={v.sortOrder} onChange={(e) => setV({ ...v, sortOrder: e.target.value.replace(/\D/g, '') })} /></FormField>
            <FormField label="Status"><SimpleSelect label="Status" value={v.status} onChange={(x) => setV({ ...v, status: x as 'ACTIVE' })} options={[['ACTIVE', 'Active'], ['INACTIVE', 'Hidden']]} className="w-full" /></FormField>
          </div>
        </div>
        <DialogFooter>
          {value.id && can('products.delete') && <Button variant="danger-outline" className="sm:mr-auto" loading={remove.isPending} onClick={async () => { await remove.mutateAsync(); onClose(); }}>Delete</Button>}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={v.name.trim().length < 2} loading={save.isPending} onClick={async () => { await save.mutateAsync(); onClose(); }}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CollectionDialog({ value, onClose }: { value: Partial<Collection>; onClose: () => void }) {
  const [v, setV] = useState({ name: value.name ?? '', description: value.description ?? '', imageUrl: value.imageUrl ?? '', sortOrder: String(value.sortOrder ?? 0), status: value.status ?? 'ACTIVE' });
  const data = { name: v.name.trim(), description: v.description || undefined, imageUrl: v.imageUrl || null, sortOrder: Number(v.sortOrder) || 0, status: v.status };
  const save = useAdminMutation<void>(() => (value.id ? { method: 'PATCH', url: `/admin/collections/${value.id}`, data } : { method: 'POST', url: '/admin/collections', data }), { invalidate: ['collections'], success: 'Collection saved' });
  const remove = useAdminMutation<void>(() => ({ method: 'DELETE', url: `/admin/collections/${value.id}` }), { invalidate: ['collections'], success: 'Collection deleted' });
  const can = useCan();
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{value.id ? 'Edit collection' : 'New collection'}</DialogTitle></DialogHeader>
        <div className="grid gap-4">
          <FormField label="Name" required><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} autoFocus /></FormField>
          <FormField label="Description" optional><Textarea rows={2} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></FormField>
          <FormField label="Cover image" optional><SingleImageField value={v.imageUrl} onChange={(url) => setV({ ...v, imageUrl: url })} folder="products" /></FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Display order"><Input inputMode="numeric" value={v.sortOrder} onChange={(e) => setV({ ...v, sortOrder: e.target.value.replace(/\D/g, '') })} /></FormField>
            <FormField label="Status"><SimpleSelect label="Status" value={v.status} onChange={(x) => setV({ ...v, status: x as 'ACTIVE' })} options={[['ACTIVE', 'Active'], ['INACTIVE', 'Hidden']]} className="w-full" /></FormField>
          </div>
        </div>
        <DialogFooter>
          {value.id && can('products.delete') && <Button variant="danger-outline" className="sm:mr-auto" loading={remove.isPending} onClick={async () => { await remove.mutateAsync(); onClose(); }}>Delete</Button>}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={v.name.trim().length < 2} loading={save.isPending} onClick={async () => { await save.mutateAsync(); onClose(); }}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
