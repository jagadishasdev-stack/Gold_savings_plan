import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AxiosInstance } from 'axios';
import { customerApi, download, request } from '@/api/client';
import type { Payment, PaymentMethod, Receipt } from '@/types/api';
import { filenameFrom, saveBlob } from '@/utils/download';

export function useStartPayment() {
  return useMutation({
    meta: { silent: true },
    mutationFn: (v: { installmentId: string; idempotencyKey: string }) =>
      request<Payment>(customerApi, { method: 'POST', url: `/installments/${v.installmentId}/pay`, headers: { 'Idempotency-Key': v.idempotencyKey } }),
  });
}

const TERMINAL = ['SUCCESS', 'FAILED', 'CANCELLED', 'REFUNDED'];

/** Polls until the backend (not the browser) has confirmed the outcome. */
export function usePayment(id: string | undefined, poll = false) {
  return useQuery({
    queryKey: ['payments', id],
    queryFn: () => request<Payment>(customerApi, { url: `/payments/${id}` }),
    enabled: !!id,
    refetchInterval: (q) => (poll && q.state.data && !TERMINAL.includes(q.state.data.status) ? 2500 : false),
  });
}

export function useVerifyCheckout() {
  return useMutation({
    meta: { silent: true },
    mutationFn: (v: { paymentId: string; providerOrderId: string; providerPaymentId: string; signature: string }) =>
      request<Payment>(customerApi, { method: 'POST', url: `/payments/${v.paymentId}/verify`, data: v }),
  });
}

export function useSandboxComplete() {
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: (v: { paymentId: string; outcome: 'success' | 'failure'; method: PaymentMethod }) =>
      request<Payment>(customerApi, { method: 'POST', url: `/payments/${v.paymentId}/sandbox`, data: { outcome: v.outcome, method: v.method } }),
    onSuccess: (p) => {
      qc.setQueryData(['payments', p.id], p);
      qc.invalidateQueries({ queryKey: ['me'] });
      qc.invalidateQueries({ queryKey: ['enrollments'] });
      qc.invalidateQueries({ queryKey: ['transactions'] });
      qc.invalidateQueries({ queryKey: ['ledger'] });
    },
  });
}

export function useReceipt(id: string | undefined, client: AxiosInstance = customerApi) {
  return useQuery({ queryKey: ['receipts', id], queryFn: () => request<Receipt>(client, { url: `/payments/${id}/receipt` }), enabled: !!id });
}

export async function downloadReceipt(paymentId: string, receiptNumber: string, client: AxiosInstance = customerApi) {
  const { blob, disposition } = await download(client, `/payments/${paymentId}/receipt.pdf`);
  saveBlob(blob, filenameFrom(disposition, `receipt-${receiptNumber}.pdf`));
}
