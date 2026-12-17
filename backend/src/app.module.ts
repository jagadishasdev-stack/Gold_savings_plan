import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AppConfigModule } from './config/config.module';
import { loadConfig } from './config/configuration';
import { PrismaModule } from './prisma/prisma.module';
import { AuthGuard } from './common/guards/auth.guard';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { RequestContextMiddleware } from './common/middleware/request-context.middleware';
import { RequestContext } from './common/context/request-context';
import { AdminModule } from './modules/admin/admin.module';
import { AppConfigModule as CustomerAppConfigModule } from './modules/app-config/app-config.module';
import { FeatureGuard } from './modules/app-config/feature.guard';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { CommerceModule } from './modules/commerce/commerce.module';
import { AuthModule } from './modules/auth/auth.module';
import { BranchesModule } from './modules/branches/branches.module';
import { CustomersModule } from './modules/customers/customers.module';
import { EnrollmentsModule } from './modules/enrollments/enrollments.module';
import { GoldRatesModule } from './modules/gold-rates/gold-rates.module';
import { HealthController } from './modules/health/health.controller';
import { InstallmentsModule } from './modules/installments/installments.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OffersModule } from './modules/offers/offers.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { RedemptionsModule } from './modules/redemptions/redemptions.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SchemesModule } from './modules/schemes/schemes.module';
import { SettingsModule } from './modules/settings/settings.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { TransactionsModule } from './modules/transactions/transactions.module';
import { UsersModule } from './modules/users/users.module';

const config = loadConfig();

@Module({
  imports: [
    AppConfigModule,
    LoggerModule.forRoot({
      // Express 5 route syntax; the library default ('*') logs a legacy-path warning at startup.
      forRoutes: [{ path: '*path', method: RequestMethod.ALL }],
      pinoHttp: {
        level: config.env === 'test' ? 'silent' : config.logLevel,
        genReqId: () => RequestContext.get()?.requestId ?? 'n/a',
        customProps: () => ({ requestId: RequestContext.get()?.requestId }),
        redact: {
          paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]', 'req.body.otp', 'req.body.refreshToken', 'req.body.registrationToken'],
          censor: '[redacted]',
        },
        serializers: { req: (req) => ({ method: req.method, url: req.url }), res: (res) => ({ statusCode: res.statusCode }) },
        transport: config.env === 'development' ? { target: 'pino-pretty', options: { singleLine: true, colorize: true } } : undefined,
      },
    }),
    ThrottlerModule.forRoot({ throttlers: [{ ttl: config.throttle.ttlSeconds * 1000, limit: config.throttle.limit }], skipIf: () => config.env === 'test' || config.throttle.disabled }),
    ScheduleModule.forRoot(),
    JwtModule.register({ global: true }),
    PrismaModule,
    AuditLogsModule,
    NotificationsModule,
    TenantsModule,
    AuthModule,
    UsersModule,
    BranchesModule,
    CustomersModule,
    SchemesModule,
    EnrollmentsModule,
    InstallmentsModule,
    PaymentsModule,
    TransactionsModule,
    LedgerModule,
    GoldRatesModule,
    RedemptionsModule,
    OffersModule,
    ReportsModule,
    SettingsModule,
    JobsModule,
    CustomerAppConfigModule,
    CommerceModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    // After AuthGuard so it knows whether the caller is staff or a customer (and which branch)
    { provide: APP_GUARD, useExisting: FeatureGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestContextMiddleware).forRoutes('*path');
  }
}
