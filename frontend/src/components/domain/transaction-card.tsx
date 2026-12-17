import { ArrowDownLeft, ArrowUpRight, Gift, RotateCcw, Scale, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { StatusBadge } from '@/components/common/status-badge';
import { PAYMENT_METHOD_LABEL, PAYMENT_STATUS, TRANSACTION_CATEGORY_LABEL } from '@/constants/status';
import type { Transaction } from '@/types/api';
import { cn } from '@/utils/cn';
import { formatDateTime } from '@/utils/format';

const ICONS = { INSTALLMENT: ArrowDownLeft, REFUND: RotateCcw, ADJUSTMENT: Scale, BENEFIT_CREDIT: Gift, REDEMPTION: ShoppingBag };

export function TransactionCard({ tx, receiptBase = '/receipts' }: { tx: Transaction; receiptBase?: string }) {
  const Icon = ICONS[tx.category] ?? ArrowUpRight;
  const debit = tx.direction === 'DEBIT';
  const failed = tx.status === 'FAILED' || tx.status === 'CANCELLED';
  const body = (
    <>
      <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-full border', failed ? 'border-line bg-surface-2 text-muted' : debit ? 'border-line bg-surface-2 text-ink-2' : 'border-brand/30 bg-brand-soft text-brand-ink')}>
        <Icon className="size-[18px]" strokeWidth={1.7} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold text-ink">
          {tx.category === 'INSTALLMENT' ? `Installment ${tx.installmentSequence}` : TRANSACTION_CATEGORY_LABEL[tx.category]}
          <span className="font-normal text-muted"> · {tx.schemeName}</span>
        </p>
        <p className="mt-0.5 truncate text-[13px] text-muted">
          {formatDateTime(tx.occurredAt)}
          {tx.method && ` · ${PAYMENT_METHOD_LABEL[tx.method]}`}
          {tx.reference && <span className="hidden sm:inline"> · {tx.reference}</span>}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <Amount value={tx.amount} sign={failed ? undefined : debit ? '−' : '+'} className={cn('text-[15px]', failed ? 'text-muted line-through decoration-1' : debit ? 'text-ink' : 'text-success')} />
        {tx.kind === 'PAYMENT' && tx.status !== 'SUCCESS' ? <StatusBadge status={tx.status} map={PAYMENT_STATUS} /> : <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{tx.reference?.slice(0, 14)}</span>}
      </div>
    </>
  );
  const cls = 'flex items-center gap-4 rounded-xl border border-line bg-surface p-4 transition-colors';
  return tx.hasReceipt ? (
    <Link to={`${receiptBase}/${tx.id}`} className={cn(cls, 'hover:border-line-strong hover:bg-surface-2/40')} aria-label={`View receipt ${tx.reference ?? ''}`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
