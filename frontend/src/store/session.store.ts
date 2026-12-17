import { create } from 'zustand';
import type { CustomerProfile, StaffProfile } from '@/types/api';

export type Realm = 'customer' | 'staff';

interface RealmSession<P> {
  /** Access token lives in memory only; the refresh token is an httpOnly cookie. */
  accessToken: string | null;
  profile: P | null;
  status: 'unknown' | 'authenticated' | 'anonymous';
}

interface SessionStore {
  customer: RealmSession<CustomerProfile>;
  staff: RealmSession<StaffProfile>;
  /** Platform admins may operate inside another tenant (X-Tenant-ID). */
  tenantOverride: string | null;
  setSession: <R extends Realm>(realm: R, token: string, profile: R extends 'customer' ? CustomerProfile : StaffProfile) => void;
  updateProfile: (realm: 'customer', patch: Partial<CustomerProfile>) => void;
  clear: (realm: Realm) => void;
  setTenantOverride: (id: string | null) => void;
}

const HINT = (realm: Realm) => `gs.session.${realm}`;

/** A non-sensitive hint so we only attempt a silent refresh when a session likely exists. */
export const sessionHint = {
  has: (realm: Realm) => {
    try {
      return localStorage.getItem(HINT(realm)) === '1';
    } catch {
      return false;
    }
  },
  set: (realm: Realm, on: boolean) => {
    try {
      if (on) localStorage.setItem(HINT(realm), '1');
      else localStorage.removeItem(HINT(realm));
    } catch {
      /* storage unavailable */
    }
  },
};

const empty = { accessToken: null, profile: null, status: 'unknown' as const };

export const useSession = create<SessionStore>((set) => ({
  customer: { ...empty },
  staff: { ...empty },
  tenantOverride: null,
  setSession: (realm, token, profile) => {
    sessionHint.set(realm, true);
    set({ [realm]: { accessToken: token, profile, status: 'authenticated' } } as Partial<SessionStore>);
  },
  updateProfile: (realm, patch) =>
    set((s) => ({ [realm]: { ...s[realm], profile: s[realm].profile ? { ...s[realm].profile, ...patch } : null } }) as Partial<SessionStore>),
  clear: (realm) => {
    sessionHint.set(realm, false);
    set({ [realm]: { accessToken: null, profile: null, status: 'anonymous' } } as Partial<SessionStore>);
  },
  setTenantOverride: (id) => set({ tenantOverride: id }),
}));
