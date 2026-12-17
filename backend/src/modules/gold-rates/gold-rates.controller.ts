import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentActor, Public, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { Actor, isStaff, StaffActor } from '../../common/context/actor';
import { PERMISSIONS } from '../../common/rbac';
import { RequireFeature } from '../app-config/feature.decorator';
import { PricingService } from '../commerce/pricing.service';
import { TenantResolver } from '../tenants/tenant-resolver.service';
import { CorrectGoldRateDto, CreateGoldRatesDto, GoldRateQueryDto } from './gold-rates.dto';
import { GoldRatesService } from './gold-rates.service';

@ApiTags('Gold rates')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Store-Id', required: false })
@RequireFeature('GOLD_RATES')
@Controller('gold-rates')
export class GoldRatesController {
  constructor(private readonly rates: GoldRatesService, private readonly tenants: TenantResolver, private readonly pricing: PricingService) {}

  /** Rate-linked jewellery follows the board rate; reprice after the transaction commits. */
  private reprice(tenantId: string) {
    void this.pricing.repriceTenant(tenantId).catch(() => undefined);
  }

  @Get('current')
  @Public()
  @ApiOperation({ summary: "Today's rates per purity (only what the store has published)" })
  async current(@Req() req: Request) {
    return this.rates.current((await this.tenants.fromRequest(req)).id);
  }

  @Get()
  @Public()
  @ApiOperation({ summary: 'Rate history (append-only)' })
  async history(@Req() req: Request, @CurrentActor() actor: Actor | undefined, @Query() q: GoldRateQueryDto) {
    return this.rates.history((await this.tenants.fromRequest(req)).id, q, !!actor && isStaff(actor));
  }

  @Post()
  @RequirePermissions(PERMISSIONS.GOLD_RATES_MANAGE)
  @ResponseMessage('Gold rates published')
  async create(@CurrentActor() actor: StaffActor, @Body() dto: CreateGoldRatesDto) {
    const created = await this.rates.create(actor, dto);
    this.reprice(actor.tenantId);
    return created;
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.GOLD_RATES_MANAGE)
  @ApiOperation({ summary: 'Correct a rate. Creates a new superseding record; history is never overwritten.' })
  @ResponseMessage('Gold rate corrected')
  async correct(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CorrectGoldRateDto) {
    const corrected = await this.rates.correct(actor, id, dto.ratePerGram, dto.source);
    this.reprice(actor.tenantId);
    return corrected;
  }
}
