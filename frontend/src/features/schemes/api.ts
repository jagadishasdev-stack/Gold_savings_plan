import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customerApi, request } from '@/api/client';
import type { Enrollment, Paginated, Scheme, SchemeQuote } from '@/types/api';

export function useSchemes() {
  return useQuery({ queryKey: ['schemes'], queryFn: () => request<Paginated<Scheme>>(customerApi, { url: '/schemes', params: { limit: 50 } }) });
}

export function useScheme(id: string | undefined) {
  return useQuery({ queryKey: ['schemes', id], queryFn: () => request<Scheme>(customerApi, { url: `/schemes/${id}` }), enabled: !!id });
}

/** Server-computed totals and schedule for a chosen amount (no client-side money maths). */
export function useSchemeQuote(id: string | undefined, amount: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['schemes', id, 'quote', amount],
    queryFn: () => request<SchemeQuote>(customerApi, { url: `/schemes/${id}/quote`, params: { amount } }),
    enabled: !!id && !!amount && enabled,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useJoinScheme() {
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: (v: { schemeId: string; installmentAmount: string; termsVersion: number; branchId?: string }) =>
      request<{ enrollment: Enrollment; firstInstallmentId: string; resumed: boolean }>(customerApi, {
        method: 'POST',
        url: '/enrollments',
        data: { ...v, acceptTerms: true },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['enrollments'] }),
  });
}
