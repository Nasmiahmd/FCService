import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator.js';
import { PermissionsService } from './permissions.service.js';
import {
  QueryPermissionsDto,
  UpsertPermissionDto,
} from './dto/permission.dto.js';

@UseGuards(JwtAuthGuard)
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly permissionsService: PermissionsService) {}

  @Put()
  upsert(@CurrentUser() user: AuthUser, @Body() dto: UpsertPermissionDto) {
    return this.permissionsService.upsert(user.tenantId, user.userId, dto);
  }

  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: QueryPermissionsDto,
  ) {
    return this.permissionsService.findAll(user.tenantId, query);
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.permissionsService.remove(user.tenantId, user.userId, id);
  }
}