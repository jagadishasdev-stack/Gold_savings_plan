import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, ResponseMessage } from '../../common/decorators/auth.decorators';
import { Actor, isStaff } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { PERMISSIONS } from '../../common/rbac';
import { CancelEnrollmentDto, CreateEnrollmentDto, EnrollmentQueryDto, FlexibleContributionDto } from './dto/enrollment.dto';
import { EnrollmentsService } from './enrollments.service';
import { RequireFeature } from '../app-config/feature.decorator';

@ApiTags('Enrollments')
@ApiBearerAuth()
@RequireFeature('SAVINGS')
@Controller('enrollments')
export class EnrollmentsController {
  constructor(private readonly enrollments: EnrollmentsService) {}

  private assertRead(actor: Actor) {
    if (isStaff(actor) && !actor.permissions.includes(PERMISSIONS.ENROLLMENTS_READ)) throw AppException.forbidden();
  }

  @Get()
  @ApiOperation({ summary: "Customers: own enrollments. Staff: tenant/branch enrollments" })
  list(@CurrentActor() actor: Actor, @Query() q: EnrollmentQueryDto) {
    this.assertRead(actor);
    return this.enrollments.list(actor, q);
  }

  @Get(':id')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    this.assertRead(actor);
    return this.enrollments.get(actor, id);
  }

  @Post()
  @RequireFeature('SCHEMES')
  @ApiOperation({ summary: 'Join a scheme. Creates the enrollment and its installment schedule; first installment must then be paid.' })
  @ResponseMessage('Enrollment created')
  create(@CurrentActor() actor: Actor, @Body() dto: CreateEnrollmentDto) {
    return this.enrollments.create(actor, dto);
  }

  @Post(':id/contributions')
  contribute(@CurrentActor() actor:Actor,@Param('id',ParseUUIDPipe) id:string,@Body() dto:FlexibleContributionDto){return this.enrollments.contribute(actor,id,dto);}

  @Post(':id/cancel')
  @ResponseMessage('Enrollment cancelled')
  cancel(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelEnrollmentDto) {
    return this.enrollments.cancel(actor, id, dto.reason);
  }
}
