import '../src/load-env';
import { PrismaClient } from '@prisma/client';

/** Explicit operator provisioning; never run automatically at application startup. */
async function main() {
  const mobile = process.argv[2];
  if (!/^[6-9]\d{9}$/.test(mobile ?? '')) throw new Error('Usage: npx tsx scripts/setup-super-admin.ts <10-digit-mobile>');
  const prisma = new PrismaClient();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const matches = await tx.user.findMany({ where: { mobile }, include: { userRoles: { include: { role: true } } } });
      if (matches.length > 1) throw new Error('Multiple staff accounts use this mobile. Resolve their identity before granting platform access.');
      const existing = matches[0];
      const role = await tx.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });
      const user = existing
        ? await tx.user.update({ where: { id: existing.id }, data: {
          tenantId: null, branchId: null, status: 'ACTIVE', deletedAt: null,
          failedLoginAttempts: 0, lockedUntil: null,
          userRoles: { deleteMany: {}, create: { roleId: role.id } },
        } })
        : await tx.user.create({ data: {
          name: 'Platform Super Admin', mobile, tenantId: null, branchId: null,
          userRoles: { create: { roleId: role.id } },
        } });
      await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
      const tenants = await tx.tenant.findMany({ where: { deletedAt: null }, select: { id: true } });
      for (const tenantId of [null, ...tenants.map((t) => t.id)]) {
        await tx.auditLog.create({ data: {
          tenantId, actorType: 'SYSTEM', actorName: 'Operator setup',
          action: 'PLATFORM_ADMIN_PROVISIONED', entityType: 'User', entityId: user.id,
          oldValue: existing ? { tenantId: existing.tenantId, branchId: existing.branchId, roles: existing.userRoles.map((ur) => ur.role.code) } : undefined,
          newValue: { mobile, tenantId: null, branchId: null, roles: ['SUPER_ADMIN'], reason: 'Explicit owner request to provision platform-wide access' },
        } });
      }
      return { id: user.id, mobile: user.mobile, role: role.code, tenantId: user.tenantId, branchId: user.branchId, status: user.status, stores: tenants.length };
    });
    console.log(JSON.stringify(result));
  } finally { await prisma.$disconnect(); }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
