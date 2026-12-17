import { Logger } from '@nestjs/common';
import axios from 'axios';

export interface OtpProvider {
  readonly name: string;
  send(mobile: string, code: string, context: { brand: string }): Promise<void>;
}

export const OTP_PROVIDER = Symbol('OTP_PROVIDER');

/** Development provider: writes the code to the server log. Refused in production. */
export class ConsoleOtpProvider implements OtpProvider {
  readonly name = 'console';
  private readonly logger = new Logger('ConsoleOtp');

  async send(mobile: string, code: string, context: { brand: string }) {
    this.logger.warn(`[DEV ONLY] OTP for ${context.brand} → ${mobile}: ${code}`);
  }
}

/** MSG91 Flow API (widely used DLT-compliant SMS provider in India). */
export class Msg91OtpProvider implements OtpProvider {
  readonly name = 'msg91';

  constructor(private readonly authKey: string, private readonly templateId: string) {}

  async send(mobile: string, code: string) {
    await axios.post(
      'https://control.msg91.com/api/v5/flow',
      { template_id: this.templateId, short_url: '0', recipients: [{ mobiles: `91${mobile}`, otp: code }] },
      { headers: { authkey: this.authKey, 'content-type': 'application/json' }, timeout: 10_000 },
    );
  }
}
