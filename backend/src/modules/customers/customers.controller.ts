import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { StaffActor } from '../../common/context/actor';
import { PERMISSIONS } from '../../common/rbac';
import { CreateCustomerDto, CustomerQueryDto, CustomerStatusDto, UpdateCustomerDto } from './customer.dto';
import { CustomersService } from './customers.service';

@ApiTags('Customers (admin)')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  list(@CurrentActor() actor: StaffActor, @Query() q: CustomerQueryDto) {
    return this.customers.list(actor, q);
  }

  @Get('by-mobile/:mobile/summary')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  summaryByMobile(@CurrentActor() actor: StaffActor, @Param('mobile') mobile: string) {
    return this.customers.summaryByMobile(actor, mobile);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  get(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.get(actor, id);
  }

  @Get(':id/erp-summary')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  erpSummary(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.erpSummary(actor, id);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.CUSTOMERS_CREATE)
  @ResponseMessage('Customer created')
  create(@CurrentActor() actor: StaffActor, @Body() dto: CreateCustomerDto) {
    return this.customers.create(actor, dto);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_UPDATE)
  @ResponseMessage('Customer updated')
  update(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomerDto) {
    return this.customers.update(actor, id, dto);
  }

  @Patch(':id/status')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_DEACTIVATE)
  @ResponseMessage('Customer status updated')
  status(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CustomerStatusDto) {
    return this.customers.changeStatus(actor, id, dto.status, dto.reason);
  }
}
