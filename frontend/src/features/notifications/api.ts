import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customerApi, request } from '@/api/client';
import { useFeature } from '@/features/app-config/api';
import { useSession } from '@/store/session.store';
import type { AppNotification, Paginated } from '@/types/api';

export function useNotifications(unreadOnly: boolean) {
  return useInfiniteQuery({
    queryKey: ['notifications', { unreadOnly }],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      request<Paginated<AppNotification> & { unreadCount: number }>(customerApi, { url: '/notifications', params: { page: pageParam, limit: 20, ...(unreadOnly && { unread: 'true' }) } }),
    getNextPageParam: (last) => (last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined),
  });
}

export function useUnreadCount() {
  const authed = useSession((s) => s.customer.status === 'authenticated');
  const enabled = useFeature('notifications');
  return useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => request<{ unreadCount: number }>(customerApi, { url: '/notifications/unread-count' }),
    enabled: authed && enabled === true,
    refetchInterval: 60_000,
    select: (d) => d.unreadCount,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request<AppNotification>(customerApi, { method: 'PATCH', url: `/notifications/${id}/read` }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => request(customerApi, { method: 'PATCH', url: '/notifications/read-all' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
}
