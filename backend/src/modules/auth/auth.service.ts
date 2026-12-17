import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuthAudience, Customer, User } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import type { StaffActor } from '../../common/context/actor';
import { dummyHash, hashPassword, verifyPassword } from '../../common/utils/password';
import { PrismaService } from '../../prisma/prisma.service';
import { SequenceService } from '../../prisma/sequence.service';
import { AppException } from '../../common/errors/app.exception';
import { normaliseMobile } from '../../common/utils/mask';
import { AccessTokenPayload } from '../../common/guards/auth.guard';
import { AuditService } from '../audit-logs/audit.service';
import { NotificationService } from '../notifications/notification.service';
import { OtpService } from './otp/otp.service';
import { IssuedTokens, SHORT_SESSION_MS, TokenService } from './token.service';
import { ChangePasswordDto, PasswordLoginDto, RegisterDto } from './dto/auth.dto';
import { MailService } from './mail.service';

const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MS = 15 * 60_000;
const RESET_TTL_MS = 30 * 60_000;
export const DEFAULT_IDLE_MINUTES = 30;
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
const STAFF_INCLUDE = { userRoles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } as const;

interface Meta {
  ip?: string;
  userAgent?: string;
}

type StaffWithRoles = User & { userRoles: { role: { code: string; permissions: { permission: { code: string } }[] } }[] };

export type VerifyResult =
  | ({ status: 'AUTHENTICATED'; profile: Record<string, unknown> } & IssuedTokens)
  | { status: 'REGISTRATION_REQUIRED'; registrationToken: string; mobile: string };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly sequences: SequenceService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly mail: MailService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private mobileOrThrow(input: string) {
    const mobile = normaliseMobile(input);
    if (!mobile) throw new AppException('INVALID_MOBILE', 'Enter a valid 10-digit mobile number');
    return mobile;
  }

  private async findStaff(tenantId: string, mobile: string): Promise<StaffWithRoles | null> {
    const include = { userRoles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } };
    return (
      (await this.prisma.user.findFirst({ where: { tenantId, mobile, deletedAt: null }, include })) ??
      (await this.prisma.user.findFirst({ where: { tenantId: null, mobile, deletedAt: null }, include }))
    );
  }

  private assertCustomerCanLogin(c: Customer) {
    if (c.status === 'BLOCKED') {
      throw new AppException('CUSTOMER_BLOCKED', 'Your account has been blocked. Please contact the store for help.', HttpStatus.FORBIDDEN);
    }
    if (c.status === 'INACTIVE' || c.status === 'DELETED' || c.deletedAt) {
      throw new AppException('CUSTOMER_INACTIVE', 'Your account is not active. Please contact the store for help.', HttpStatus.FORBIDDEN);
    }
  }

  async sendOtp(tenant: { id: string; name: string }, audience: AuthAudience, rawMobile: string, meta: Meta) {
    const mobile = this.mobileOrThrow(rawMobile);
    if (audience === 'CUSTOMER') {
      const customer = await this.prisma.customer.findUnique({ where: { tenantId_mobile: { tenantId: tenant.id, mobile } } });
      if (customer) this.assertCustomerCanLogin(customer);
      const result = await this.otp.issue({ audience, tenantId: tenant.id, mobile }, { ip: meta.ip, brand: tenant.name, deliver: true });
      return { ...result, isRegistered: !!customer };
    }
    // Staff: never reveal whether a mobile belongs to a user.
    const user = await this.findStaff(tenant.id, mobile);
    const deliver = !!user && user.status === 'ACTIVE';
    const result = await this.otp.issue({ audience, tenantId: user?.tenantId ?? tenant.id, mobile }, { ip: meta.ip, brand: tenant.name, deliver });
    return { ...result, isRegistered: true };
  }

  async verifyOtp(tenant: { id: string }, audience: AuthAudience, rawMobile: string, code: string, meta: Meta): Promise<VerifyResult> {
    const mobile = this.mobileOrThrow(rawMobile);

    if (audience === 'STAFF') {
      const user = await this.findStaff(tenant.id, mobile);
      await this.otp.verify({ audience, tenantId: user?.tenantId ?? tenant.id, mobile }, code);
      if (!user) throw new AppException('OTP_INVALID', 'Incorrect OTP.', HttpStatus.BAD_REQUEST);
      if (user.status !== 'ACTIVE') throw new AppException('USER_BLOCKED', 'Your account is not active.', HttpStatus.FORBIDDEN);
      await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      const tokens = await this.tokens.createSession({ audience, userId: user.id }, this.staffPayload(user), meta);
      await this.audit.record(null, {
        tenantId: user.tenantId ?? tenant.id,
        actor: { type: 'staff', id: user.id, name: user.name },
        action: 'STAFF_LOGIN',
        entityType: 'User',
        entityId: user.id,
      });
      return { status: 'AUTHENTICATED', ...tokens, profile: await this.staffProfileWithSettings(user) };
    }

    await this.otp.verify({ audience, tenantId: tenant.id, mobile }, code);
    const customer = await this.prisma.customer.findUnique({ where: { tenantId_mobile: { tenantId: tenant.id, mobile } } });
    if (!customer) {
      return { status: 'REGISTRATION_REQUIRED', mobile, registrationToken: await this.tokens.signRegistration({ tenantId: tenant.id, mobile }) };
    }
    this.assertCustomerCanLogin(customer);
    await this.prisma.customer.update({ where: { id: customer.id }, data: { lastLoginAt: new Date() } });
    const tokens = await this.tokens.createSession({ audience, customerId: customer.id }, this.customerPayload(customer), meta);
    return { status: 'AUTHENTICATED', ...tokens, profile: this.customerProfile(customer) };
  }

  async register(dto: RegisterDto, meta: Meta) {
    const { tenantId, mobile } = await this.tokens.verifyRegistration(dto.registrationToken);
    const branch = dto.branchCode
      ? await this.prisma.branch.findFirst({ where: { tenantId, code: dto.branchCode, status: 'ACTIVE', deletedAt: null } })
      : null;

    const customer = await this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.customer.findUnique({ where: { tenantId_mobile: { tenantId, mobile } } });
      if (existing) throw AppException.conflict('CUSTOMER_EXISTS', 'An account already exists for this mobile number. Please sign in.');
      const created = await tx.customer.create({
        data: {
          tenantId,
          branchId: branch?.id,
          customerCode: await this.sequences.next(tx, tenantId, 'CUSTOMER'),
          fullName: dto.fullName,
          mobile,
          email: dto.email?.toLowerCase(),
          pincode: dto.pincode,
          notificationPreference: { create: {} },
        },
      });
      await this.audit.record(tx, {
        tenantId,
        actor: { type: 'customer', id: created.id, name: created.fullName },
        action: 'CUSTOMER_REGISTERED',
        entityType: 'Customer',
        entityId: created.id,
        newValue: { customerCode: created.customerCode, branchId: created.branchId },
      });
      await this.notifications.notify(tx, {
        tenantId,
        customerId: created.id,
        type: 'ANNOUNCEMENT',
        title: 'Welcome to your gold savings',
        body: 'Your account is ready. Explore our savings schemes and start building towards your next jewellery purchase.',
        dedupeKey: 'welcome',
      });
      return created;
    });

    const tokens = await this.tokens.createSession({ audience: 'CUSTOMER', customerId: customer.id }, this.customerPayload(customer), meta);
    return { status: 'AUTHENTICATED' as const, ...tokens, profile: this.customerProfile(customer) };
  }

  // ─── Password sign-in (admin console) ────────────────────────────────────

  private async findStaffByIdentifier(tenantId: string, identifier: string) {
    const where = identifier.includes('@') ? { email: identifier } : { username: identifier };
    return (
      (await this.prisma.user.findFirst({ where: { tenantId, deletedAt: null, ...where }, include: STAFF_INCLUDE })) ??
      (await this.prisma.user.findFirst({ where: { tenantId: null, deletedAt: null, ...where }, include: STAFF_INCLUDE }))
    );
  }

  async passwordLogin(tenant: { id: string }, dto: PasswordLoginDto, meta: Meta) {
    const invalid = () => new AppException('INVALID_CREDENTIALS', 'Incorrect email or password.', HttpStatus.UNAUTHORIZED);
    const user = await this.findStaffByIdentifier(tenant.id, dto.identifier);
    if (!user?.passwordHash) {
      await verifyPassword(dto.password, await dummyHash()); // equalise timing
      throw invalid();
    }
    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      throw new AppException('ACCOUNT_LOCKED', 'Too many failed attempts. Try again later or reset your password.', HttpStatus.TOO_MANY_REQUESTS, [], {
        retryAfter: Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 1000),
      });
    }
    const auditTenant = user.tenantId ?? tenant.id;
    if (!(await verifyPassword(dto.password, user.passwordHash))) {
      const attempts = user.failedLoginAttempts + 1;
      const lock = attempts >= MAX_FAILED_LOGINS;
      await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: lock ? 0 : attempts, lockedUntil: lock ? new Date(now.getTime() + LOCKOUT_MS) : null } });
      await this.audit.record(null, {
        tenantId: auditTenant, actor: { type: 'staff', id: user.id, name: user.name }, action: lock ? 'STAFF_ACCOUNT_LOCKED' : 'STAFF_LOGIN_FAILED', entityType: 'User', entityId: user.id,
        newValue: { attempts, ip: meta.ip },
      });
      throw invalid();
    }
    if (user.status !== 'ACTIVE') throw new AppException('USER_BLOCKED', 'Your account is not active.', HttpStatus.FORBIDDEN);

    await this.prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: now } });
    const ttl = dto.rememberMe ? undefined : SHORT_SESSION_MS;
    const tokens = await this.tokens.createSession({ audience: 'STAFF', userId: user.id }, this.staffPayload(user), meta, undefined, ttl);
    await this.audit.record(null, { tenantId: auditTenant, actor: { type: 'staff', id: user.id, name: user.name }, action: 'STAFF_LOGIN', entityType: 'User', entityId: user.id, newValue: { method: 'password', rememberMe: !!dto.rememberMe } });
    return { status: 'AUTHENTICATED' as const, ...tokens, profile: await this.staffProfileWithSettings(user) };
  }

  async forgotPassword(tenant: { id: string; name: string }, email: string) {
    const user = await this.findStaffByIdentifier(tenant.id, email);
    if (!user || user.status !== 'ACTIVE' || !user.email) return;
    const token = randomBytes(32).toString('base64url');
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordResetHash: sha256(token), passwordResetExpiresAt: new Date(Date.now() + RESET_TTL_MS) } });
    await this.audit.record(null, { tenantId: user.tenantId ?? tenant.id, actor: { type: 'staff', id: user.id, name: user.name }, action: 'PASSWORD_RESET_REQUESTED', entityType: 'User', entityId: user.id });
    const link = `${this.config.appPublicUrl.replace(/\/$/, '')}/admin/reset-password?token=${token}`;
    const delivered = await this.mail.send({
      to: user.email,
      subject: `${tenant.name}: reset your console password`,
      text: `Hello ${user.name},\n\nUse this link within 30 minutes to set a new password:\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
    });
    // Preserve the same public response for unknown addresses and delivery failures.
    if (!delivered) await this.audit.record(null, { tenantId: user.tenantId ?? tenant.id, actor: { type: 'system' }, action: 'PASSWORD_RESET_DELIVERY_FAILED', entityType: 'User', entityId: user.id });
  }

  async resetPassword(token: string, password: string) {
    const user = await this.prisma.user.findFirst({ where: { passwordResetHash: sha256(token), passwordResetExpiresAt: { gt: new Date() }, deletedAt: null } });
    if (!user) throw new AppException('RESET_TOKEN_INVALID', 'This reset link is invalid or has expired. Request a new one.', HttpStatus.BAD_REQUEST);
    await this.prisma.runInTransaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(password), passwordChangedAt: new Date(), passwordResetHash: null, passwordResetExpiresAt: null, failedLoginAttempts: 0, lockedUntil: null },
      });
      await this.audit.record(tx, { tenantId: user.tenantId, actor: { type: 'staff', id: user.id, name: user.name }, action: 'PASSWORD_RESET', entityType: 'User', entityId: user.id });
    });
    await this.tokens.revokeAllFor({ userId: user.id });
  }

  async changePassword(actor: StaffActor | undefined, dto: ChangePasswordDto) {
    if (!actor) throw new AppException('UNAUTHENTICATED', 'Please sign in to continue', HttpStatus.UNAUTHORIZED);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.id } });
    if (user.passwordHash && !(await verifyPassword(dto.currentPassword ?? '', user.passwordHash))) {
      throw new AppException('INVALID_CREDENTIALS', 'Your current password is incorrect.', HttpStatus.BAD_REQUEST, [{ field: 'currentPassword', messages: ['Incorrect password'] }]);
    }
    await this.prisma.runInTransaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(dto.newPassword), passwordChangedAt: new Date() } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'PASSWORD_CHANGED', entityType: 'User', entityId: user.id });
    });
  }

  /** Minutes of inactivity after which a console session ends (tenant setting). */
  async idleMinutes(tenantId: string | null) {
    if (!tenantId) return DEFAULT_IDLE_MINUTES;
    const s = await this.prisma.appSetting.findUnique({ where: { tenantId_key: { tenantId, key: 'admin_idle_timeout_minutes' } } });
    const v = Number(s?.value);
    return Number.isInteger(v) && v >= 5 && v <= 720 ? v : DEFAULT_IDLE_MINUTES;
  }

  private async staffProfileWithSettings(u: StaffWithRoles) {
    return { ...this.staffProfile(u), hasPassword: !!u.passwordHash, idleTimeoutMinutes: await this.idleMinutes(u.tenantId) };
  }

  async refresh(audience: AuthAudience, refreshToken: string | undefined, meta: Meta) {
    if (!refreshToken) throw new AppException('SESSION_EXPIRED', 'Please sign in again.', HttpStatus.UNAUTHORIZED);
    const session = await this.tokens.consumeRefresh(refreshToken);
    if (session.audience !== audience) throw new AppException('SESSION_EXPIRED', 'Please sign in again.', HttpStatus.UNAUTHORIZED);

    if (session.customerId) {
      const customer = await this.prisma.customer.findUniqueOrThrow({ where: { id: session.customerId } });
      this.assertCustomerCanLogin(customer);
      const tokens = await this.tokens.createSession({ audience, customerId: customer.id }, this.customerPayload(customer), meta, session.familyId);
      return { ...tokens, profile: this.customerProfile(customer) };
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: session.userId! }, include: STAFF_INCLUDE });
    if (user.status !== 'ACTIVE' || user.deletedAt) throw new AppException('USER_BLOCKED', 'Your account is not active.', HttpStatus.FORBIDDEN);
    // Server-side inactivity limit: a session row is created on every refresh, so its age is the time since the
    // last refresh. Allow one access-token lifetime of slack on top of the configured idle period.
    const idleMs = ((await this.idleMinutes(user.tenantId)) + this.accessTtlMinutes()) * 60_000;
    if (Date.now() - session.createdAt.getTime() > idleMs) {
      // consumeRefresh has already revoked this session; the family ends here.
      throw new AppException('SESSION_IDLE', 'You were signed out after a period of inactivity.', HttpStatus.UNAUTHORIZED);
    }
    // Keep the original session length ("remember me" or not) across rotations.
    const ttl = session.expiresAt.getTime() - session.createdAt.getTime();
    const tokens = await this.tokens.createSession({ audience, userId: user.id }, this.staffPayload(user), meta, session.familyId, ttl);
    return { ...tokens, profile: await this.staffProfileWithSettings(user) };
  }

  private accessTtlMinutes() {
    const m = /^(\d+)([smhd])$/.exec(this.config.jwt.accessTtl);
    if (!m) return 15;
    return Math.ceil(Number(m[1]) * { s: 1 / 60, m: 1, h: 60, d: 1440 }[m[2] as 's' | 'm' | 'h' | 'd']);
  }

  logout(refreshToken: string | undefined) {
    return this.tokens.revoke(refreshToken);
  }

  private customerPayload(c: Customer): AccessTokenPayload {
    return { sub: c.id, typ: 'customer', tid: c.tenantId, bid: c.branchId, name: c.fullName, mobile: c.mobile };
  }

  private customerProfile(c: Customer) {
    return { type: 'customer', id: c.id, fullName: c.fullName, mobile: c.mobile, email: c.email, pincode: c.pincode, customerCode: c.customerCode, photoUrl: c.photoUrl };
  }

  private staffPayload(u: StaffWithRoles): AccessTokenPayload {
    const roles = u.userRoles.map((ur) => ur.role.code);
    const perms = [...new Set(u.userRoles.flatMap((ur) => ur.role.permissions.map((p) => p.permission.code)))];
    return { sub: u.id, typ: 'staff', tid: u.tenantId, bid: u.branchId, name: u.name, roles, perms };
  }

  private staffProfile(u: StaffWithRoles) {
    const p = this.staffPayload(u);
    return { type: 'staff', id: u.id, name: u.name, mobile: u.mobile, email: u.email, tenantId: u.tenantId, branchId: u.branchId, roles: p.roles, permissions: p.perms };
  }
}
