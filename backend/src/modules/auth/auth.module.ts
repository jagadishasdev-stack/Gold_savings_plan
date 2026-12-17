import { Module } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { TokenService } from './token.service';
import { MailService } from './mail.service';
import { OtpService } from './otp/otp.service';
import { ConsoleOtpProvider, Msg91OtpProvider, OTP_PROVIDER } from './otp/otp-provider';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    MailService,
    OtpService,
    {
      provide: OTP_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => {
        if (config.otp.provider === 'msg91') {
          if (!config.otp.msg91AuthKey || !config.otp.msg91TemplateId) throw new Error('MSG91_AUTH_KEY and MSG91_TEMPLATE_ID are required');
          return new Msg91OtpProvider(config.otp.msg91AuthKey, config.otp.msg91TemplateId);
        }
        return new ConsoleOtpProvider();
      },
    },
  ],
  exports: [TokenService, OtpService, MailService],
})
export class AuthModule {}
