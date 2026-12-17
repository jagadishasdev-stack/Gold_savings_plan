import { Global, Module } from '@nestjs/common';
import { AppConfigController } from './app-config.controller';
import { AppConfigService } from './app-config.service';
import { BannersController } from './banners.controller';
import { BannersService } from './banners.service';
import { FeatureGuard } from './feature.guard';

/** Global so FeatureGuard (an APP_GUARD) and other modules can use AppConfigService. */
@Global()
@Module({
  controllers: [AppConfigController, BannersController],
  providers: [AppConfigService, BannersService, FeatureGuard],
  exports: [AppConfigService, BannersService, FeatureGuard],
})
export class AppConfigModule {}
