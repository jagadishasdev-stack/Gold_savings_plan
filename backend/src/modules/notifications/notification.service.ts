import { Injectable, Logger } from '@nestjs/common';
import { NotificationType, Prisma } from '@prisma/client';
import { Db, PrismaService } from '../../prisma/prisma.service';

export interface NotifyInput {
  tenantId: string;
  customerId: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  /** Prevents duplicates for scheduled notifications. */
  dedupeKey?: string;
}

// Transactional messages are always delivered in-app; marketing respects preferences.
export const PREFERENCE_FOR: Partial<Record<NotificationType, keyof Prisma.NotificationPreferenceSelect>> = {
  PAYMENT_REMINDER: 'paymentReminders',
  SCHEME_UPDATE: 'schemeUpdates',
  MATURITY_REMINDER: 'maturityReminders',
  OFFER: 'offers',
  ANNOUNCEMENT: 'announcements',
  GOLD_RATE: 'goldRateUpdates',
};

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Called inside the same transaction as paged campaign/broadcast insertion. */
  async queueBatch(db: Db, tenantId: string, dedupeKey: string, customerIds: string[]) {
    const channels = [
      ...(process.env.PUSH_ENABLED === 'true' ? [{ channel: 'PUSH', preference: 'pushEnabled' }] : []),
      ...(process.env.WHATSAPP_ENABLED === 'true' ? [{ channel: 'WHATSAPP', preference: 'whatsappEnabled' }] : []),
    ];
    for (const { channel, preference } of channels) {
      const rows = await db.notification.findMany({ where: { tenantId, dedupeKey, customerId: { in: customerIds }, customer: { status: 'ACTIVE', notificationPreference: { [preference]: true } } }, select: { id: true } });
      if (rows.length) await db.notificationDelivery.createMany({ data: rows.map(row => ({ notificationId: row.id, channel })), skipDuplicates: true });
    }
  }

  async notify(db: Db | null, input: NotifyInput): Promise<boolean> {
    const client = db ?? this.prisma;
    const prefKey = PREFERENCE_FOR[input.type];
    if (prefKey) {
      const pref = await client.notificationPreference.findUnique({ where: { customerId: input.customerId } });
      if (pref && (pref as any)[prefKey] === false) return false;
    }
    if (input.dedupeKey) {
      const exists = await client.notification.findUnique({
        where: { customerId_dedupeKey: { customerId: input.customerId, dedupeKey: input.dedupeKey } },
        select: { id: true },
      });
      if (exists) return false;
    }
    const pref = await client.notificationPreference.findUnique({ where: { customerId: input.customerId } });
    const channels = [ ...(pref?.pushEnabled && process.env.PUSH_ENABLED === 'true' ? ['PUSH'] : []), ...(pref?.whatsappEnabled && process.env.WHATSAPP_ENABLED === 'true' ? ['WHATSAPP'] : []) ];
    await client.notification.create({
      data: {
        tenantId: input.tenantId,
        customerId: input.customerId,
        type: input.type,
        title: input.title,
        body: input.body,
        data: (input.data ?? {}) as Prisma.InputJsonValue,
        dedupeKey: input.dedupeKey,
        deliveries: { create: channels.map(channel => ({ channel })) },
      },
    });
    // Hook point for SMS / WhatsApp / push providers (dispatched out-of-band).
    this.logger.debug({ notification: input.type, customerId: input.customerId });
    return true;
  }
}
