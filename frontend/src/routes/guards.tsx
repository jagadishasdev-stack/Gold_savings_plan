import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { bootstrapSession } from '@/api/client';
import { useSession, type Realm } from '@/store/session.store';

function FullPageLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-label="Loading">
      <div className="relative size-14">
        <span className="absolute inset-0 animate-ping rounded-full border border-brand/40" />
        <span className="absolute inset-2 rounded-full border border-brand" />
      </div>
    </div>
  );
}

function useRealm(realm: Realm) {
  const status = useSession((s) => s[realm].status);
  useEffect(() => {
    if (status === 'unknown') void bootstrapSession(realm);
  }, [realm, status]);
  return status;
}

/** Protects customer routes; restores the session from the refresh cookie first. */
export function RequireCustomer() {
  const status = useRealm('customer');
  const location = useLocation();
  if (status === 'unknown') return <FullPageLoader />;
  if (status === 'anonymous') return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return <Outlet />;
}

/** Sends signed-in customers away from the login screens. */
export function GuestOnly({ realm, to }: { realm: Realm; to: string }) {
  const status = useRealm(realm);
  if (status === 'unknown') return <FullPageLoader />;
  if (status === 'authenticated') return <Navigate to={to} replace />;
  return <Outlet />;
}

export function RequireStaff() {
  const status = useRealm('staff');
  const location = useLocation();
  if (status === 'unknown') return <FullPageLoader />;
  if (status === 'anonymous') return <Navigate to={`/admin/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  return <Outlet />;
}

export function useCan() {
  const perms = useSession((s) => s.staff.profile?.permissions);
  return (...required: string[]) => !!perms && required.every((p) => perms.includes(p));
}

/** Renders children only when the staff user holds every listed permission. */
export function Can({ perm, children, fallback = null }: { perm: string | string[]; children: React.ReactNode; fallback?: React.ReactNode }) {
  const can = useCan();
  return <>{can(...(Array.isArray(perm) ? perm : [perm])) ? children : fallback}</>;
}

export { FullPageLoader };
