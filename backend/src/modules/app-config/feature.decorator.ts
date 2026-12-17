import { SetMetadata } from '@nestjs/common';

export const REQUIRED_FEATURE = 'requiredFeature';

/**
 * Customer-facing route that belongs to an admin-controlled app feature. When the
 * feature is DISABLED (tenant-wide, or for the customer's branch) customers and
 * anonymous callers get 403 FEATURE_DISABLED. Staff are never blocked.
 */
export const RequireFeature = (featureKey: string) => SetMetadata(REQUIRED_FEATURE, featureKey);
