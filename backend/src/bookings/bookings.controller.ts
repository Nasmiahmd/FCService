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
import { BookingsService } from './bookings.service.js';
import {
  CreateBookingDto,
  QueryBookingsDto,
  UpdateBookingDto,
} from './dto/booking.dto.js';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @RequirePermission('bookings', AccessLevel.WRITE)
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateBookingDto) {
    return this.bookingsService.create(user.tenantId, user.userId, dto);
  }

  @RequirePermission('bookings', AccessLevel.READ)
  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query() query: QueryBookingsDto) {
    return this.bookingsService.findAll(user.tenantId, query);
  }

  @RequirePermission('bookings', AccessLevel.READ)
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bookingsService.findOne(user.tenantId, id);
  }

  @RequirePermission('bookings', AccessLevel.WRITE)
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBookingDto,
  ) {
    return this.bookingsService.update(user.tenantId, user.userId, id, dto);
  }

  @RequirePermission('bookings', AccessLevel.WRITE)
  @Delete(':id')
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bookingsService.cancel(user.tenantId, user.userId, id);
  }
}