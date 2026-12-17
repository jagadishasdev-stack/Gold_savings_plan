import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AxiosInstance } from 'axios';
import { cleanParams, customerApi, download, request } from '@/api/client';
import type { LedgerEntry, Paginated } from '@/types/api';
import { filenameFrom, saveBlob } from '@/utils/download';

export function useLedger(params: Record<string, string | number | undefined>, client: AxiosInstance = customerApi, enabled = true) {
  return useQuery({
    queryKey: ['ledger', client === customerApi ? 'c' : 's', params],
    queryFn: () => request<Paginated<LedgerEntry>>(client, { url: '/ledger', params: cleanParams({ limit: 20, ...params }) }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export async function downloadStatement(params: Record<string, string | undefined>, format: 'pdf' | 'csv', client: AxiosInstance = customerApi) {
  const { blob, disposition } = await download(client, '/ledger/statement', cleanParams({ ...params, format }));
  saveBlob(blob, filenameFrom(disposition, `statement.${format}`));
}
