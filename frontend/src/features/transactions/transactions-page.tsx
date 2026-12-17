import { useMemo } from 'react';
import { ReceiptText } from 'lucide-react';
import { PageHeader } from '@/components/common/page';
import { FilterBar, FilterChips, Pagination, SearchBar } from '@/components/common/search-filter';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/states';
import { TransactionCard } from '@/components/domain/transaction-card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useListParams } from '@/hooks/use-list-params';
import type { Transaction } from '@/types/api';
import { useTransactions } from './api';

const TYPES = [
  { value: 'ALL', label: 'All' },
  { value: 'INSTALLMENT', label: 'Installments' },
  { value: 'REFUND', label: 'Refunds' },
  { value: 'ADJUSTMENT', label: 'Adjustments' },
  { value: 'BENEFIT_CREDIT', label: 'Benefits' },
  { value: 'REDEMPTION', label: 'Redemptions' },
];

export default function TransactionsPage() {
  const { values, page, set } = useListParams<{ type: string; status: string }>({ type: 'ALL', status: 'ALL' });
  const q = useTransactions({
    page,
    type: values.type === 'ALL' ? undefined : values.type,
    status: values.status === 'ALL' ? undefined : values.status,
    search: values.search,
  });

  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of q.data?.items ?? []) {
      const key = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(new Date(t.occurredAt));
      map.set(key, [...(map.get(key) ?? []), t]);
    }
    return [...map.entries()];
  }, [q.data]);

  return (
    <>
      <PageHeader eyebrow="History" title="Transactions" description="Payments, refunds, adjustments, benefits and redemptions across all your plans." />
      <FilterBar>
        <SearchBar className="sm:w-72" placeholder="Search transaction or receipt ID" value={values.search} onChange={(v) => set({ search: v })} />
        <Select value={values.status} onValueChange={(v) => set({ status: v })}>
          <SelectTrigger size="sm" className="sm:w-44" aria-label="Status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {['ALL', 'SUCCESS', 'PENDING', 'FAILED', 'REFUNDED'].map((s) => (
              <SelectItem key={s} value={s}>
                {s === 'ALL' ? 'All statuses' : s.charAt(0) + s.slice(1).toLowerCase()}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterBar>
      <FilterChips label="Transaction type" className="mb-6" options={TYPES} value={values.type} onChange={(v) => set({ type: v })} />

      {q.isPending ? (
        <ListSkeleton rows={6} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.data.items.length === 0 ? (
        <EmptyState icon={ReceiptText} title="No transactions yet" description="Your transactions will appear here after your first payment." />
      ) : (
        <div className={q.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
          {groups.map(([month, txs]) => (
            <section key={month} className="mb-8">
              <h2 className="eyebrow mb-3">{month}</h2>
              <div className="space-y-2.5">
                {txs.map((t) => (
                  <TransactionCard key={t.id} tx={t} />
                ))}
              </div>
            </section>
          ))}
          <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />
        </div>
      )}
    </>
  );
}
