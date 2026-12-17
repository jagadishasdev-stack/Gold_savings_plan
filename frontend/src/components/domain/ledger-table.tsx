import { Link } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { TRANSACTION_CATEGORY_LABEL } from '@/constants/status';
import type { LedgerEntry } from '@/types/api';
import { cn } from '@/utils/cn';
import { formatDate, formatTime } from '@/utils/format';

/**
 * Savings ledger. A classic table on larger screens; each row becomes a card on
 * mobile so nothing needs horizontal scrolling.
 */
export function LedgerTable({ entries, showCustomer, receiptBase = '/receipts' }: { entries: LedgerEntry[]; showCustomer?: boolean; receiptBase?: string }) {
  return (
    <>
      <div className="hidden overflow-hidden rounded-xl border border-line bg-surface shadow-soft md:block">
        <table className="w-full text-sm">
          <caption className="sr-only">Savings ledger</caption>
          <thead>
            <tr className="border-b border-line bg-surface-2/60 text-left">
              {['Date', 'Description', ...(showCustomer ? ['Customer'] : []), 'Debit', 'Credit', 'Plan balance', 'Status', 'Reference'].map((h, i) => (
                <th key={h} scope="col" className={cn('px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted', i >= (showCustomer ? 3 : 2) && i <= (showCustomer ? 5 : 4) && 'text-right')}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {entries.map((e) => (
              <tr key={e.id} className="transition-colors hover:bg-surface-2/40">
                <td className="whitespace-nowrap px-4 py-3.5 align-top">
                  <p className="font-medium text-ink">{formatDate(e.createdAt)}</p>
                  <p className="text-xs text-muted">{formatTime(e.createdAt)}</p>
                </td>
                <td className="px-4 py-3.5 align-top">
                  <p className="font-medium text-ink">{e.description}</p>
                  <p className="text-xs text-muted">
                    {TRANSACTION_CATEGORY_LABEL[e.type]} · {e.enrollment.enrollmentNumber}
                  </p>
                </td>
                {showCustomer && <td className="px-4 py-3.5 align-top text-ink-2">{e.customer?.fullName}</td>}
                <td className="px-4 py-3.5 text-right align-top">{e.direction === 'DEBIT' ? <Amount value={e.amount} className="text-ink" /> : <span className="text-muted">—</span>}</td>
                <td className="px-4 py-3.5 text-right align-top">{e.direction === 'CREDIT' ? <Amount value={e.amount} className="text-success" /> : <span className="text-muted">—</span>}</td>
                <td className="px-4 py-3.5 text-right align-top">
                  <Amount value={e.balanceAfter} className="text-ink" />
                  {Number(e.goldWeight ?? 0) > 0 && <GoldLine e={e} />}
                </td>
                <td className="px-4 py-3.5 align-top">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success">
                    <span className="size-1.5 rounded-full bg-success" aria-hidden /> Posted
                  </span>
                </td>
                <td className="px-4 py-3.5 align-top font-mono text-xs text-ink-2">
                  {e.payment?.receiptNumber ? (
                    <Link to={`${receiptBase}/${e.payment.id}`} className="text-brand-ink underline-offset-2 hover:underline">
                      {e.payment.receiptNumber}
                    </Link>
                  ) : (
                    e.reference ?? e.entryNumber
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-3 md:hidden">
        {entries.map((e) => (
          <li key={e.id} className="rounded-xl border border-line bg-surface p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-ink">{e.description}</p>
                <p className="mt-0.5 text-[13px] text-muted">
                  {formatDate(e.createdAt)} · {TRANSACTION_CATEGORY_LABEL[e.type]}
                </p>
              </div>
              <Amount value={e.amount} sign={e.direction === 'DEBIT' ? '−' : '+'} className={cn('text-[15px]', e.direction === 'CREDIT' ? 'text-success' : 'text-ink')} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-[13px]">
              <div>
                <dt className="text-muted">Plan balance</dt>
                <dd className="font-semibold text-ink">
                  <Amount value={e.balanceAfter} />
                  {Number(e.goldWeight ?? 0) > 0 && <GoldLine e={e} />}
                </dd>
              </div>
              <div className="text-right">
                <dt className="text-muted">Reference</dt>
                <dd className="font-mono text-xs text-ink-2">
                  {e.payment?.receiptNumber ? (
                    <Link to={`${receiptBase}/${e.payment.id}`} className="text-brand-ink underline">
                      {e.payment.receiptNumber}
                    </Link>
                  ) : (
                    e.reference ?? e.entryNumber
                  )}
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Gold moved by an entry and the gold held after it (gold-accumulation plans). */
function GoldLine({ e }: { e: LedgerEntry }) {
  return (
    <span className="block text-xs font-normal text-brand-ink tabular">
      {e.direction === 'DEBIT' ? '−' : '+'}{Number(e.goldWeight).toFixed(3)} g · {Number(e.goldBalanceAfter ?? 0).toFixed(3)} g held
    </span>
  );
}
