import { useQuery } from '@tanstack/react-query';
import { customerApi, request } from '@/api/client';
import type { CustomerDashboard } from '@/types/api';

export const dashboardKey = ['me', 'dashboard'];

export function useDashboard() {
  return useQuery({ queryKey: dashboardKey, queryFn: () => request<CustomerDashboard>(customerApi, { url: '/me/dashboard' }) });
}
