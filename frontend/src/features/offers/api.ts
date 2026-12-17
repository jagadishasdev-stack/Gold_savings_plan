import { useQuery } from '@tanstack/react-query';
import { customerApi, request } from '@/api/client';
import type { Offer, Paginated } from '@/types/api';

export function useOffers() {
  return useQuery({ queryKey: ['offers'], queryFn: () => request<Paginated<Offer>>(customerApi, { url: '/offers', params: { limit: 20 } }) });
}

export function useOffer(id: string | undefined) {
  return useQuery({ queryKey: ['offers', id], queryFn: () => request<Offer>(customerApi, { url: `/offers/${id}` }), enabled: !!id });
}
