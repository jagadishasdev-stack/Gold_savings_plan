import { useState } from 'react';
import { ArrowRight, WalletMinimal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Amount, AmountDisplay } from '@/components/common/amount';
import { GoldCard } from '@/components/common/cards';
import { PageHeader } from '@/components/common/page';
import { ProgressBar } from '@/components/common/progress';
import { FilterChips } from '@/components/common/search-filter';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { ENROLLMENT_STATUS } from '@/constants/status';
import { useDashboard } from '@/features/dashboard/api';
import type { Enrollment } from '@/types/api';
import { formatDate } from '@/utils/format';
import { useEnrollments } from './api';

type Filter = 'current' | 'closed';

export default function MySavingsPage() {
  const [filter, setFilter] = useState<Filter>('current');
  const q = useEnrollments();
  const dash = useDashboard();
  const items = q.data?.items.filter((e) => (filter === 'current' ? !['REDEEMED', 'CANCELLED'].includes(e.status) : ['REDEEMED', 'CANCELLED'].includes(e.status))) ?? [];

  return (
    <>
      <PageHeader eyebrow="My savings" title="Savings overview" description="Track every plan, installment and benefit in one place." />

      {dash.data && (
        <GoldCard className="mb-8" image="/images/bangles-minimal.webp">
          <div className="grid gap-6 p-6 sm:grid-cols-3 sm:p-8">
            <div className="sm:col-span-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-brand-on-night">Total saved</p>
              <AmountDisplay value={dash.data.totals.totalSaved} size="lg" className="mt-2 text-on-night" />
            </div>
            <div>
              <p className="text-xs text-on-night/60">Paid in installments</p>
              <Amount value={dash.data.totals.totalPaid} className="mt-2 block font-display text-2xl text-on-night" />
            </div>
            <div>
              <p className="text-xs text-on-night/60">Active plans</p>
              <p className="mt-2 font-display text-2xl font-semibold text-on-night">{dash.data.totals.activePlans}</p>
            </div>
          </div>
        </GoldCard>
      )}

      <FilterChips
        label="Plan status"
        className="mb-5"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'current', label: 'Current plans' },
          { value: 'closed', label: 'Closed' },
        ]}
      />

      {q.isPending ? (
        <ListSkeleton rows={3} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={WalletMinimal}
          title={filter === 'current' ? 'You have no active plans yet' : 'No closed plans'}
          description={filter === 'current' ? 'Join a scheme to start saving towards your next jewellery purchase.' : undefined}
          action={
            filter === 'current' && (
              <Button asChild variant="gold">
                <Link to="/schemes">Explore schemes</Link>
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((e) => (
            <PlanCard key={e.id} e={e} />
          ))}
        </div>
      )}
    </>
  );
}

function PlanCard({ e }: { e: Enrollment }) {
  const next = e.summary.nextInstallment;
  return (
    <Link to={`/savings/${e.id}`} className="group block rounded-xl border border-line bg-surface p-5 shadow-soft transition-[box-shadow,border-color] hover:border-line-strong hover:shadow-lift sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-4">
          {e.scheme.imageUrl && <img src={e.scheme.imageUrl} alt="" className="size-14 rounded-lg object-cover" loading="lazy" />}
          <div>
            <p className="font-display text-[22px] font-semibold leading-tight text-ink">{e.scheme.name}</p>
            <p className="font-mono text-xs text-muted">{e.enrollmentNumber}</p>
          </div>
        </div>
        <StatusBadge status={e.status} map={ENROLLMENT_STATUS} />
      </div>
      <div className="mt-5 flex items-end justify-between gap-4">
        <div>
          <p className="text-xs text-muted">Saved</p>
          <Amount value={e.ledgerBalance} className="font-display text-[30px] text-ink" />
        </div>
        <p className="text-right text-sm text-muted tabular">
          <span className="font-semibold text-ink">{e.paidInstallments}</span> / {e.installmentCount} installments
        </p>
      </div>
      <ProgressBar value={e.summary.progressPercent} className="mt-4" label={`${e.scheme.name} progress`} />
      <div className="mt-4 flex items-center justify-between border-t border-line pt-4 text-[13px]">
        <span className={next?.isOverdue ? 'font-semibold text-danger' : 'text-muted'}>
          {next ? `Next: ${formatDate(next.dueDate)}${next.isOverdue ? ' (overdue)' : ''}` : e.status === 'REDEEMED' ? 'Redeemed' : `Matures ${formatDate(e.maturityDate)}`}
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-brand-ink">
          Details <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
