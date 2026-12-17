import { DeliveryService } from './delivery.service';
import { DevicesController } from './devices.controller';
import { Global, Module } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { NotificationsController } from './notifications.controller';

@Global()
@Module({ controllers: [NotificationsController, DevicesController], providers: [NotificationService, DeliveryService], exports: [NotificationService] })
export class NotificationsModule {}
