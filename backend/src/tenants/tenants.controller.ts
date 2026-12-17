import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator.js';
import { TenantsService } from './tenants.service.js';
import {
  ToggleTenantFeatureDto,
  UpdateTenantDto,
} from './dto/tenant.dto.js';

@UseGuards(JwtAuthGuard)
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get('me')
  getCurrent(@CurrentUser() user: AuthUser) {
    return this.tenantsService.getCurrent(user.tenantId);
  }

  @Patch('me')
  updateCurrent(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateTenantDto,
  ) {
    return this.tenantsService.updateCurrent(user.tenantId, user.userId, dto);
  }

  @Get('me/features')
  listFeatures(@CurrentUser() user: AuthUser) {
    return this.tenantsService.listFeatures(user.tenantId);
  }

  @Put('me/features/:featureKey')
  setFeature(
    @CurrentUser() user: AuthUser,
    @Param('featureKey') featureKey: string,
    @Body() dto: ToggleTenantFeatureDto,
  ) {
    return this.tenantsService.setFeature(
      user.tenantId,
      user.userId,
      featureKey,
      dto,
    );
  }
}