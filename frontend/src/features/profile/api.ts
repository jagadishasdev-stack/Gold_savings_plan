import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customerApi, publicApi, request } from '@/api/client';
import { useSession } from '@/store/session.store';
import type { DocumentKind, MeProfile, NotificationPreferences, PolicyDocument, SendOtpResult } from '@/types/api';

export function useMe() {
  return useQuery({ queryKey: ['me', 'profile'], queryFn: () => request<MeProfile>(customerApi, { url: '/me' }) });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    meta: { silent: true },
    mutationFn: (v: { fullName?: string; email?: string | null; pincode?: string | null }) => request<MeProfile>(customerApi, { method: 'PATCH', url: '/me', data: v }),
    onSuccess: (me) => {
      qc.invalidateQueries({ queryKey: ['me'] });
      useSession.getState().updateProfile('customer', { fullName: me.fullName, email: me.email, pincode: me.pincode });
    },
  });
}

export function useUploadPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('photo', file);
      return request<{ photoUrl: string }>(customerApi, { method: 'POST', url: '/me/photo', data: form });
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['me'] });
      useSession.getState().updateProfile('customer', { photoUrl: r.photoUrl });
    },
  });
}

export function usePreferences() {
  return useQuery({ queryKey: ['me', 'preferences'], queryFn: () => request<NotificationPreferences>(customerApi, { url: '/me/notification-preferences' }) });
}

export function useUpdatePreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: Partial<NotificationPreferences>) => request<NotificationPreferences>(customerApi, { method: 'PATCH', url: '/me/notification-preferences', data: v }),
    onMutate: async (v) => {
      // Toggling a preference is safe to apply optimistically.
      await qc.cancelQueries({ queryKey: ['me', 'preferences'] });
      const prev = qc.getQueryData<NotificationPreferences>(['me', 'preferences']);
      if (prev) qc.setQueryData(['me', 'preferences'], { ...prev, ...v });
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['me', 'preferences'], ctx.prev),
  });
}

export function usePolicy(kind: DocumentKind | undefined) {
  return useQuery({ queryKey: ['policy', kind], queryFn: () => request<PolicyDocument>(publicApi, { url: `/public/documents/${kind}` }), enabled: !!kind, staleTime: 30 * 60_000 });
}

export function useDeletionPreview() {
  return useQuery({ queryKey: ['me', 'deletion'], queryFn: () => request<{ immediate: boolean; openPlans: number; savingsBalance: string; message: string }>(customerApi, { url: '/me/deletion' }) });
}

export function useDeletionOtp() {
  return useMutation({ meta: { silent: true }, mutationFn: () => request<SendOtpResult>(customerApi, { method: 'POST', url: '/me/deletion/otp' }) });
}

export function useDeleteAccount() {
  return useMutation({
    meta: { silent: true },
    mutationFn: (v: { otp: string; reason?: string }) => request<{ deleted: boolean; requested: boolean }>(customerApi, { method: 'POST', url: '/me/deletion', data: { ...v, confirmation: 'DELETE' } }),
  });
}

export function useSupportRequest() {
  return useMutation({
    mutationFn: (v: { category: string; subject: string; message: string; branchId?: string }) => request(customerApi, { method: 'POST', url: '/support-requests', data: v }),
  });
}
