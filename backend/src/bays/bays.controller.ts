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
import { BaysService } from './bays.service.js';
import { CreateBayDto, QueryBaysDto, UpdateBayDto } from './dto/bay.dto.js';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('bays')
export class BaysController {
  constructor(private readonly baysService: BaysService) {}

  @RequirePermission('bays', AccessLevel.WRITE)
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateBayDto) {
    return this.baysService.create(user.tenantId, user.userId, dto);
  }

  @RequirePermission('bays', AccessLevel.READ)
  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query() query: QueryBaysDto) {
    return this.baysService.findAll(user.tenantId, query);
  }

  @RequirePermission('bays', AccessLevel.READ)
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.baysService.findOne(user.tenantId, id);
  }

  @RequirePermission('bays', AccessLevel.WRITE)
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBayDto,
  ) {
    return this.baysService.update(user.tenantId, user.userId, id, dto);
  }

  @RequirePermission('bays', AccessLevel.ADMIN)
  @Delete(':id')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.baysService.remove(user.tenantId, user.userId, id);
  }
}