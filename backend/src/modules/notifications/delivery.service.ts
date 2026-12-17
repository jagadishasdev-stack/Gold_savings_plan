import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import axios from 'axios';
import { PREFERENCE_FOR } from './notification.service';
import { PrismaService } from '../../prisma/prisma.service';

/** Durable outbox. At-least-once delivery; notifications remain available in-app. */
@Injectable()
export class DeliveryService {
  private readonly logger = new Logger(DeliveryService.name);
  private running = false;
  constructor(private readonly prisma: PrismaService) {}

  @Interval(15000)
  async tick() {
    if (this.running || process.env.NODE_ENV === 'test') return;
    this.running = true;
    try {
      await this.prisma.notificationDelivery.updateMany({ where: { status: 'PROCESSING', lockedAt: { lt: new Date(Date.now() - 300000) } }, data: { status: 'QUEUED' } });
      for (let i = 0; i < 50; i++) {
        const claim = await this.prisma.$queryRaw<{ id: string }[]>`
          UPDATE notification_deliveries SET status = 'PROCESSING', locked_at = now(), attempts = attempts + 1
          WHERE id = (SELECT id FROM notification_deliveries WHERE status = 'QUEUED' AND available_at <= now() ORDER BY available_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id`;
        if (!claim[0]) break;
        await this.deliver(claim[0].id);
      }
    } catch { this.logger.error('Notification worker failed; queued messages will retry'); }
    finally { this.running = false; }
  }

  async deliver(id: string) {
    const job = await this.prisma.notificationDelivery.findUniqueOrThrow({ where: { id }, include: { notification: { include: { customer: { include: { notificationPreference: true, devices: true } } } } } });
    const n = job.notification;
    const customer = n.customer;
    const pref = customer.notificationPreference;
    try {
      const topic = PREFERENCE_FOR[n.type];
      if ((topic && pref && (pref as Record<string, unknown>)[topic] === false) || customer.status !== 'ACTIVE' || (job.channel === 'PUSH' ? !pref?.pushEnabled : !pref?.whatsappEnabled)) {
        await this.prisma.notificationDelivery.update({ where: { id }, data: { status: 'SKIPPED', lastError: 'Recipient opted out or inactive' } }); return;
      }
      if (job.channel === 'PUSH') {
        if (process.env.PUSH_ENABLED !== 'true') throw new Error('CHANNEL_DISABLED');
        const tokens = customer.devices.filter(d => d.platform === 'EXPO').map(d => d.token);
        if (!tokens.length) { await this.prisma.notificationDelivery.update({ where: { id }, data: { status: 'SKIPPED', lastError: 'No registered device' } }); return; }
        const data = n.data as Record<string, unknown> | null;
        const link = typeof data?.link === 'string' && /^\/(?!\/)/.test(data.link) ? data.link : '/notifications';
        const res = await axios.post('https://exp.host/--/api/v2/push/send', tokens.map(to => ({ to, title: n.title, body: n.body, data: { notificationId: n.id, link }, sound: 'default' })), {
          timeout: 15000, headers: { ...(process.env.EXPO_ACCESS_TOKEN && { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` }) },
        });
        const tickets = res.data.data;
        if (!Array.isArray(tickets) || tickets.length !== tokens.length) throw new Error('PUSH_REJECTED');
        for (let i = 0; i < tickets.length; i++) if (tickets[i].details?.error === 'DeviceNotRegistered') await this.prisma.pushDevice.deleteMany({ where: { token: tokens[i], customerId: customer.id } });
        if (tickets.some((t: { status: string }) => t.status !== 'ok')) throw new Error('PUSH_REJECTED');
        // This is gateway acceptance, not a guarantee that the device displayed it.
        await this.prisma.notificationDelivery.update({ where: { id }, data: { status: 'ACCEPTED', lastError: null } });
      } else {
        const { WHATSAPP_ENABLED, WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE, WHATSAPP_API_VERSION } = process.env;
        if (WHATSAPP_ENABLED !== 'true' || !WHATSAPP_ACCESS_TOKEN || !WHATSAPP_PHONE_NUMBER_ID || !WHATSAPP_TEMPLATE || !/^v\d+\.\d+$/.test(WHATSAPP_API_VERSION ?? '')) throw new Error('CHANNEL_DISABLED');
        const res = await axios.post(`https://graph.facebook.com/${WHATSAPP_API_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
          messaging_product: 'whatsapp', to: `91${customer.mobile}`, type: 'template',
          template: { name: WHATSAPP_TEMPLATE, language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en' }, components: [{ type: 'body', parameters: [{ type: 'text', text: n.title }, { type: 'text', text: n.body }] }] },
        }, { headers: { Authorization: `Bearer ${WHATSAPP_ACCESS_TOKEN}` }, timeout: 15000 });
        if (!res.data.messages?.[0]?.id) throw new Error('WHATSAPP_REJECTED');
        await this.prisma.notificationDelivery.update({ where: { id }, data: { status: 'ACCEPTED', lastError: null } });
      }
    } catch {
      await this.prisma.notificationDelivery.update({ where: { id }, data: { status: job.attempts >= 5 ? 'FAILED' : 'QUEUED', availableAt: new Date(Date.now() + Math.min(3600000, 30000 * 2 ** job.attempts)), lastError: 'Provider did not confirm acceptance; check channel configuration and provider logs' } });
    }
  }
}
