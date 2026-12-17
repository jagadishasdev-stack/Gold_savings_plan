import { useState } from 'react';
import { BookOpenText, FileDown, FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { PageHeader } from '@/components/common/page';
import { DatePicker, FilterBar, Pagination, SearchBar } from '@/components/common/search-filter';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/states';
import { LedgerTable } from '@/components/domain/ledger-table';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useEnrollments } from '@/features/savings/api';
import { useListParams } from '@/hooks/use-list-params';
import { downloadStatement, useLedger } from './api';

export default function LedgerPage() {
  const { values, page, set } = useListParams<{ enrollmentId: string; type: string; from: string; to: string }>({ enrollmentId: 'ALL', type: 'ALL', from: '', to: '' });
  const plans = useEnrollments();
  const filters = {
    enrollmentId: values.enrollmentId === 'ALL' ? undefined : values.enrollmentId,
    type: values.type === 'ALL' ? undefined : values.type,
    from: values.from || undefined,
    to: values.to || undefined,
  };
  const q = useLedger({ ...filters, page, search: values.search });
  const [busy, setBusy] = useState<'pdf' | 'csv' | null>(null);

  const statement = async (format: 'pdf' | 'csv') => {
    setBusy(format);
    try {
      await downloadStatement(filters, format);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Digital ledger"
        title="Savings ledger"
        description="Every credit and debit to your savings, with a running balance. Entries are permanent and cannot be edited."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void statement('csv')} loading={busy === 'csv'}>
              <FileSpreadsheet /> CSV
            </Button>
            <Button size="sm" onClick={() => void statement('pdf')} loading={busy === 'pdf'}>
              <FileDown /> Download Statement
            </Button>
          </>
        }
      />
      <FilterBar>
        <SearchBar className="sm:w-64" placeholder="Search transaction ID" value={values.search} onChange={(v) => set({ search: v })} />
        <Select value={values.enrollmentId} onValueChange={(v) => set({ enrollmentId: v })}>
          <SelectTrigger size="sm" className="sm:w-56" aria-label="Scheme">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All schemes</SelectItem>
            {plans.data?.items.map((e) => (
              <SelectItem key={e.id} value={e.id}>
                {e.scheme.name} · {e.enrollmentNumber}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={values.type} onValueChange={(v) => set({ type: v })}>
          <SelectTrigger size="sm" className="sm:w-44" aria-label="Transaction type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All types</SelectItem>
            <SelectItem value="INSTALLMENT_PAYMENT">Installments</SelectItem>
            <SelectItem value="BENEFIT_CREDIT">Benefits</SelectItem>
            <SelectItem value="ADJUSTMENT">Adjustments</SelectItem>
            <SelectItem value="REFUND">Refunds</SelectItem>
            <SelectItem value="REDEMPTION">Redemptions</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2">
          <DatePicker size="sm" aria-label="From date" value={values.from} max={values.to || undefined} onChange={(e) => set({ from: e.target.value })} />
          <span className="text-muted">–</span>
          <DatePicker size="sm" aria-label="To date" value={values.to} min={values.from || undefined} onChange={(e) => set({ to: e.target.value })} />
        </div>
      </FilterBar>

      {q.isPending ? (
        <ListSkeleton rows={6} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.data.items.length === 0 ? (
        <EmptyState icon={BookOpenText} title="No ledger entries" description="Your transactions will appear here after your first payment." />
      ) : (
        <div className={q.isPlaceholderData ? 'opacity-60 transition-opacity' : undefined}>
          <LedgerTable entries={q.data.items} />
          <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />
        </div>
      )}
    </>
  );
}
