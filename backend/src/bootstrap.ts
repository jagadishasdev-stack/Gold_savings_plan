import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppConfig } from './config/configuration';
import { validationPipe } from './common/utils/validation';
import { UPLOAD_ROOT } from './common/utils/uploads';

/** Shared HTTP setup used by main.ts and the integration test-suite. */
export function configureApp(app: NestExpressApplication, config: AppConfig): INestApplication {
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.setGlobalPrefix('api');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cookieParser());
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Store-Id', 'X-Tenant-ID', 'X-Request-ID', 'X-Client-Type'],
    exposedHeaders: ['X-Request-ID', 'Content-Disposition'],
  });
  app.useGlobalPipes(validationPipe);
  app.useStaticAssets(UPLOAD_ROOT, { prefix: '/uploads/', maxAge: '7d', index: false, dotfiles: 'deny' });

  if (config.env !== 'production') {
    const doc = new DocumentBuilder()
      .setTitle('Gold Savings Scheme API')
      .setDescription('Multi-tenant jewellery gold savings platform. Anonymous calls identify the store with the X-Store-Id header (tenant slug).')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc), { jsonDocumentUrl: 'api/docs-json' });
  }
  return app;
}
