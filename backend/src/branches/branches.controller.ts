import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator.js';
import { BranchesService } from './branches.service.js';
import {
  CreateBranchDto,
  ToggleBranchFeatureDto,
  UpdateBranchDto,
} from './dto/branch.dto.js';

@UseGuards(JwtAuthGuard)
@Controller('branches')
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateBranchDto) {
    return this.branchesService.create(user.tenantId, user.userId, dto);
  }

  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query('includeInactive') includeInactive?: string,
  ) {
    return this.branchesService.findAll(
      user.tenantId,
      includeInactive === 'true',
    );
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.branchesService.findOne(user.tenantId, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBranchDto,
  ) {
    return this.branchesService.update(user.tenantId, user.userId, id, dto);
  }

  @Delete(':id')
  deactivate(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.branchesService.deactivate(user.tenantId, user.userId, id);
  }

  @Get(':id/features')
  listFeatures(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.branchesService.listFeatures(user.tenantId, id);
  }

  @Put(':id/features/:featureKey')
  setFeature(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('featureKey') featureKey: string,
    @Body() dto: ToggleBranchFeatureDto,
  ) {
    return this.branchesService.setFeature(
      user.tenantId,
      user.userId,
      id,
      featureKey,
      dto,
    );
  }

  @Delete(':id/features/:featureKey')
  removeFeatureOverride(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('featureKey') featureKey: string,
  ) {
    return this.branchesService.removeFeatureOverride(
      user.tenantId,
      user.userId,
      id,
      featureKey,
    );
  }
}