import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuthAudience } from '@prisma/client';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { APP_CONFIG, AppConfig } from '../../../config/configuration';
import { PrismaService } from '../../../prisma/prisma.service';
import { AppException } from '../../../common/errors/app.exception';
import { OTP_PROVIDER, OtpProvider } from './otp-provider';

interface OtpTarget {
  audience: AuthAudience;
  tenantId: string | null;
  mobile: string;
}

@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(OTP_PROVIDER) private readonly provider: OtpProvider,
  ) {}

  private hash(target: OtpTarget, code: string) {
    return createHmac('sha256', this.config.otp.secret)
      .update(`${target.audience}:${target.tenantId ?? '-'}:${target.mobile}:${code}`)
      .digest('hex');
  }

  /**
   * Issues a new 6-digit OTP. Enforces a resend cooldown and an hourly cap per
   * mobile number, and invalidates any previously issued code.
   */
  async issue(target: OtpTarget, ctx: { ip?: string; brand: string; deliver: boolean }) {
    const { ttlSeconds, resendCooldownSeconds, maxSendsPerHour } = this.config.otp;
    const now = Date.now();
    const recent = await this.prisma.otpChallenge.findMany({
      where: { audience: target.audience, tenantId: target.tenantId, mobile: target.mobile, createdAt: { gte: new Date(now - 3_600_000) } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (recent.length >= maxSendsPerHour) {
      throw new AppException('OTP_TOO_MANY_REQUESTS', 'Too many OTP requests. Please try again after some time.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const last = recent[0];
    if (last) {
      const waitMs = last.createdAt.getTime() + resendCooldownSeconds * 1000 - now;
      if (waitMs > 0) {
        const retryAfter = Math.ceil(waitMs / 1000);
        throw new AppException('OTP_RESEND_COOLDOWN', `Please wait ${retryAfter}s before requesting a new OTP.`, HttpStatus.TOO_MANY_REQUESTS, [], { retryAfter });
      }
    }

    const code = this.config.otp.devFixedCode ?? randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.prisma.$transaction([
      this.prisma.otpChallenge.updateMany({
        where: { audience: target.audience, tenantId: target.tenantId, mobile: target.mobile, consumedAt: null },
        data: { consumedAt: new Date() },
      }),
      this.prisma.otpChallenge.create({
        data: { ...target, codeHash: this.hash(target, code), expiresAt: new Date(now + ttlSeconds * 1000), ip: ctx.ip },
      }),
    ]);
    // Staff lookups that did not match a user still create a challenge (constant behaviour) but are not delivered.
    if (ctx.deliver) await this.provider.send(target.mobile, code, { brand: ctx.brand });

    return {
      expiresInSeconds: ttlSeconds,
      resendAfterSeconds: resendCooldownSeconds,
      devOtp: this.config.otp.devEcho && ctx.deliver ? code : undefined,
    };
  }

  /** Verifies and consumes an OTP. Throws a specific, user-safe error on failure. */
  async verify(target: OtpTarget, code: string): Promise<void> {
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { audience: target.audience, tenantId: target.tenantId, mobile: target.mobile, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge) throw new AppException('OTP_NOT_REQUESTED', 'Please request a new OTP.', HttpStatus.BAD_REQUEST);
    if (challenge.expiresAt.getTime() < Date.now()) {
      throw new AppException('OTP_EXPIRED', 'This OTP has expired. Please request a new one.', HttpStatus.BAD_REQUEST);
    }
    if (challenge.attempts >= this.config.otp.maxAttempts) {
      throw new AppException('OTP_TOO_MANY_ATTEMPTS', 'Too many incorrect attempts. Please request a new OTP.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const expected = Buffer.from(challenge.codeHash, 'hex');
    const actual = Buffer.from(this.hash(target, code), 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      const updated = await this.prisma.otpChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });
      const remaining = Math.max(0, this.config.otp.maxAttempts - updated.attempts);
      if (remaining === 0) {
        throw new AppException('OTP_TOO_MANY_ATTEMPTS', 'Too many incorrect attempts. Please request a new OTP.', HttpStatus.TOO_MANY_REQUESTS);
      }
      throw new AppException('OTP_INVALID', `Incorrect OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`, HttpStatus.BAD_REQUEST, [], { remainingAttempts: remaining });
    }

    // Atomic consume: prevents the same code being used twice concurrently.
    const consumed = await this.prisma.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1) throw new AppException('OTP_NOT_REQUESTED', 'Please request a new OTP.', HttpStatus.BAD_REQUEST);
  }
}
