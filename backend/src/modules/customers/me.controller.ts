import { Body, Controller, Get, HttpCode, Patch, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentActor, CustomerOnly, ResponseMessage } from '../../common/decorators/auth.decorators';
import { CustomerActor } from '../../common/context/actor';
import { DeleteAccountDto, NotificationPreferencesDto, UpdateMeDto } from './customer.dto';
import { MeService } from './me.service';

@ApiTags('Me (customer)')
@ApiBearerAuth()
@CustomerOnly()
@Controller('me')
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get()
  profile(@CurrentActor() actor: CustomerActor) {
    return this.me.profile(actor);
  }

  @Patch()
  @ResponseMessage('Profile updated')
  update(@CurrentActor() actor: CustomerActor, @Body() dto: UpdateMeDto) {
    return this.me.update(actor, dto);
  }

  @Post('photo')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: 2 * 1024 * 1024, files: 1 } }))
  @ResponseMessage('Photo updated')
  photo(@CurrentActor() actor: CustomerActor, @UploadedFile() file?: Express.Multer.File) {
    return this.me.uploadPhoto(actor, file);
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Home screen: savings totals, primary plan, next payment, gold rates, offers' })
  dashboard(@CurrentActor() actor: CustomerActor) {
    return this.me.dashboard(actor);
  }

  @Get('notification-preferences')
  preferences(@CurrentActor() actor: CustomerActor) {
    return this.me.preferences(actor);
  }

  @Patch('notification-preferences')
  @ResponseMessage('Preferences saved')
  updatePreferences(@CurrentActor() actor: CustomerActor, @Body() dto: NotificationPreferencesDto) {
    return this.me.updatePreferences(actor, dto);
  }

  @Get('deletion')
  @ApiOperation({ summary: 'What will happen if the customer deletes their account' })
  deletionPreview(@CurrentActor() actor: CustomerActor) {
    return this.me.deletionPreview(actor);
  }

  @Post('deletion/otp')
  @HttpCode(200)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ResponseMessage('OTP sent')
  deletionOtp(@CurrentActor() actor: CustomerActor) {
    return this.me.sendDeletionOtp(actor);
  }

  @Post('deletion')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  deleteAccount(@CurrentActor() actor: CustomerActor, @Body() dto: DeleteAccountDto) {
    return this.me.deleteAccount(actor, dto.otp, dto.reason);
  }
}
