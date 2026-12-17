import { EyeOff, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { DataTable, type Column } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page';
import { FilterBar, Pagination, SearchBar } from '@/components/common/search-filter';
import { Badge, StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { PRODUCT_STATUS } from '@/constants/status';
import { useListParams } from '@/hooks/use-list-params';
import { Can } from '@/routes/guards';
import type { ProductStatus } from '@/types/api';
import { formatDate } from '@/utils/format';
import { useAdminGet, useAdminList } from '../api';
import { BranchFilter, SimpleSelect } from '../components/branch-select';
import { ExportButton } from '../components/export-button';

export interface AdminProductRow {
  id: string;
  name: string;
  sku: string;
  status: ProductStatus;
  visible: boolean;
  metal: string;
  purity: string | null;
  pricingMode: 'FIXED' | 'RATE_LINKED';
  finalPrice: string;
  imageUrl: string | null;
  stock: number;
  lowStock: boolean;
  isFeatured: boolean;
  category: { id: string; name: string } | null;
  collection: { id: string; name: string } | null;
  branch: { id: string; name: string } | null;
  updatedAt: string;
}

export interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  description: string | null;
  imageUrl: string | null;
  sortOrder: number;
  status: 'ACTIVE' | 'INACTIVE';
  productCount: number;
}

export function useCategoryOptions() {
  const q = useAdminGet<AdminCategory[]>('categories', '/admin/categories');
  const roots = (q.data ?? []).filter((c) => !c.parentId);
  return {
    all: q.data ?? [],
    roots,
    childrenOf: (id: string) => (q.data ?? []).filter((c) => c.parentId === id),
    options: roots.flatMap((r) => [[r.id, r.name] as [string, string], ...(q.data ?? []).filter((c) => c.parentId === r.id).map((c) => [c.id, `— ${c.name}`] as [string, string])]),
  };
}

export default function ProductsPage() {
  const navigate = useNavigate();
  const cats = useCategoryOptions();
  const { values, page, set } = useListParams<{ status: string; categoryId: string; stock: string; branchId: string }>({ status: 'ALL', categoryId: 'ALL', stock: 'ALL', branchId: '' });
  const params = {
    page,
    search: values.search,
    status: values.status === 'ALL' ? undefined : values.status,
    categoryId: values.categoryId === 'ALL' ? undefined : values.categoryId,
    stock: values.stock === 'ALL' ? undefined : values.stock,
    branchId: values.branchId && values.branchId !== 'ALL' ? values.branchId : undefined,
  };
  const q = useAdminList<AdminProductRow>('products', '/admin/products', params);

  const cols: Column<AdminProductRow>[] = [
    { key: 'i', header: '', className: 'w-16', cell: (p) => (p.imageUrl ? <img src={p.imageUrl} alt="" className="size-12 rounded-md object-cover" /> : <span className="block size-12 rounded-md bg-surface-2" />) },
    {
      key: 'n',
      header: 'Product',
      cell: (p) => (
        <span className="block">
          <span className="flex items-center gap-1.5 font-semibold text-ink">
            {p.name}
            {!p.visible && <EyeOff className="size-3.5 text-muted" aria-label="Hidden from customers" />}
            {p.isFeatured && <Badge tone="brand" dot={false}>Featured</Badge>}
          </span>
          <span className="font-mono text-[11px] text-muted">{p.sku}</span>
        </span>
      ),
    },
    { key: 'c', header: 'Category', cell: (p) => p.category?.name ?? '—' },
    { key: 'm', header: 'Metal', cell: (p) => [p.purity, p.metal.toLowerCase()].filter(Boolean).join(' ') },
    { key: 'p', header: 'Price', align: 'right', cell: (p) => <span className="block"><Amount value={p.finalPrice} className="text-ink" /><span className="block text-[11px] text-muted">{p.pricingMode === 'RATE_LINKED' ? 'Follows gold rate' : 'Fixed'}</span></span> },
    { key: 's', header: 'Stock', align: 'center', cell: (p) => <span className={p.stock === 0 ? 'font-semibold text-danger' : p.lowStock ? 'font-semibold text-warning' : undefined}>{p.stock}</span> },
    { key: 'b', header: 'Branch', cell: (p) => p.branch?.name ?? 'All' },
    { key: 'st', header: 'Status', cell: (p) => <StatusBadge status={p.status} map={PRODUCT_STATUS} /> },
    { key: 'u', header: 'Updated', cell: (p) => formatDate(p.updatedAt) },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Ecommerce"
        title="Products"
        description="Jewellery shown in the customer app once it is Active and visible. Rate-linked prices update automatically when you publish a new gold rate."
        actions={
          <>
            <ExportButton reportType="products" params={{ status: params.status }} />
            <Can perm="products.create">
              <Button onClick={() => navigate('/admin/products/new')}><Plus /> Add product</Button>
            </Can>
          </>
        }
      />
      <FilterBar>
        <SearchBar className="sm:w-72" placeholder="Name, SKU or tag" value={values.search} onChange={(v) => set({ search: v })} />
        <SimpleSelect label="Status" value={values.status} onChange={(v) => set({ status: v })} options={[['ALL', 'All statuses'], ...Object.entries(PRODUCT_STATUS).map(([k, m]) => [k, m.label] as [string, string])]} />
        <SimpleSelect label="Category" value={values.categoryId} onChange={(v) => set({ categoryId: v })} options={[['ALL', 'All categories'], ...cats.options]} className="sm:w-52" />
        <SimpleSelect label="Stock" value={values.stock} onChange={(v) => set({ stock: v })} options={[['ALL', 'Any stock'], ['LOW', 'Low stock'], ['OUT', 'Out of stock']]} />
        <BranchFilter value={values.branchId} onChange={(v) => set({ branchId: v })} />
      </FilterBar>
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} dim={q.isPlaceholderData} onRowClick={(p) => navigate(`/admin/products/${p.id}`)} empty="No products yet" emptyDescription="Add your first piece to open the online shop." caption="Products" />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
    </>
  );
}
