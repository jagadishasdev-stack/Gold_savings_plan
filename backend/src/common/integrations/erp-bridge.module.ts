import { Module } from '@nestjs/common';
import { ErpBridgeService } from './erp-bridge.service';

@Module({ providers: [ErpBridgeService], exports: [ErpBridgeService] })
export class ErpBridgeModule {}
