import { Lock } from 'lucide-react';
import { Link, Outlet } from 'react-router-dom';
import { EmptyState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { FeatureKey } from '@/types/api';
import { useAppConfig } from './api';

/**
 * Route guard for admin-controlled features. Typing the URL of a disabled
 * feature shows "not available" instead of the page; the API also refuses the
 * calls (FEATURE_DISABLED), so this is never the only protection.
 */
export function RequireFeature({ feature, children }: { feature: FeatureKey | FeatureKey[]; children?: React.ReactNode }) {
  const keys = Array.isArray(feature) ? feature : [feature];
  const { data } = useAppConfig();
  const states = keys.map((k) => (data ? data.features[k] !== false : undefined));
  if (states.some((s) => s === undefined)) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }
  if (states.some((s) => !s)) return <FeatureUnavailable />;
  return <>{children ?? <Outlet />}</>;
}

export function FeatureUnavailable() {
  return (
    <EmptyState
      icon={Lock}
      title="Not available right now"
      description="This part of the app has been turned off by the store. Please check back later or contact your showroom."
      action={
        <Button asChild variant="outline">
          <Link to="/">Go to home</Link>
        </Button>
      }
      className="min-h-[50vh]"
    />
  );
}
