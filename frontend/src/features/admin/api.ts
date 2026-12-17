import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AxiosRequestConfig } from 'axios';
import { toast } from 'sonner';
import { cleanParams, request, staffApi } from '@/api/client';
import type { Paginated } from '@/types/api';

type Params = Record<string, string | number | boolean | undefined>;

/** Paginated admin list bound to the staff session; keeps the previous page while loading. */
export function useAdminList<T>(resource: string, url: string, params: Params = {}, enabled = true) {
  return useQuery({
    queryKey: ['admin', resource, url, params],
    queryFn: () => request<Paginated<T>>(staffApi, { url, params: cleanParams({ limit: 20, ...params }) }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useAdminGet<T>(resource: string, url: string | null, params: Params = {}) {
  return useQuery({
    queryKey: ['admin', resource, url, params],
    queryFn: () => request<T>(staffApi, { url: url!, params: cleanParams(params) }),
    enabled: !!url,
  });
}

/** Mutation that invalidates the given admin resources and toasts on success. */
export function useAdminMutation<V, R = unknown>(config: (v: V) => AxiosRequestConfig, opts: { invalidate: string[]; success?: string | ((r: R) => string); silent?: boolean }) {
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: opts.silent },
    mutationFn: (v: V) => request<R>(staffApi, config(v)),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['admin', 'audit'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'audit-actors'] });
      opts.invalidate.forEach((k) => qc.invalidateQueries({ queryKey: ['admin', k] }));
      if (opts.success) toast.success(typeof opts.success === 'function' ? opts.success(r) : opts.success);
    },
  });
}
