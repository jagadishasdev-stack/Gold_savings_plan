import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Actor } from '../context/actor';

export const IS_PUBLIC = 'isPublic';
export const PERMISSIONS = 'permissions';
export const AUDIENCE = 'audience';
export const RESPONSE_MESSAGE = 'responseMessage';
export const RAW_RESPONSE = 'rawResponse';

/** Route does not require authentication. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Staff route requiring ALL listed permissions. */
export const RequirePermissions = (...permissions: string[]) => SetMetadata(PERMISSIONS, permissions);

/** Restrict a route to customers or staff. */
export const CustomerOnly = () => SetMetadata(AUDIENCE, 'customer');
export const StaffOnly = () => SetMetadata(AUDIENCE, 'staff');

/** Message placed in the standard success envelope. */
export const ResponseMessage = (message: string) => SetMetadata(RESPONSE_MESSAGE, message);

/** Skip the success envelope (files, webhooks acknowledged in provider format…). */
export const RawResponse = () => SetMetadata(RAW_RESPONSE, true);

export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => {
  return ctx.switchToHttp().getRequest().actor;
});
