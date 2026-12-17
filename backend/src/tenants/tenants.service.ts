import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  ToggleTenantFeatureDto,
  UpdateTenantDto,
} from './dto/tenant.dto.js';

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getCurrent(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        features: {
          orderBy: { featureKey: 'asc' },
        },
        _count: {
          select: {
            branches: true,
            users: true,
            customers: true,
          },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    return tenant;
  }

  async updateCurrent(
    tenantId: string,
    actorUserId: string,
    dto: UpdateTenantDto,
  ) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.tenant.findUnique({
        where: { id: tenantId },
      });

      if (!existing) {
        throw new NotFoundException('Tenant not found');
      }

      const updated = await tx.tenant.update({
        where: { id: tenantId },
        data: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'TENANT_UPDATED',
          entityType: 'TENANT',
          entityId: tenantId,
          diff: {
            before: { name: existing.name, isActive: existing.isActive },
            after: { name: updated.name, isActive: updated.isActive },
          },
        },
        tx,
      );

      return updated;
    });
  }

  async listFeatures(tenantId: string) {
    return this.prisma.withTenant(tenantId, (tx) =>
      tx.tenantFeature.findMany({
        where: { tenantId },
        orderBy: { featureKey: 'asc' },
      }),
    );
  }

  async setFeature(
    tenantId: string,
    actorUserId: string,
    featureKey: string,
    dto: ToggleTenantFeatureDto,
  ) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.tenantFeature.findUnique({
        where: {
          tenantId_featureKey: {
            tenantId,
            featureKey,
          },
        },
      });

      const feature = await tx.tenantFeature.upsert({
        where: {
          tenantId_featureKey: {
            tenantId,
            featureKey,
          },
        },
        create: {
          tenantId,
          featureKey,
          isEnabled: dto.isEnabled,
        },
        update: {
          isEnabled: dto.isEnabled,
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'TENANT_FEATURE_UPDATED',
          entityType: 'TENANT_FEATURE',
          entityId: tenantId,
          diff: {
            featureKey,
            before: { isEnabled: existing?.isEnabled ?? null },
            after: { isEnabled: feature.isEnabled },
          },
        },
        tx,
      );

      return feature;
    });
  }
}