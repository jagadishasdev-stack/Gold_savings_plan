import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { cleanParams, customerApi, request } from '@/api/client';
import { useFeature } from '@/features/app-config/api';
import { useSession } from '@/store/session.store';
import type { Cart, Order, Paginated, ProductCard, ProductDetail, ShopCatalog } from '@/types/api';

export interface ProductFilters {
  search?: string;
  categoryId?: string;
  collectionId?: string;
  metal?: string;
  purity?: string;
  minPrice?: string;
  maxPrice?: string;
  sort?: string;
  featured?: boolean;
  newArrival?: boolean;
  bestSeller?: boolean;
}

export function useShopCatalog() {
  return useQuery({ queryKey: ['shop', 'catalog'], queryFn: () => request<ShopCatalog>(customerApi, { url: '/shop/categories' }), staleTime: 5 * 60_000 });
}

export function useProducts(filters: ProductFilters, pageSize = 24) {
  return useInfiniteQuery({
    queryKey: ['shop', 'products', filters, pageSize],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      request<Paginated<ProductCard>>(customerApi, {
        url: '/shop/products',
        params: cleanParams({ ...filters, featured: filters.featured || undefined, newArrival: filters.newArrival || undefined, bestSeller: filters.bestSeller || undefined, page: pageParam, limit: pageSize }),
      }),
    getNextPageParam: (last) => (last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}

/** Small product rail (home page sections). */
export function useProductRail(filters: ProductFilters, limit = 8, enabled = true) {
  return useQuery({
    queryKey: ['shop', 'rail', filters, limit],
    queryFn: () => request<Paginated<ProductCard>>(customerApi, { url: '/shop/products', params: cleanParams({ ...filters, limit }) }),
    enabled,
    select: (d) => d.items,
  });
}

export function useProduct(id: string | undefined) {
  return useQuery({ queryKey: ['shop', 'product', id], queryFn: () => request<ProductDetail>(customerApi, { url: `/shop/products/${id}` }), enabled: !!id });
}

export function useWishlist() {
  return useQuery({ queryKey: ['shop', 'wishlist'], queryFn: () => request<{ id: string; addedAt: string; product: ProductCard }[]>(customerApi, { url: '/shop/wishlist' }) });
}

export function useToggleWishlist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { productId: string; wishlisted: boolean }) =>
      request<{ productId: string; wishlisted: boolean }>(customerApi, { method: v.wishlisted ? 'DELETE' : 'POST', url: `/shop/wishlist/${v.productId}` }),
    onSuccess: (r) => {
      toast.success(r.wishlisted ? 'Saved to your wishlist' : 'Removed from your wishlist');
      void qc.invalidateQueries({ queryKey: ['shop'] });
    },
  });
}

// ─── Cart ──────────────────────────────────────────────────────────────

export function useCart() {
  const authed = useSession((s) => s.customer.status === 'authenticated');
  const shop = useFeature('shop');
  return useQuery({ queryKey: ['shop', 'cart'], queryFn: () => request<Cart>(customerApi, { url: '/shop/cart' }), enabled: authed && shop === true });
}

function useCartMutation<V>(config: (v: V) => { method: string; url: string; data?: unknown }, success?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => request<Cart>(customerApi, config(v)),
    onSuccess: (cart) => {
      qc.setQueryData(['shop', 'cart'], cart);
      if (success) toast.success(success);
    },
  });
}

export const useAddToCart = () => useCartMutation((v: { productId: string; variantId?: string; quantity?: number }) => ({ method: 'POST', url: '/shop/cart/items', data: v }), 'Added to your cart');
export const useUpdateCartItem = () => useCartMutation((v: { id: string; quantity: number }) => ({ method: 'PATCH', url: `/shop/cart/items/${v.id}`, data: { quantity: v.quantity } }));
export const useRemoveCartItem = () => useCartMutation((id: string) => ({ method: 'DELETE', url: `/shop/cart/items/${id}` }));

export interface CheckoutInput {
  fulfilment: 'PICKUP' | 'DELIVERY';
  branchId?: string;
  notes?: string;
  couponCode?: string;
  address?: { fullName: string; mobile: string; line1: string; line2?: string; landmark?: string; city: string; state: string; pincode: string };
}

export interface CouponPreview { code: string; description: string; discount: string; total: string }

/** Previews a coupon on the current cart; checkout validates it again under a lock. */
export function useCouponCheck() {
  return useMutation({ mutationFn: (code: string) => request<CouponPreview>(customerApi, { method: 'POST', url: '/shop/coupons/check', data: { code } }) });
}

export function useCheckout() {
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: (v: CheckoutInput) => request<Order>(customerApi, { method: 'POST', url: '/shop/checkout', data: v }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['shop'] });
      void qc.invalidateQueries({ queryKey: ['orders'] });
      void qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

// ─── Orders ────────────────────────────────────────────────────────────

export function useMyOrders(status?: string) {
  return useInfiniteQuery({
    queryKey: ['orders', { status }],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => request<Paginated<Order>>(customerApi, { url: '/shop/orders', params: cleanParams({ status, page: pageParam, limit: 15 }) }),
    getNextPageParam: (last) => (last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined),
  });
}

export function useMyOrder(id: string | undefined) {
  return useQuery({ queryKey: ['orders', id], queryFn: () => request<Order>(customerApi, { url: `/shop/orders/${id}` }), enabled: !!id });
}

export function useCancelOrder(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) => request<Order>(customerApi, { method: 'POST', url: `/shop/orders/${id}/cancel`, data: { reason } }),
    onSuccess: (o) => {
      qc.setQueryData(['orders', id], o);
      void qc.invalidateQueries({ queryKey: ['orders'] });
      toast.success('Your order has been cancelled');
    },
  });
}
