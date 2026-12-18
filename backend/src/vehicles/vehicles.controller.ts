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
import { VehiclesService } from './vehicles.service.js';
import {
  CreateVehicleDto,
  QueryVehiclesDto,
  UpdateVehicleDto,
} from './dto/vehicle.dto.js';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly vehiclesService: VehiclesService) {}

  @RequirePermission('vehicles', AccessLevel.WRITE)
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateVehicleDto) {
    return this.vehiclesService.create(user.tenantId, user.userId, dto);
  }

  @RequirePermission('vehicles', AccessLevel.READ)
  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query() query: QueryVehiclesDto) {
    return this.vehiclesService.findAll(user.tenantId, query);
  }

  @RequirePermission('vehicles', AccessLevel.READ)
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.vehiclesService.findOne(user.tenantId, id);
  }

  @RequirePermission('vehicles', AccessLevel.WRITE)
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateVehicleDto,
  ) {
    return this.vehiclesService.update(user.tenantId, user.userId, id, dto);
  }

  @RequirePermission('vehicles', AccessLevel.ADMIN)
  @Delete(':id')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.vehiclesService.remove(user.tenantId, user.userId, id);
  }
}