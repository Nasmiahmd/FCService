import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AccessLevel } from '../generated/prisma/client.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/permissions.guard.js';
import { RequirePermission } from '../permissions/decorators/require-permission.decorator.js';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator.js';
import { StaffSchedulesService } from './staff-schedules.service.js';
import {
  CreateStaffScheduleDto,
  QueryStaffSchedulesDto,
  UpdateStaffScheduleDto,
} from './dto/staff-schedule.dto.js';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('staff-schedules')
export class StaffSchedulesController {
  constructor(private readonly schedulesService: StaffSchedulesService) {}

  @RequirePermission('staff_schedules', AccessLevel.WRITE)
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateStaffScheduleDto,
  ) {
    return this.schedulesService.create(user.tenantId, user.userId, dto);
  }

  @RequirePermission('staff_schedules', AccessLevel.READ)
  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: QueryStaffSchedulesDto,
  ) {
    return this.schedulesService.findAll(user.tenantId, query);
  }

  @RequirePermission('staff_schedules', AccessLevel.READ)
  @Get('effective')
  getEffectiveForDate(
    @CurrentUser() user: AuthUser,
    @Query('branchId', ParseUUIDPipe) branchId: string,
    @Query('date') date: string,
  ) {
    return this.schedulesService.getEffectiveForDate(
      user.tenantId,
      branchId,
      date,
    );
  }

  @RequirePermission('staff_schedules', AccessLevel.WRITE)
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStaffScheduleDto,
  ) {
    return this.schedulesService.update(user.tenantId, user.userId, id, dto);
  }

  @RequirePermission('staff_schedules', AccessLevel.WRITE)
  @Delete(':id')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.schedulesService.remove(user.tenantId, user.userId, id);
  }
}