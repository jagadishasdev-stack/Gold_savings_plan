import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { cleanParams, customerApi, request } from '@/api/client';
import type { Paginated, Transaction } from '@/types/api';

export function useTransactions(params: Record<string, string | number | undefined>) {
  return useQuery({
    queryKey: ['transactions', params],
    queryFn: () => request<Paginated<Transaction>>(customerApi, { url: '/transactions', params: cleanParams({ limit: 20, ...params }) }),
    placeholderData: keepPreviousData,
  });
}
