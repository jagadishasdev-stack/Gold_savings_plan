import { Inject, Injectable, Logger } from '@nestjs/common';
import nodemailer, { Transporter } from 'nodemailer';
import { APP_CONFIG, AppConfig } from '../../config/configuration';

export interface MailMessage { to: string; subject: string; text: string }

/** SMTP with mandatory TLS; development console mode never reaches a provider. */
@Injectable()
export class MailService {
  private readonly logger = new Logger('Mail');
  private readonly transport?: Transporter;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    const m = config.mail;
    if (m.provider === 'smtp') this.transport = nodemailer.createTransport({
      host: m.host, port: m.port, secure: m.secure, requireTLS: !m.secure,
      tls: { minVersion: 'TLSv1.2' }, auth: m.user ? { user: m.user, pass: m.password } : undefined,
      connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
      disableFileAccess: true, disableUrlAccess: true,
    });
  }

  async send(message: MailMessage): Promise<boolean> {
    if (this.transport) {
      try {
        const result = await this.transport.sendMail({ ...message, from: this.config.mail.from });
        if (result.rejected?.length || !result.accepted?.length) throw new Error('Recipient rejected');
        return true;
      } catch {
        this.logger.error('SMTP delivery failed. Check provider connectivity and sender configuration.');
        return false;
      }
    }
    if (this.config.env === 'production') throw new Error('Console mail is not allowed in production');
    this.logger.warn(`[DEV ONLY] Email to ${message.to} — ${message.subject}\n${message.text}`);
    return true;
  }
}
