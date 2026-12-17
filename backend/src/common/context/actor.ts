export type CustomerActor = {
  type: 'customer';
  id: string;
  tenantId: string;
  branchId: string | null;
  name: string;
  mobile: string;
};

export type StaffActor = {
  type: 'staff';
  id: string;
  /** Effective tenant. For SUPER_ADMIN this comes from the X-Tenant-ID header. */
  tenantId: string;
  /** Platform users have no home tenant. */
  homeTenantId: string | null;
  /** When set, the user may only see data for this branch. */
  branchId: string | null;
  name: string;
  roles: string[];
  permissions: string[];
};

export type Actor = CustomerActor | StaffActor;

export const isStaff = (a: Actor): a is StaffActor => a.type === 'staff';
export const isCustomer = (a: Actor): a is CustomerActor => a.type === 'customer';

/**
 * Base row-level scope for tenant-owned data. Every repository query must spread
 * this into its `where` so data never crosses tenant, branch or customer boundaries.
 */
export function scopeOf(actor: Actor): { tenantId: string; branchId?: string; customerId?: string } {
  if (actor.type === 'customer') return { tenantId: actor.tenantId, customerId: actor.id };
  return actor.branchId ? { tenantId: actor.tenantId, branchId: actor.branchId } : { tenantId: actor.tenantId };
}
