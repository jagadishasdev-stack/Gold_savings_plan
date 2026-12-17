import { useMutation } from '@tanstack/react-query';
import { publicApi, request } from '@/api/client';
import { APP_CONFIG } from '@/config/app.config';
import { useSession } from '@/store/session.store';
import type { CustomerProfile, SendOtpResult, StaffProfile, VerifyOtpResult } from '@/types/api';

type Audience = 'CUSTOMER' | 'STAFF';

export function useSendOtp() {
  return useMutation({
    meta: { silent: true },
    mutationFn: (v: { mobile: string; audience: Audience }) => request<SendOtpResult>(publicApi, { method: 'POST', url: '/auth/send-otp', data: v }),
  });
}

export function useVerifyOtp() {
  return useMutation({
    meta: { silent: true },
    mutationFn: (v: { mobile: string; otp: string; audience: Audience }) => request<VerifyOtpResult>(publicApi, { method: 'POST', url: '/auth/verify-otp', data: v }),
    onSuccess: (res, v) => {
      if (res.status !== 'AUTHENTICATED') return;
      if (v.audience === 'CUSTOMER') useSession.getState().setSession('customer', res.accessToken, res.profile as CustomerProfile);
      else useSession.getState().setSession('staff', res.accessToken, res.profile as StaffProfile);
    },
  });
}

export function useRegister() {
  return useMutation({
    meta: { silent: true },
    mutationFn: (v: { registrationToken: string; fullName: string; email?: string; pincode?: string }) =>
      request<{ accessToken: string; profile: CustomerProfile }>(publicApi, {
        method: 'POST',
        url: '/auth/register',
        data: { ...v, ...(APP_CONFIG.BRANCH_ID && { branchCode: APP_CONFIG.BRANCH_ID }) },
      }),
    onSuccess: (res) => useSession.getState().setSession('customer', res.accessToken, res.profile),
  });
}
