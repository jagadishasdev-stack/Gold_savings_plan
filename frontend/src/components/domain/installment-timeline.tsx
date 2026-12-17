import { FileText } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { StatusBadge } from '@/components/common/status-badge';
import { Timeline, type TimelineItem } from '@/components/common/timeline';
import { INSTALLMENT_STATUS, PAYMENT_METHOD_LABEL } from '@/constants/status';
import type { InstallmentView } from '@/types/api';
import { formatDate, formatDateTime, ordinal } from '@/utils/format';

/** Every installment with amount, due date, paid date, status, transaction and receipt. */
export function InstallmentTimeline({ installments, receiptBase = '/receipts', action }: { installments: InstallmentView[]; receiptBase?: string; action?: (i: InstallmentView) => React.ReactNode }) {
  const nextId = installments.find((i) => i.status === 'PENDING' || i.status === 'PROCESSING')?.id;
  const items: TimelineItem[] = installments.map((i) => ({
    id: i.id,
    state: i.status === 'PAID' ? 'done' : i.status === 'CANCELLED' ? 'muted' : i.isOverdue ? 'overdue' : i.id === nextId ? 'current' : 'upcoming',
    title: (
      <span className="inline-flex items-center gap-2">
        Installment {ordinal(i.sequence)}
        <StatusBadge status={i.displayStatus} map={INSTALLMENT_STATUS} className="hidden sm:inline-flex" />
      </span>
    ),
    meta: i.paidAt ? `Paid ${formatDateTime(i.paidAt)}${i.payment?.method ? ` · ${PAYMENT_METHOD_LABEL[i.payment.method]}` : ''}` : `Due ${formatDate(i.dueDate)}`,
    aside: (
      <div className="flex flex-col items-end gap-1">
        <Amount value={i.amount} className="text-[15px] text-ink" />
        <StatusBadge status={i.displayStatus} map={INSTALLMENT_STATUS} className="sm:hidden" />
      </div>
    ),
    children:
      i.payment?.receiptNumber || (action && i.id === nextId) ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
          {i.payment?.receiptNumber && (
            <>
              <span className="text-muted">
                Txn <span className="font-mono text-xs text-ink-2">{i.payment.receiptNumber}</span>
              </span>
              <Link to={`${receiptBase}/${i.payment.id}`} className="inline-flex items-center gap-1 font-semibold text-brand-ink hover:underline">
                <FileText className="size-3.5" /> Receipt
              </Link>
            </>
          )}
          {action && i.id === nextId && action(i)}
        </div>
      ) : undefined,
  }));
  return <Timeline items={items} />;
}
