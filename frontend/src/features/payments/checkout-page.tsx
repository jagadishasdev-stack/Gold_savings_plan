import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { customerApi, request } from '@/api/client';
import { PageHeader } from '@/components/common/page';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/common/states';
import type { InstallmentView } from '@/types/api';
import { CheckoutPanel } from './checkout-panel';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';

type InstallmentDetail = InstallmentView & { enrollment: { id: string; enrollmentNumber: string; installmentCount: number; schemeName: string } };

export default function CheckoutPage() {
  const { installmentId } = useParams();
  const q = useQuery({ queryKey: ['installments', installmentId], queryFn: () => request<InstallmentDetail>(customerApi, { url: `/installments/${installmentId}` }) });

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader back eyebrow="Pay installment" title="Secure checkout" />
      {q.isPending ? (
        <CardSkeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.data.status === 'PAID' ? (
        <EmptyState
          icon={CheckCircle2}
          title="This installment is already paid"
          description="Thank you — there is nothing due for this installment."
          action={
            <Button asChild variant="outline">
              <Link to={`/savings/${q.data.enrollment.id}`}>View my savings</Link>
            </Button>
          }
        />
      ) : (
        <CheckoutPanel
          installmentId={q.data.id}
          amount={q.data.amount}
          schemeName={q.data.enrollment.schemeName}
          sequence={q.data.sequence}
          count={q.data.enrollment.installmentCount}
          dueDate={q.data.dueDate}
        />
      )}
    </div>
  );
}
