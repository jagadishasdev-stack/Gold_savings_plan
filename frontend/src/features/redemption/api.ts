import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cleanParams, customerApi, request } from '@/api/client';
import type { Paginated, Redemption, RedemptionQuote } from '@/types/api';

export function useRedemptionQuote(enrollmentId: string | undefined) {
  return useQuery({ queryKey: ['redemptions', 'quote', enrollmentId], queryFn: () => request<RedemptionQuote>(customerApi, { url: `/redemptions/quote/${enrollmentId}` }), enabled: !!enrollmentId });
}

export function useMyRedemptions(enrollmentId?: string) {
  return useQuery({
    queryKey: ['redemptions', 'mine'],
    queryFn: () => request<Paginated<Redemption>>(customerApi, { url: '/redemptions', params: cleanParams({ limit: 50 }) }),
    select: (d) => (enrollmentId ? d.items.filter((r) => r.enrollmentId === enrollmentId) : d.items),
  });
}

export function useRequestRedemption() {
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: (v: { enrollmentId: string; preferredBranchId?: string; preferredDate?: string; notes?: string }) =>
      request<Redemption>(customerApi, { method: 'POST', url: '/redemptions', data: cleanParams(v) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['redemptions'] });
      qc.invalidateQueries({ queryKey: ['enrollments'] });
    },
  });
}

export function useCancelRedemption() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request<Redemption>(customerApi, { method: 'PATCH', url: `/redemptions/${id}`, data: { action: 'CANCEL' } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['redemptions'] }),
  });
}
