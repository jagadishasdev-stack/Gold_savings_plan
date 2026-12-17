import { Body, Controller, Delete, Get, Module, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Prisma, UserStatus } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { CurrentActor, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { paginate, PaginationQueryDto, skipTake } from '../../common/dto/pagination.dto';
import { normaliseMobile } from '../../common/utils/mask';
import { hashPassword, PASSWORD_MESSAGE, PASSWORD_RULE } from '../../common/utils/password';
import { PERMISSION_GROUPS, PERMISSIONS } from '../../common/rbac';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { AuthModule } from '../auth/auth.module';
import { TokenService } from '../auth/token.service';
import { RbacSyncService } from './rbac-sync.service';

const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() || undefined : value);
const USERNAME = /^[a-z0-9][a-z0-9._-]{2,59}$/;
const ROLE_CODE = /^[A-Z][A-Z0-9_]{1,39}$/;

class CreateUserDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(160) name: string;
  @ApiProperty() @Matches(/^(\+?91)?[6-9]\d{9}$/, { message: 'Enter a valid 10-digit mobile number' }) mobile: string;
  @ApiPropertyOptional() @IsOptional() @Transform(lower) @IsEmail() @MaxLength(160) email?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(lower) @Matches(USERNAME, { message: 'Use 3–60 lowercase letters, digits, dots, dashes or underscores' }) username?: string;
  @ApiPropertyOptional({ description: 'Initial console password. Leave empty for OTP-only sign-in.' })
  @IsOptional()
  @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE })
  password?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiProperty({ isArray: true, description: 'Role codes (built-in or custom)' }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @Matches(ROLE_CODE, { each: true }) roles: string[];
}

class UpdateUserDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(160) name?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(lower) @IsEmail() @MaxLength(160) email?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(lower) @Matches(USERNAME) username?: string;
  @ApiPropertyOptional({ description: 'Set a new console password for this user' }) @IsOptional() @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE }) password?: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsUUID() branchId?: string | null;
  @ApiPropertyOptional({ enum: UserStatus }) @IsOptional() @IsEnum(UserStatus) status?: UserStatus;
  @ApiPropertyOptional({ isArray: true }) @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @Matches(ROLE_CODE, { each: true }) roles?: string[];
}

class CreateAdminDto extends PickType(CreateUserDto, ['name', 'mobile', 'password'] as const) {
  @ApiProperty() @Transform(lower) @IsEmail() @MaxLength(160) email: string;
}

class RoleDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(80) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) description?: string;
  @ApiPropertyOptional({ description: 'Lower = more privileged. Must be below (greater than) your own rank.' }) @IsOptional() @IsInt() @Min(1) @Max(99) rank?: number;
  @ApiProperty({ isArray: true }) @IsArray() @ArrayMaxSize(100) @IsString({ each: true }) permissions: string[];
}

class UpdateRoleDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(80) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(99) rank?: number;
  @ApiPropertyOptional({ isArray: true }) @IsOptional() @IsArray() @ArrayMaxSize(100) @IsString({ each: true }) permissions?: string[];
}

const USER_INCLUDE = { branch: { select: { id: true, name: true } }, userRoles: { include: { role: { select: { code: true, name: true, rank: true } } } } } satisfies Prisma.UserInclude;
const SECRET_FIELDS = ['passwordHash', 'passwordResetHash', 'passwordResetExpiresAt'] as const;

@ApiTags('Users & roles')
@ApiBearerAuth()
@Controller()
export class UsersController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly tokens: TokenService) {}

  private async actorRank(actor: StaffActor) {
    const roles = await this.prisma.role.findMany({ where: { code: { in: actor.roles } }, select: { rank: true } });
    return Math.min(...roles.map((r) => r.rank), 1000);
  }

  /** Built-in roles plus this tenant's custom roles. */
  private roleScope(actor: StaffActor): Prisma.RoleWhereInput {
    return { OR: [{ tenantId: null }, { tenantId: actor.tenantId }] };
  }

  /** Users may only grant roles strictly below their own rank. */
  private async assertAssignable(actor: StaffActor, codes: string[]) {
    if (codes.includes('SUPER_ADMIN') || codes.includes('CUSTOMER')) throw AppException.forbidden('This role cannot be assigned here');
    const rank = await this.actorRank(actor);
    const roles = await this.prisma.role.findMany({ where: { code: { in: codes }, ...this.roleScope(actor) } });
    if (roles.length !== new Set(codes).size) throw new AppException('INVALID_ROLE', 'Unknown role');
    if (roles.some((r) => r.rank <= rank)) throw AppException.forbidden('You cannot assign a role equal to or above your own');
    return roles;
  }

  /** Never return password material. */
  private view(u: Prisma.UserGetPayload<{ include: typeof USER_INCLUDE }>) {
    const safe: Record<string, unknown> = { ...u, roles: u.userRoles.map((ur) => ur.role), userRoles: undefined, hasPassword: !!u.passwordHash };
    for (const f of SECRET_FIELDS) delete safe[f];
    return safe;
  }

  private async assertUniqueLogin(tenantId: string, dto: { email?: string; username?: string }, exceptId?: string) {
    const clash = await this.prisma.user.findFirst({
      where: { tenantId, deletedAt: null, id: exceptId ? { not: exceptId } : undefined, OR: [...(dto.email ? [{ email: dto.email }] : []), ...(dto.username ? [{ username: dto.username }] : [])] },
    });
    if (clash && (dto.email || dto.username)) throw AppException.conflict('LOGIN_TAKEN', 'Another user already has this email or username');
  }

  // ─── Roles & permissions ─────────────────────────────────────────────────

  @Get('permissions')
  @RequirePermissions(PERMISSIONS.ROLES_READ)
  permissions() {
    return PERMISSION_GROUPS;
  }

  @Get('roles')
  @RequirePermissions(PERMISSIONS.ROLES_READ)
  async roles(@CurrentActor() actor: StaffActor) {
    const rank = await this.actorRank(actor);
    const roles = await this.prisma.role.findMany({
      where: this.roleScope(actor),
      orderBy: { rank: 'asc' },
      include: { permissions: { include: { permission: true } }, _count: { select: { userRoles: true } } },
    });
    return roles.map(({ _count, ...r }) => ({
      ...r,
      permissions: r.permissions.map((p) => p.permission.code).sort(),
      users: _count.userRoles,
      custom: !!r.tenantId,
      assignable: r.rank > rank && r.code !== 'CUSTOMER' && r.code !== 'SUPER_ADMIN',
    }));
  }

  private async resolvePermissions(actor: StaffActor, codes: string[]) {
    const unique = [...new Set(codes)];
    // You cannot hand out a permission you do not hold yourself.
    const missing = unique.filter((c) => !actor.permissions.includes(c));
    if (missing.length) throw AppException.forbidden(`You cannot grant permissions you do not have: ${missing.join(', ')}`);
    const perms = await this.prisma.permission.findMany({ where: { code: { in: unique } } });
    if (perms.length !== unique.length) throw new AppException('INVALID_PERMISSION', 'Unknown permission');
    return perms;
  }

  @Post('roles')
  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  @ResponseMessage('Role created')
  async createRole(@CurrentActor() actor: StaffActor, @Body() dto: RoleDto) {
    const rank = await this.actorRank(actor);
    const roleRank = dto.rank ?? Math.min(rank + 5, 99);
    if (roleRank <= rank) throw AppException.forbidden('A custom role must rank below your own role');
    const perms = await this.resolvePermissions(actor, dto.permissions);
    const code = `C_${dto.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'ROLE'}_${randomBytes(3).toString('hex').toUpperCase()}`;
    return this.prisma.runInTransaction(async (tx) => {
      const role = await tx.role.create({
        data: { tenantId: actor.tenantId, code, name: dto.name, description: dto.description, rank: roleRank, isSystem: false, permissions: { create: perms.map((p) => ({ permissionId: p.id })) } },
      });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'ROLE_CREATED', entityType: 'Role', entityId: role.id, newValue: { ...role, permissions: dto.permissions } });
      return role;
    });
  }

  @Patch('roles/:id')
  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  @ResponseMessage('Role updated')
  async updateRole(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoleDto) {
    const before = await this.prisma.role.findFirst({ where: { id, tenantId: actor.tenantId }, include: { permissions: { include: { permission: true } } } });
    if (!before) throw AppException.forbidden('Built-in roles cannot be edited; create a custom role instead');
    const rank = await this.actorRank(actor);
    if (before.rank <= rank || (dto.rank !== undefined && dto.rank <= rank)) throw AppException.forbidden('You cannot edit a role equal to or above your own');
    const perms = dto.permissions ? await this.resolvePermissions(actor, dto.permissions) : null;
    const role = await this.prisma.runInTransaction(async (tx) => {
      const r = await tx.role.update({
        where: { id },
        data: { name: dto.name, description: dto.description, rank: dto.rank, ...(perms && { permissions: { deleteMany: {}, create: perms.map((p) => ({ permissionId: p.id })) } }) },
      });
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: 'ROLE_UPDATED', entityType: 'Role', entityId: id,
        oldValue: { name: before.name, rank: before.rank, permissions: before.permissions.map((p) => p.permission.code) }, newValue: dto,
      });
      return r;
    });
    // Holders get the new permissions on their next token refresh (≤ access-token lifetime).
    return role;
  }

  @Delete('roles/:id')
  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  @ResponseMessage('Role deleted')
  async deleteRole(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    const role = await this.prisma.role.findFirst({ where: { id, tenantId: actor.tenantId }, include: { _count: { select: { userRoles: true } } } });
    if (!role) throw AppException.forbidden('Built-in roles cannot be deleted');
    if (role._count.userRoles) throw AppException.conflict('ROLE_IN_USE', `Remove this role from ${role._count.userRoles} user(s) first`);
    await this.prisma.runInTransaction(async (tx) => {
      await tx.role.delete({ where: { id } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'ROLE_DELETED', entityType: 'Role', entityId: id, oldValue: { code: role.code, name: role.name } });
    });
    return null;
  }

  // ─── Users ───────────────────────────────────────────────────────────────

  @Post('users/admins')
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  @ResponseMessage('Admin created. They can sign in with their mobile number and OTP.')
  async createAdmin(@CurrentActor() actor: StaffActor, @Body() dto: CreateAdminDto) {
    // Explicit store-admin creation is the only exception to the rank rule.
    // Never accept a role, branch or tenant from this request.
    if (actor.branchId || !actor.roles.some((r) => r === 'TENANT_ADMIN' || r === 'SUPER_ADMIN')) {
      throw AppException.forbidden('Only a store admin can create another store admin');
    }
    const role = await this.prisma.role.findUniqueOrThrow({ where: { code: 'TENANT_ADMIN' } });
    return this.createAccount(actor, { ...dto, roles: ['TENANT_ADMIN'] }, [role]);
  }

  @Get('users')
  @RequirePermissions(PERMISSIONS.USERS_READ)
  async list(@CurrentActor() actor: StaffActor, @Query() q: PaginationQueryDto) {
    const where: Prisma.UserWhereInput = {
      tenantId: actor.tenantId,
      deletedAt: null,
      ...(actor.branchId && { branchId: actor.branchId }),
      ...(q.search && { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { mobile: { contains: q.search } }, { email: { contains: q.search, mode: 'insensitive' } }, { username: { contains: q.search.toLowerCase() } }] }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({ where, include: USER_INCLUDE, orderBy: { name: 'asc' }, ...skipTake(q) }),
      this.prisma.user.count({ where }),
    ]);
    return paginate(items.map((u) => this.view(u)), total, q);
  }

  @Post('users')
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  @ResponseMessage('User created')
  async create(@CurrentActor() actor: StaffActor, @Body() dto: CreateUserDto) {
    const roles = await this.assertAssignable(actor, dto.roles);
    return this.createAccount(actor, dto, roles);
  }

  private async createAccount(actor: StaffActor, dto: CreateUserDto, roles: { id: string }[]) {
    const mobile = normaliseMobile(dto.mobile);
    if (!mobile) throw new AppException('INVALID_MOBILE', 'Enter a valid mobile number');
    if (await this.prisma.user.count({ where: { tenantId: actor.tenantId, mobile } })) {
      throw AppException.conflict('MOBILE_TAKEN', 'Another user in this store already has this mobile number');
    }
    const branchId = actor.branchId ?? dto.branchId ?? null;
    if (branchId && !(await this.prisma.branch.count({ where: { id: branchId, tenantId: actor.tenantId } }))) throw AppException.notFound('Branch');
    await this.assertUniqueLogin(actor.tenantId, dto);
    const passwordHash = dto.password ? await hashPassword(dto.password) : null;
    return this.prisma.runInTransaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          tenantId: actor.tenantId, branchId, name: dto.name, mobile, email: dto.email, username: dto.username,
          passwordHash, passwordChangedAt: passwordHash ? new Date() : null,
          userRoles: { create: roles.map((r) => ({ roleId: r.id })) },
        },
        include: USER_INCLUDE,
      });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'USER_CREATED', entityType: 'User', entityId: user.id, newValue: { ...this.view(user), roles: dto.roles } });
      return this.view(user);
    });
  }

  @Patch('users/:id')
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  @ResponseMessage('User updated')
  async update(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    if (id === actor.id && (dto.roles || dto.status)) throw AppException.forbidden('You cannot change your own roles or status');
    if (id === actor.id && dto.password) throw AppException.forbidden('Use "Change password" to change your own password');
    const before = await this.prisma.user.findFirst({ where: { id, tenantId: actor.tenantId, deletedAt: null, ...(actor.branchId && { branchId: actor.branchId }) }, include: USER_INCLUDE });
    if (!before) throw AppException.notFound('User');
    const rank = await this.actorRank(actor);
    if (before.userRoles.some((ur) => ur.role.rank <= rank)) throw AppException.forbidden('You cannot modify a user with an equal or higher role');
    const roles = dto.roles ? await this.assertAssignable(actor, dto.roles) : null;
    await this.assertUniqueLogin(actor.tenantId, dto, id);
    const passwordHash = dto.password ? await hashPassword(dto.password) : undefined;
    const updated = await this.prisma.runInTransaction(async (tx) => {
      const u = await tx.user.update({
        where: { id },
        data: {
          name: dto.name,
          email: dto.email,
          username: dto.username,
          status: dto.status,
          ...(passwordHash && { passwordHash, passwordChangedAt: new Date(), failedLoginAttempts: 0, lockedUntil: null }),
          ...(dto.branchId !== undefined && !actor.branchId && { branchId: dto.branchId }),
          ...(roles && { userRoles: { deleteMany: {}, create: roles.map((r) => ({ roleId: r.id })) } }),
        },
        include: USER_INCLUDE,
      });
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: passwordHash ? 'USER_PASSWORD_SET' : 'USER_UPDATED', entityType: 'User', entityId: id,
        oldValue: this.view(before), newValue: this.view(u),
      });
      return u;
    });
    if ((dto.status && dto.status !== 'ACTIVE') || passwordHash) await this.tokens.revokeAllFor({ userId: id });
    return this.view(updated);
  }

  @Post('users/:id/unlock')
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  @ResponseMessage('Account unlocked')
  async unlock(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    const r = await this.prisma.user.updateMany({ where: { id, tenantId: actor.tenantId, deletedAt: null }, data: { failedLoginAttempts: 0, lockedUntil: null } });
    if (!r.count) throw AppException.notFound('User');
    await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'USER_UNLOCKED', entityType: 'User', entityId: id });
    return null;
  }
}

@Module({ imports: [AuthModule], controllers: [UsersController], providers: [RbacSyncService] })
export class UsersModule {}
