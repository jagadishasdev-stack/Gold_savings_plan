import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentActor, Public, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { Actor, StaffActor } from '../../common/context/actor';
import { PERMISSIONS } from '../../common/rbac';
import { TenantResolver } from '../tenants/tenant-resolver.service';
import { CreateSchemeDto, SchemeQueryDto, SchemeQuoteQueryDto, SchemeStatusDto, UpdateSchemeDto } from './dto/scheme.dto';
import { SchemesService } from './schemes.service';
import { RequireFeature } from '../app-config/feature.decorator';

@ApiTags('Schemes')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Store-Id', required: false, description: 'Tenant slug for anonymous access' })
@RequireFeature('SCHEMES')
@Controller('schemes')
export class SchemesController {
  constructor(private readonly schemes: SchemesService, private readonly tenants: TenantResolver) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'List schemes (customers see open schemes; staff see all)' })
  async list(@Req() req: Request, @CurrentActor() actor: Actor | undefined, @Query() q: SchemeQueryDto) {
    const tenant = await this.tenants.fromRequest(req);
    return this.schemes.list(tenant.id, actor, q);
  }

  @Get(':id')
  @Public()
  async get(@Req() req: Request, @CurrentActor() actor: Actor | undefined, @Param('id', ParseUUIDPipe) id: string) {
    const tenant = await this.tenants.fromRequest(req);
    return this.schemes.get(tenant.id, actor, id);
  }

  @Get(':id/quote')
  @Public()
  @ApiOperation({ summary: 'Totals, projected benefit and payment schedule for a chosen installment amount' })
  async quote(@Req() req: Request, @CurrentActor() actor: Actor | undefined, @Param('id', ParseUUIDPipe) id: string, @Query() q: SchemeQuoteQueryDto) {
    const tenant = await this.tenants.fromRequest(req);
    return this.schemes.quote(tenant.id, actor, id, q.amount);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.SCHEMES_CREATE)
  @ResponseMessage('Scheme created as draft')
  create(@CurrentActor() actor: StaffActor, @Body() dto: CreateSchemeDto) {
    return this.schemes.create(actor, dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.SCHEMES_UPDATE)
  @ResponseMessage('Scheme updated')
  update(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSchemeDto) {
    return this.schemes.update(actor, id, dto);
  }

  @Patch(':id/status')
  @RequirePermissions(PERMISSIONS.SCHEMES_PUBLISH)
  @ResponseMessage('Scheme status updated')
  changeStatus(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SchemeStatusDto) {
    return this.schemes.changeStatus(actor, id, dto.status);
  }
}
