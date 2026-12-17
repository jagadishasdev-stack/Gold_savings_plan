import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { request, staffApi } from '@/api/client';
import { Amount } from '@/components/common/amount';
import { StatusBadge } from '@/components/common/status-badge';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { CUSTOMER_STATUS, ENROLLMENT_STATUS, GENERIC_STATUS, ORDER_STATUS, PAYMENT_STATUS, PRODUCT_STATUS } from '@/constants/status';
import { useDebounce } from '@/hooks/use-utils';
import { cn } from '@/utils/cn';
import { formatDate, maskMobile } from '@/utils/format';

type Item = Record<string, any> & { id: string; url: string };
interface SearchResult {
  query: string;
  groups: { type: string; label: string; items: Item[] }[];
}

const STATUS_MAP: Record<string, Record<string, { label: string; tone: any }>> = {
  customers: CUSTOMER_STATUS, enrollments: ENROLLMENT_STATUS, schemes: GENERIC_STATUS, payments: PAYMENT_STATUS, orders: ORDER_STATUS, products: PRODUCT_STATUS,
};

function describe(type: string, i: Item): { title: React.ReactNode; sub: React.ReactNode; right?: React.ReactNode } {
  switch (type) {
    case 'customers':
      return { title: i.fullName, sub: `${i.customerCode} · ${maskMobile(i.mobile)} · ${i.activeSchemes} active scheme${i.activeSchemes === 1 ? '' : 's'} · ${i.transactions} payments · ${i.orders} orders` };
    case 'enrollments':
      return { title: i.enrollmentNumber, sub: `${i.scheme.name} · ${i.customer.fullName}` };
    case 'schemes':
      return { title: i.name, sub: i.code };
    case 'payments':
      return { title: i.receiptNumber ?? i.id.slice(0, 8), sub: `${i.customer.fullName} · installment #${i.installment.sequence} · ${formatDate(i.paidAt ?? i.createdAt)}`, right: <Amount value={i.amount} /> };
    case 'orders':
      return { title: i.orderNumber, sub: `${i.customer.fullName} · ${formatDate(i.placedAt)}`, right: <Amount value={i.total} /> };
    case 'products':
      return { title: i.name, sub: i.sku, right: <Amount value={i.finalPrice} /> };
    default:
      return { title: i.id, sub: '' };
  }
}

/**
 * Console-wide search (Ctrl/⌘ K): customer name, mobile, customer ID, enrollment,
 * receipt / gateway transaction ID, order number and product SKU.
 */
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const q = useDebounce(text.trim(), 250);
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const res = useQuery({
    queryKey: ['admin', 'search', q],
    queryFn: () => request<SearchResult>(staffApi, { url: '/admin/search', params: { q } }),
    enabled: open && q.length >= 2,
    staleTime: 15_000,
  });
  const flat = useMemo(() => res.data?.groups.flatMap((g) => g.items.map((i) => ({ type: g.type, item: i }))) ?? [], [res.data]);
  useEffect(() => setActive(0), [res.data]);

  const go = (url: string) => {
    setOpen(false);
    setText('');
    navigate(url);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-10 w-full max-w-md items-center gap-2.5 rounded-full border border-line bg-surface px-4 text-sm text-muted transition-colors hover:border-line-strong"
        aria-label="Search (Ctrl K)"
      >
        <Search className="size-4" />
        <span className="flex-1 truncate text-left">Search customers, mobile, receipt, order, SKU…</span>
        <kbd className="hidden rounded border border-line px-1.5 text-[10px] font-semibold sm:inline">⌘K</kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="lg" className="!p-0" hideClose onOpenAutoFocus={(e) => { e.preventDefault(); input.current?.focus(); }}>
          <DialogTitle className="sr-only">Search</DialogTitle>
          <div className="flex items-center gap-3 border-b border-line px-5">
            {res.isFetching ? <Loader2 className="size-4 animate-spin text-muted" /> : <Search className="size-4 text-muted" />}
            <input
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, flat.length - 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
                if (e.key === 'Enter' && flat[active]) go(flat[active].item.url);
              }}
              placeholder="Name, mobile (9876543210), customer ID, receipt, order, SKU…"
              className="h-14 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
              aria-label="Search"
              role="combobox"
              aria-expanded={flat.length > 0}
              aria-controls="global-search-results"
            />
          </div>
          <div id="global-search-results" role="listbox" className="max-h-[60dvh] overflow-y-auto p-2">
            {q.length < 2 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">Type at least 2 characters.</p>
            ) : res.isSuccess && !flat.length ? (
              <p className="px-4 py-8 text-center text-sm text-muted">No results for “{q}”.</p>
            ) : (
              res.data?.groups.map((g) => (
                <div key={g.type} className="mb-2">
                  <p className="px-3 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-muted">{g.label}</p>
                  {g.items.map((i) => {
                    const idx = flat.findIndex((f) => f.item === i);
                    const d = describe(g.type, i);
                    return (
                      <button
                        key={i.id}
                        type="button"
                        role="option"
                        aria-selected={idx === active}
                        onMouseEnter={() => setActive(idx)}
                        onClick={() => go(i.url)}
                        className={cn('flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left', idx === active && 'bg-surface-2')}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink">{d.title}</span>
                          <span className="block truncate text-xs text-muted">{d.sub}</span>
                        </span>
                        {d.right}
                        {i.status && STATUS_MAP[g.type] && <StatusBadge status={i.status} map={STATUS_MAP[g.type]} />}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
