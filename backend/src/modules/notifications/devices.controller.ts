import { Body, Controller, Delete, Get, Post } from '@nestjs/common';
import { IsString, Matches, MaxLength } from 'class-validator';
import { CustomerOnly, CurrentActor, RequirePermissions } from '../../common/decorators/auth.decorators';
import { CustomerActor, StaffActor } from '../../common/context/actor';
import { PrismaService } from '../../prisma/prisma.service';

class DeviceDto {
  @IsString() @MaxLength(4096) @Matches(/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$/) token: string;
}
@Controller()
export class DevicesController {
  constructor(private readonly prisma: PrismaService) {}
  @Post('notifications/devices') @CustomerOnly()
  async register(@CurrentActor() actor: CustomerActor, @Body() dto: DeviceDto) {
    await this.prisma.pushDevice.upsert({ where: { token: dto.token }, create: { customerId: actor.id, token: dto.token, platform: 'EXPO' }, update: { customerId: actor.id } });
    return { registered: true };
  }
  @Delete('notifications/devices') @CustomerOnly()
  async remove(@CurrentActor() actor: CustomerActor, @Body() dto: DeviceDto) {
    await this.prisma.pushDevice.deleteMany({ where: { customerId: actor.id, token: dto.token } });
    return { removed: true };
  }
  @Get('admin/notification-deliveries') @RequirePermissions('notifications.read')
  async deliveries(@CurrentActor() actor: StaffActor) {
    return this.prisma.notificationDelivery.findMany({ where: { notification: { tenantId: actor.tenantId, ...(actor.branchId && { customer: { branchId: actor.branchId } }) } }, take: 100, orderBy: { availableAt: 'desc' }, include: { notification: { select: { title: true, customerId: true } } } });
  }
}
