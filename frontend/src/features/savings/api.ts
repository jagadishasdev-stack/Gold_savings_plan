import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customerApi, request } from '@/api/client';
import type { Enrollment, Paginated } from '@/types/api';

export function useEnrollments(params: { status?: string } = {}) {
  return useQuery({
    queryKey: ['enrollments', params],
    queryFn: () => request<Paginated<Enrollment>>(customerApi, { url: '/enrollments', params: { limit: 50, ...params } }),
  });
}

export function useEnrollment(id: string | undefined) {
  return useQuery({ queryKey: ['enrollments', id], queryFn: () => request<Enrollment>(customerApi, { url: `/enrollments/${id}` }), enabled: !!id });
}

export function useCancelEnrollment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; reason: string }) => request(customerApi, { method: 'POST', url: `/enrollments/${v.id}/cancel`, data: { reason: v.reason } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['enrollments'] });
      qc.invalidateQueries({ queryKey: ['me'] });
    },
  });
}
