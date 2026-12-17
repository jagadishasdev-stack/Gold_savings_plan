import { CanActivate, ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../errors/app.exception';
import { AUDIENCE, IS_PUBLIC, PERMISSIONS } from '../decorators/auth.decorators';
import type { Actor } from '../context/actor';

export interface AccessTokenPayload {
  sub: string;
  typ: 'customer' | 'staff';
  tid: string | null;
  bid: string | null;
  name: string;
  mobile?: string;
  roles?: string[];
  perms?: string[];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Global guard: authenticates the bearer token, resolves the effective tenant,
 * enforces audience (customer/staff) and RBAC permissions.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets: [Function, Function] = [context.getHandler(), context.getClass()];
    const req = context.switchToHttp().getRequest<Request & { actor?: Actor }>();
    const header = req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) {
      // Public routes still recognise a valid token (e.g. staff see draft schemes); invalid tokens are ignored.
      if (token) await this.authenticate(req, token, targets).catch(() => undefined);
      return true;
    }
    if (!token) throw new AppException('UNAUTHENTICATED', 'Please sign in to continue', HttpStatus.UNAUTHORIZED);
    await this.authenticate(req, token, targets);
    return true;
  }

  private async authenticate(req: Request & { actor?: Actor }, token: string, targets: [Function, Function]): Promise<void> {

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, { secret: this.config.jwt.accessSecret });
    } catch {
      throw new AppException('TOKEN_EXPIRED', 'Your session has expired. Please sign in again.', HttpStatus.UNAUTHORIZED);
    }

    const audience = this.reflector.getAllAndOverride<'customer' | 'staff' | undefined>(AUDIENCE, targets);
    const required = this.reflector.getAllAndOverride<string[] | undefined>(PERMISSIONS, targets);

    if (payload.typ === 'customer') {
      if (audience === 'staff' || required?.length) throw AppException.forbidden();
      req.actor = {
        type: 'customer',
        id: payload.sub,
        tenantId: payload.tid!,
        branchId: payload.bid,
        name: payload.name,
        mobile: payload.mobile ?? '',
      };
      return;
    }

    if (audience === 'customer') throw AppException.forbidden('This action is only available to customers');

    const permissions = payload.perms ?? [];
    let tenantId = payload.tid;
    if (!tenantId) {
      // Platform (super admin) users operate inside a tenant chosen per request.
      const requested = req.header('x-tenant-id');
      if (requested && UUID_RE.test(requested)) {
        const tenant = await this.prisma.tenant.findFirst({ where: { id: requested, deletedAt: null }, select: { id: true } });
        if (!tenant) throw AppException.notFound('Tenant');
        tenantId = tenant.id;
      } else {
        // Default to the store the admin console is configured for.
        const slug = req.header('x-store-id')?.trim().toLowerCase();
        const tenant = slug ? await this.prisma.tenant.findFirst({ where: { slug, deletedAt: null }, select: { id: true } }) : null;
        tenantId = tenant?.id ?? null;
      }
    }
    if (!tenantId) throw new AppException('TENANT_REQUIRED', 'Select a tenant (X-Tenant-ID header) to continue', HttpStatus.BAD_REQUEST);

    if (required?.length && !required.every((p) => permissions.includes(p))) throw AppException.forbidden();

    req.actor = {
      type: 'staff',
      id: payload.sub,
      tenantId,
      homeTenantId: payload.tid,
      branchId: payload.bid,
      name: payload.name,
      roles: payload.roles ?? [],
      permissions,
    };
  }
}
