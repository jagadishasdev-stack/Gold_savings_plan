import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { PERMISSIONS, ROLE_CODES, ROLE_DEFINITIONS } from '../../common/rbac';

/**
 * Keeps the permission catalogue in the database in step with `rbac.ts`.
 * Additive only: new permissions are created and granted to the built-in roles
 * that include them by default; nothing an administrator removed is re-granted
 * unless the permission itself is new.
 */
@Injectable()
export class RbacSyncService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RbacSyncService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    const codes = Object.values(PERMISSIONS) as string[];
    const existing = new Set((await this.prisma.permission.findMany({ select: { code: true } })).map((p) => p.code));
    const missing = codes.filter((c) => !existing.has(c));
    if (!missing.length) return;
    // A fresh database is populated by the seed (or test fixtures); only extend an existing catalogue.
    if (!existing.size) return;

    await this.prisma.$transaction(async (tx) => {
      await tx.permission.createMany({ data: missing.map((code) => ({ code, description: code.replace('.', ': ').replace(/_/g, ' ') })), skipDuplicates: true });
      const perms = await tx.permission.findMany({ where: { code: { in: missing } } });
      for (const code of ROLE_CODES) {
        const role = await tx.role.findUnique({ where: { code } });
        if (!role) continue;
        const grant = perms.filter((p) => (ROLE_DEFINITIONS[code].permissions as string[]).includes(p.code));
        if (grant.length) await tx.rolePermission.createMany({ data: grant.map((p) => ({ roleId: role.id, permissionId: p.id })), skipDuplicates: true });
      }
    });
    this.logger.log(`Added ${missing.length} new permission(s): ${missing.join(', ')}`);
  }
}
