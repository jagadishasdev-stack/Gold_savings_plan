import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Actor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { TenantResolver } from '../tenants/tenant-resolver.service';
import { AppConfigService } from './app-config.service';
import { REQUIRED_FEATURE } from './feature.decorator';

/** Global guard (runs after AuthGuard) enforcing @RequireFeature on the server side. */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly config: AppConfigService, private readonly tenants: TenantResolver) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const key = this.reflector.getAllAndOverride<string | undefined>(REQUIRED_FEATURE, [context.getHandler(), context.getClass()]);
    if (!key) return true;
    const req = context.switchToHttp().getRequest<Request & { actor?: Actor }>();
    if (req.actor?.type === 'staff') return true;
    const tenant = req.actor ? { id: req.actor.tenantId } : await this.tenants.fromRequest(req);
    const branchId = req.actor?.type === 'customer' ? req.actor.branchId : null;
    if (!(await this.config.isEnabled(tenant.id, key, branchId))) {
      throw new AppException('FEATURE_DISABLED', 'This feature is not available right now.', HttpStatus.FORBIDDEN, [], { feature: key });
    }
    return true;
  }
}
