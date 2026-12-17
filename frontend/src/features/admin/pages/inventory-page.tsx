import { useState } from 'react';
import { DataTable, type Column } from '@/components/common/data-table';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page';
import { FilterBar, FilterChips, Pagination, SearchBar } from '@/components/common/search-filter';
import { Badge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { useListParams } from '@/hooks/use-list-params';
import { useCan } from '@/routes/guards';
import { formatDateTime } from '@/utils/format';
import { useAdminList, useAdminMutation } from '../api';
import { BranchFilter, SimpleSelect } from '../components/branch-select';
import { ExportButton } from '../components/export-button';

interface StockRow {
  id: string;
  productId: string;
  variantId: string | null;
  quantity: number;
  lowStockThreshold: number;
  isLow: boolean;
  updatedAt: string;
  product: { id: string; name: string; sku: string; status: string; branch: { name: string } | null; images: { url: string }[] };
  variant: { id: string; name: string; sku: string } | null;
}

interface Movement {
  id: string;
  type: 'OPENING' | 'RESTOCK' | 'ADJUSTMENT' | 'SALE' | 'CANCELLATION' | 'RETURN';
  quantity: number;
  balanceAfter: number;
  reason: string | null;
  createdAt: string;
  createdByName: string | null;
  product: { name: string; sku: string };
  variant: { name: string } | null;
  order: { id: string; orderNumber: string } | null;
}

const MOVEMENT_LABEL: Record<Movement['type'], string> = { OPENING: 'Opening stock', RESTOCK: 'Restock', ADJUSTMENT: 'Adjustment', SALE: 'Sale', CANCELLATION: 'Order cancelled', RETURN: 'Returned' };

export default function InventoryPage() {
  const { values, page, set } = useListParams<{ stock: string; branchId: string; tab: string }>({ stock: 'ALL', branchId: '', tab: 'stock' });
  const can = useCan();
  const [adjust, setAdjust] = useState<StockRow | null>(null);
  const [threshold, setThreshold] = useState<StockRow | null>(null);
  const stock = useAdminList<StockRow>('inventory', '/admin/inventory', {
    page, search: values.search, stock: values.stock === 'ALL' ? undefined : values.stock, branchId: values.branchId && values.branchId !== 'ALL' ? values.branchId : undefined, limit: 25,
  }, values.tab === 'stock');
  const moves = useAdminList<Movement>('inventory-movements', '/admin/inventory/movements', { page, limit: 25 }, values.tab === 'history');

  const cols: Column<StockRow>[] = [
    { key: 'i', header: '', className: 'w-14', cell: (r) => (r.product.images[0] ? <img src={r.product.images[0].url} alt="" className="size-10 rounded-md object-cover" /> : <span className="block size-10 rounded-md bg-surface-2" />) },
    { key: 'p', header: 'Product', cell: (r) => <span className="block"><span className="font-semibold text-ink">{r.product.name}</span>{r.variant && <span className="text-muted"> · {r.variant.name}</span>}<span className="block font-mono text-[11px] text-muted">{r.variant?.sku ?? r.product.sku}</span></span> },
    { key: 'b', header: 'Branch', cell: (r) => r.product.branch?.name ?? 'All' },
    { key: 'q', header: 'In stock', align: 'center', cell: (r) => <span className={r.quantity === 0 ? 'font-bold text-danger' : r.isLow ? 'font-bold text-warning' : 'font-semibold text-ink'}>{r.quantity}</span> },
    { key: 't', header: 'Alert at', align: 'center', cell: (r) => (can('inventory.manage') ? <button type="button" className="underline decoration-dotted underline-offset-4" onClick={(e) => { e.stopPropagation(); setThreshold(r); }}>{r.lowStockThreshold}</button> : r.lowStockThreshold) },
    { key: 's', header: 'State', cell: (r) => (r.quantity === 0 ? <Badge tone="danger">Out of stock</Badge> : r.isLow ? <Badge tone="warning">Low</Badge> : <Badge tone="success">OK</Badge>) },
    { key: 'u', header: 'Last change', cell: (r) => formatDateTime(r.updatedAt) },
  ];
  const moveCols: Column<Movement>[] = [
    { key: 'd', header: 'When', cell: (m) => <span className="whitespace-nowrap">{formatDateTime(m.createdAt)}</span> },
    { key: 'p', header: 'Product', cell: (m) => <span>{m.product.name}{m.variant && <span className="text-muted"> · {m.variant.name}</span>}<span className="block font-mono text-[11px] text-muted">{m.product.sku}</span></span> },
    { key: 't', header: 'Type', cell: (m) => MOVEMENT_LABEL[m.type] },
    { key: 'q', header: 'Change', align: 'right', cell: (m) => <span className={m.quantity > 0 ? 'font-semibold text-success' : 'font-semibold text-danger'}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</span> },
    { key: 'b', header: 'Balance', align: 'right', cell: (m) => m.balanceAfter },
    { key: 'r', header: 'Reason', cell: (m) => <span className="text-ink-2">{m.order ? `Order ${m.order.orderNumber}` : m.reason}{m.createdByName && <span className="block text-[11px] text-muted">by {m.createdByName}</span>}</span> },
  ];

  return (
    <>
      <PageHeader eyebrow="Ecommerce" title="Inventory" description="Stock is reduced when an order is placed and returned when it is cancelled or returned. Manual changes need a reason." actions={<ExportButton reportType="inventory" />} />
      <Tabs value={values.tab} onValueChange={(t) => set({ tab: t })}>
        <TabsList className="mb-5">
          <TabsTrigger value="stock">Stock levels</TabsTrigger>
          <TabsTrigger value="history">Stock history</TabsTrigger>
        </TabsList>
        <TabsContent value="stock">
          <FilterBar>
            <SearchBar className="sm:w-72" placeholder="Product or SKU" value={values.search} onChange={(v) => set({ search: v })} />
            <FilterChips label="Stock" options={[{ value: 'ALL', label: 'All' }, { value: 'LOW', label: 'Low' }, { value: 'OUT', label: 'Out of stock' }]} value={values.stock} onChange={(v) => set({ stock: v })} />
            <BranchFilter value={values.branchId} onChange={(v) => set({ branchId: v })} />
          </FilterBar>
          <DataTable columns={cols} rows={stock.data?.items} loading={stock.isPending} error={stock.error} onRetry={() => stock.refetch()} dim={stock.isPlaceholderData} onRowClick={can('inventory.manage') ? setAdjust : undefined} empty="No stock records" caption="Stock levels" />
          {stock.data && <Pagination page={page} totalPages={stock.data.meta.totalPages} total={stock.data.meta.total} onChange={(p) => set({ page: p })} />}
        </TabsContent>
        <TabsContent value="history">
          <DataTable columns={moveCols} rows={moves.data?.items} loading={moves.isPending} error={moves.error} dim={moves.isPlaceholderData} empty="No stock movements yet" caption="Stock history" />
          {moves.data && <Pagination page={page} totalPages={moves.data.meta.totalPages} total={moves.data.meta.total} onChange={(p) => set({ page: p })} />}
        </TabsContent>
      </Tabs>
      {adjust && <StockDialog productId={adjust.productId} variantId={adjust.variantId ?? undefined} label={`${adjust.product.name}${adjust.variant ? ` · ${adjust.variant.name}` : ''}`} current={adjust.quantity} onClose={() => setAdjust(null)} />}
      {threshold && <ThresholdDialog row={threshold} onClose={() => setThreshold(null)} />}
    </>
  );
}

/** Restock or correct stock with a mandatory reason (written to the stock history and audit log). */
export function StockDialog({ productId, variantId, label, current, onClose }: { productId: string; variantId?: string; label: string; current: number; onClose: () => void }) {
  const [type, setType] = useState<'RESTOCK' | 'ADJUSTMENT'>('RESTOCK');
  const [qty, setQty] = useState('1');
  const [reason, setReason] = useState('');
  const n = Number(qty);
  const change = type === 'RESTOCK' ? Math.abs(n) : n;
  const save = useAdminMutation<void>(() => ({ method: 'POST', url: '/admin/inventory/adjust', data: { productId, variantId, type, quantity: change, reason: reason.trim() } }), {
    invalidate: ['inventory', 'inventory-movements', 'product', 'products'],
    success: 'Stock updated',
  });
  const valid = Number.isInteger(n) && change !== 0 && current + change >= 0 && reason.trim().length >= 3;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Update stock</DialogTitle>
          <DialogDescription>{label} · currently {current} in stock</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="Type"><SimpleSelect label="Type" value={type} onChange={(v) => setType(v as typeof type)} options={[['RESTOCK', 'Restock (add units)'], ['ADJUSTMENT', 'Adjustment (+ or −)']]} className="w-full" /></FormField>
          <FormField label="Quantity" hint={type === 'ADJUSTMENT' ? 'Use a negative number to remove units, e.g. -1' : undefined}>
            <Input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/[^\d-]/g, ''))} />
          </FormField>
          <FormField label="Reason" required><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={type === 'RESTOCK' ? 'Received from workshop' : 'Damaged piece sent for repair'} /></FormField>
          <p className="text-sm text-muted">New stock: <strong className="text-ink">{Number.isInteger(n) ? current + change : '—'}</strong></p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!valid} loading={save.isPending} onClick={async () => { await save.mutateAsync(); onClose(); }}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ThresholdDialog({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const [value, setValue] = useState(String(row.lowStockThreshold));
  const save = useAdminMutation<void>(() => ({ method: 'PATCH', url: `/admin/inventory/${row.id}`, data: { lowStockThreshold: Number(value) } }), { invalidate: ['inventory'], success: 'Alert level saved' });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Low-stock alert</DialogTitle>
          <DialogDescription>Warn when {row.product.name}{row.variant ? ` (${row.variant.name})` : ''} has this many units or fewer.</DialogDescription>
        </DialogHeader>
        <FormField label="Alert at"><Input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))} /></FormField>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={value === ''} loading={save.isPending} onClick={async () => { await save.mutateAsync(); onClose(); }}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
