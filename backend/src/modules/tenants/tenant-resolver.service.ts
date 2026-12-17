import { HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import type { Actor } from '../../common/context/actor';

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;

/**
 * Resolves the tenant for a request. Authenticated requests always use the
 * tenant embedded in the verified token; anonymous requests (login, public
 * scheme catalogue) identify the store via the `X-Store-Id` header (tenant slug).
 */
@Injectable()
export class TenantResolver {
  private cache = new Map<string, { id: string; name: string; expires: number }>();

  constructor(private readonly prisma: PrismaService) {}

  async fromRequest(req: Request & { actor?: Actor }): Promise<{ id: string; name: string }> {
    if (req.actor) {
      const t = await this.prisma.tenant.findUnique({ where: { id: req.actor.tenantId }, select: { id: true, name: true } });
      if (t) return t;
    }
    return this.bySlug(req.header('x-store-id'));
  }

  async bySlug(slug: string | undefined): Promise<{ id: string; name: string }> {
    const value = slug?.trim().toLowerCase();
    if (!value || !SLUG_RE.test(value)) {
      throw new AppException('STORE_REQUIRED', 'Store could not be identified', HttpStatus.BAD_REQUEST);
    }
    const hit = this.cache.get(value);
    if (hit && hit.expires > Date.now()) return hit;
    const tenant = await this.prisma.tenant.findFirst({
      where: { slug: value, status: 'ACTIVE', deletedAt: null },
      select: { id: true, name: true },
    });
    if (!tenant) throw new AppException('STORE_NOT_FOUND', 'Store not found', HttpStatus.NOT_FOUND);
    this.cache.set(value, { ...tenant, expires: Date.now() + 60_000 });
    return tenant;
  }
}
