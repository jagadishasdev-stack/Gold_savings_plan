import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Db, PrismaService } from '../../prisma/prisma.service';
import { RequestContext } from '../../common/context/request-context';

export type AuditActor =
  | { type: 'staff' | 'customer'; id: string; name: string }
  | { type: 'system' }
  | { type: 'webhook'; provider: string };

export interface AuditEntry {
  tenantId: string | null;
  actor: AuditActor;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldValue?: unknown;
  newValue?: unknown;
}

const REDACT = new Set(['codeHash', 'tokenHash', 'refreshToken', 'accessToken', 'otp', 'signature', 'password', 'passwordHash', 'passwordResetHash', 'currentPassword', 'newPassword']);

/** JSON-safe copy of a value (Decimal → string, Date → ISO) with secrets removed. */
function snapshot(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(
    JSON.stringify(value, (key, v) => {
      if (REDACT.has(key)) return '[redacted]';
      if (typeof v === 'bigint') return v.toString();
      return v;
    }),
  );
}

/**
 * Immutable audit trail (DB trigger forbids UPDATE/DELETE). Always pass the
 * surrounding transaction so the audit row commits atomically with the change.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(db: Db | null, entry: AuditEntry) {
    const meta = RequestContext.get();
    const actor = entry.actor;
    const actorType = actor.type === 'staff' ? 'USER' : actor.type === 'customer' ? 'CUSTOMER' : actor.type === 'webhook' ? 'WEBHOOK' : 'SYSTEM';
    const data: Prisma.AuditLogUncheckedCreateInput = {
      tenantId: entry.tenantId,
      actorType,
      actorId: 'id' in actor ? actor.id : null,
      actorName: 'name' in actor ? actor.name : actor.type === 'webhook' ? actor.provider : 'system',
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      oldValue: snapshot(entry.oldValue),
      newValue: snapshot(entry.newValue),
      ip: meta?.ip ?? null,
      userAgent: meta?.userAgent ?? null,
      requestId: meta?.requestId ?? null,
    };
    await (db ?? this.prisma).auditLog.create({ data });
    this.logger.log({ audit: entry.action, entityType: entry.entityType, entityId: entry.entityId, requestId: meta?.requestId });
  }
}
