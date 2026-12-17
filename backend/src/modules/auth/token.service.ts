import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthAudience } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import type { AccessTokenPayload } from '../../common/guards/auth.guard';

interface RefreshPayload {
  sid: string;
  aud: AuthAudience;
  jti: string;
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  /** false = browser-session cookie ("remember me" unticked) */
  persistent: boolean;
}

/** Lifetime of a staff session when "remember me" is not ticked. */
export const SHORT_SESSION_MS = 12 * 3_600_000;

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

/**
 * Access tokens are short-lived JWTs. Refresh tokens are JWTs bound to a
 * server-side session row (hash only) and rotated on every use; presenting an
 * already-rotated token revokes the whole session family (theft detection).
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  signAccess(payload: AccessTokenPayload) {
    return this.jwt.signAsync(payload, { secret: this.config.jwt.accessSecret, expiresIn: this.config.jwt.accessTtl as any });
  }

  private async signRefresh(sid: string, aud: AuthAudience) {
    const payload: RefreshPayload = { sid, aud, jti: randomUUID() };
    // The JWT carries the maximum lifetime; the session row's expires_at is authoritative.
    return this.jwt.signAsync(payload, { secret: this.config.jwt.refreshSecret, expiresIn: `${this.config.jwt.refreshTtlDays}d` });
  }

  async createSession(
    subject: { audience: AuthAudience; userId?: string; customerId?: string },
    access: AccessTokenPayload,
    meta: { ip?: string; userAgent?: string },
    familyId: string = randomUUID(),
    ttlMs: number = this.config.jwt.refreshTtlDays * 86_400_000,
  ): Promise<IssuedTokens> {
    const sid = randomUUID();
    const refreshToken = await this.signRefresh(sid, subject.audience);
    const refreshExpiresAt = new Date(Date.now() + ttlMs);
    await this.prisma.session.create({
      data: {
        id: sid,
        audience: subject.audience,
        userId: subject.userId,
        customerId: subject.customerId,
        tokenHash: sha256(refreshToken),
        familyId,
        expiresAt: refreshExpiresAt,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 400),
      },
    });
    return { accessToken: await this.signAccess(access), refreshToken, refreshExpiresAt, persistent: ttlMs > SHORT_SESSION_MS };
  }

  /** Validates a refresh token and returns its (still valid) session, rotating it. */
  async consumeRefresh(token: string) {
    let payload: RefreshPayload;
    try {
      payload = await this.jwt.verifyAsync<RefreshPayload>(token, { secret: this.config.jwt.refreshSecret });
    } catch {
      throw new AppException('SESSION_EXPIRED', 'Your session has expired. Please sign in again.', HttpStatus.UNAUTHORIZED);
    }
    const session = await this.prisma.session.findUnique({ where: { id: payload.sid } });
    if (!session) throw new AppException('SESSION_EXPIRED', 'Your session has expired. Please sign in again.', HttpStatus.UNAUTHORIZED);
    // Checked first: presenting an already-rotated token is a reuse signal even though the row is revoked.
    if (session.tokenHash !== sha256(token) || session.rotatedAt) {
      // Refresh token reuse → assume theft, revoke the entire family.
      await this.prisma.session.updateMany({ where: { familyId: session.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new AppException('SESSION_REVOKED', 'Your session is no longer valid. Please sign in again.', HttpStatus.UNAUTHORIZED);
    }
    if (session.revokedAt || session.expiresAt < new Date()) {
      throw new AppException('SESSION_EXPIRED', 'Your session has expired. Please sign in again.', HttpStatus.UNAUTHORIZED);
    }
    const rotated = await this.prisma.session.updateMany({
      where: { id: session.id, rotatedAt: null, revokedAt: null },
      data: { rotatedAt: new Date(), revokedAt: new Date() },
    });
    if (rotated.count !== 1) {
      throw new AppException('SESSION_REVOKED', 'Your session is no longer valid. Please sign in again.', HttpStatus.UNAUTHORIZED);
    }
    return session;
  }

  async revoke(token: string | undefined) {
    if (!token) return;
    await this.prisma.session.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async revokeAllFor(subject: { userId?: string; customerId?: string }) {
    if (!subject.userId && !subject.customerId) return;
    await this.prisma.session.updateMany({ where: { ...subject, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  signRegistration(data: { tenantId: string; mobile: string }) {
    return this.jwt.signAsync({ typ: 'registration', ...data }, { secret: this.config.jwt.accessSecret, expiresIn: '15m' });
  }

  async verifyRegistration(token: string): Promise<{ tenantId: string; mobile: string }> {
    try {
      const p = await this.jwt.verifyAsync<{ typ: string; tenantId: string; mobile: string }>(token, { secret: this.config.jwt.accessSecret });
      if (p.typ !== 'registration') throw new Error('wrong token type');
      return { tenantId: p.tenantId, mobile: p.mobile };
    } catch {
      throw new AppException('REGISTRATION_EXPIRED', 'Your verification has expired. Please verify your mobile number again.', HttpStatus.UNAUTHORIZED);
    }
  }
}
