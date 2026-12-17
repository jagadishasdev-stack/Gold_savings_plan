import { Body, Controller, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthAudience } from '@prisma/client';
import type { CookieOptions, Request, Response } from 'express';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { CurrentActor, Public, ResponseMessage, StaffOnly } from '../../common/decorators/auth.decorators';
import type { StaffActor } from '../../common/context/actor';
import { TenantResolver } from '../tenants/tenant-resolver.service';
import { AuthService } from './auth.service';
import { ChangePasswordDto, ForgotPasswordDto, PasswordLoginDto, RefreshDto, RegisterDto, ResetPasswordDto, SendOtpDto, VerifyOtpDto } from './dto/auth.dto';
import type { IssuedTokens } from './token.service';

const COOKIE = { CUSTOMER: 'gs_rt_customer', STAFF: 'gs_rt_staff' } as const;

@ApiTags('Auth')
@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tenants: TenantResolver,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private cookieOptions(expires?: Date): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.env === 'production' || this.config.cookieSameSite === 'none',
      sameSite: this.config.cookieSameSite,
      path: '/api/auth',
      ...(expires && { expires }),
    };
  }

  /** Refresh token goes into an httpOnly cookie; only the access token is returned in the body. */
  private withSession<T extends IssuedTokens>(res: Response, audience: AuthAudience, result: T, req: Request) {
    const { refreshToken, refreshExpiresAt, persistent, ...rest } = result;
    // Without "remember me" the cookie lives only until the browser is closed.
    res.cookie(COOKIE[audience], refreshToken, this.cookieOptions(persistent ? refreshExpiresAt : undefined));
    return req.header('x-client-type') === 'native' ? { ...rest, refreshToken } : rest;
  }

  private meta(req: Request) {
    return { ip: req.ip, userAgent: req.header('user-agent') };
  }

  @Post('send-otp')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Send a 6-digit OTP to a mobile number (requires X-Store-Id header)' })
  @ResponseMessage('OTP sent')
  async sendOtp(@Body() dto: SendOtpDto, @Req() req: Request) {
    const tenant = await this.tenants.bySlug(req.header('x-store-id'));
    return this.auth.sendOtp(tenant, dto.audience, dto.mobile, this.meta(req));
  }

  @Post('verify-otp')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verify OTP. Returns an access token, or a registration token for new customers.' })
  async verifyOtp(@Body() dto: VerifyOtpDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const tenant = await this.tenants.bySlug(req.header('x-store-id'));
    const result = await this.auth.verifyOtp(tenant, dto.audience, dto.mobile, dto.otp, this.meta(req));
    return result.status === 'AUTHENTICATED' ? this.withSession(res, dto.audience, result, req) : result;
  }

  @Post('register')
  @HttpCode(201)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Complete customer registration after mobile verification' })
  @ResponseMessage('Welcome! Your account has been created.')
  async register(@Body() dto: RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.withSession(res, 'CUSTOMER', await this.auth.register(dto, this.meta(req)), req);
  }

  // ─── Admin console: email / username + password ─────────────────────────

  @Post('admin/login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Staff sign-in with email (or username) and password. Locks for 15 minutes after 5 failed attempts.' })
  @ResponseMessage('Signed in')
  async passwordLogin(@Body() dto: PasswordLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const tenant = await this.tenants.bySlug(req.header('x-store-id'));
    return this.withSession(res, 'STAFF', await this.auth.passwordLogin(tenant, dto, this.meta(req)), req);
  }

  @Post('admin/forgot-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ApiOperation({ summary: 'Email a password reset link. Always succeeds so account existence is not revealed.' })
  @ResponseMessage('If an account exists for this email, a reset link has been sent.')
  async forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    const tenant = await this.tenants.bySlug(req.header('x-store-id'));
    await this.auth.forgotPassword(tenant, dto.email);
    return null;
  }

  @Post('admin/reset-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ResponseMessage('Password updated. Please sign in with your new password.')
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto.token, dto.password);
    return null;
  }

  @Post('admin/change-password')
  @HttpCode(200)
  @StaffOnly()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ResponseMessage('Password updated')
  async changePassword(@CurrentActor() actor: StaffActor | undefined, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(actor, dto);
    return null;
  }

  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Rotate the refresh token (cookie or body) and issue a new access token' })
  async refresh(@Body() dto: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = dto.refreshToken ?? req.cookies?.[COOKIE[dto.audience]];
    try {
      return this.withSession(res, dto.audience, await this.auth.refresh(dto.audience, token, this.meta(req)), req);
    } catch (e) {
      res.clearCookie(COOKIE[dto.audience], this.cookieOptions());
      throw e;
    }
  }

  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke the current session' })
  @ResponseMessage('Signed out')
  async logout(@Body() dto: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(dto.refreshToken ?? req.cookies?.[COOKIE[dto.audience]]);
    res.clearCookie(COOKIE[dto.audience], this.cookieOptions());
    return null;
  }
}
