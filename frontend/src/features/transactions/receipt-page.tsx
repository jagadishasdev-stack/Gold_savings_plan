import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { AxiosInstance } from 'axios';
import { errorMessage } from '@/api/errors';
import { AmountDisplay } from '@/components/common/amount';
import { PageHeader } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { PAYMENT_METHOD_LABEL } from '@/constants/status';
import { downloadReceipt, useReceipt } from '@/features/payments/api';
import { useBranding } from '@/hooks/use-branding';
import { formatDate, formatDateTime, formatMoney, maskMobile } from '@/utils/format';

/** Premium digital receipt; prints cleanly and downloads as a server-rendered PDF. */
export default function ReceiptPage({ client, back = true }: { client?: AxiosInstance; back?: string | true }) {
  const { paymentId } = useParams();
  const q = useReceipt(paymentId, client);
  const { logoUrl } = useBranding();
  const [downloading, setDownloading] = useState(false);

  if (q.isPending) return <CardSkeleton className="mx-auto max-w-2xl" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const r = q.data;

  const onDownload = async () => {
    setDownloading(true);
    try {
      await downloadReceipt(r.paymentId, r.receiptNumber, client);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDownloading(false);
    }
  };

  const rows: [string, React.ReactNode][] = [
    ['Customer name', r.customer.name],
    ['Customer mobile', maskMobile(r.customer.mobile)],
    ['Customer ID', r.customer.customerCode],
    ['Scheme', r.schemeName],
    ['Enrollment', r.enrollmentNumber],
    ['Installment number', `${r.installment.sequence} of ${r.installmentCount}`],
    ['Installment due', formatDate(r.installment.dueDate)],
    ['Payment date', formatDateTime(r.paidAt)],
    ['Payment method', `${r.method ? PAYMENT_METHOD_LABEL[r.method] : '—'}${r.channel === 'COUNTER' ? ' (at showroom)' : ''}`],
    ['Transaction ID', <span className="break-all font-mono text-xs">{r.transactionId}</span>],
    ...(r.gold ? [['Gold credited', `${Number(r.gold.weight).toFixed(6)} g ${r.gold.purity?.replace('K', '')}K at ${formatMoney(r.gold.rate)}/g (rate of ${formatDateTime(r.gold.rateAt)})`] as [string, React.ReactNode]] : []),
    ['Branch', r.branch?.name ?? '—'],
  ];

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        back={back}
        title="Receipt"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer /> Print
            </Button>
            <Button size="sm" onClick={() => void onDownload()} loading={downloading}>
              <Download /> Download Receipt
            </Button>
          </>
        }
      />
      <article className="print-surface relative overflow-hidden rounded-2xl border border-line bg-surface shadow-lift">
        <div className="h-1.5 bg-gradient-to-r from-brand/60 via-brand to-brand/60" />
        <div className="p-6 sm:p-10">
          <header className="flex items-start justify-between gap-6">
            <div className="flex items-center gap-3">
              {(r.store.logoUrl ?? logoUrl) && <img src={r.store.logoUrl ?? logoUrl} alt="" className="size-12" />}
              <div>
                <p className="font-display text-2xl font-semibold text-ink">{r.store.name}</p>
                {r.branch && <p className="text-[13px] text-muted">{r.branch.name}</p>}
              </div>
            </div>
            <div className="text-right">
              <p className="eyebrow">Receipt</p>
              <p className="mt-1 font-mono text-sm font-semibold text-ink">{r.receiptNumber}</p>
            </div>
          </header>

          <div className="mt-10 flex flex-col items-center border-y border-dashed border-line-strong py-8 text-center">
            <p className="eyebrow">Amount received</p>
            <AmountDisplay value={r.amount} size="xl" className="mt-3 text-ink" />
            <span className={`mt-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] ${r.status === 'SUCCESS' ? 'bg-success-soft text-success' : 'bg-info-soft text-info'}`}>
              {r.status === 'SUCCESS' ? 'Paid' : r.status}
            </span>
          </div>

          <dl className="mt-6 divide-y divide-line">
            {rows.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[1fr_1.4fr] gap-4 py-3 text-sm">
                <dt className="text-muted">{label}</dt>
                <dd className="text-right font-medium text-ink">{value}</dd>
              </div>
            ))}
          </dl>

          <footer className="mt-8 border-t border-line pt-6 text-xs leading-relaxed text-muted">
            <p>This is a computer-generated receipt and does not require a signature.</p>
            {r.store.address && <p className="mt-1">{r.store.address}</p>}
            <p className="mt-1">{[r.store.supportPhone, r.store.supportEmail, r.store.websiteUrl].filter(Boolean).join(' · ')}</p>
            {r.store.gstin && <p className="mt-1">GSTIN {r.store.gstin}</p>}
          </footer>
        </div>
      </article>
    </div>
  );
}
