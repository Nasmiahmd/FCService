import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  CreateBranchDto,
  ToggleBranchFeatureDto,
  UpdateBranchDto,
} from './dto/branch.dto.js';

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async create(tenantId: string, actorUserId: string, dto: CreateBranchDto) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.branch.findUnique({
        where: {
          tenantId_code: {
            tenantId,
            code: dto.code.toUpperCase(),
          },
        },
      });

      if (existing) {
        throw new ConflictException(
          `Branch code "${dto.code.toUpperCase()}" already exists`,
        );
      }

      const branch = await tx.branch.create({
        data: {
          tenantId,
          name: dto.name,
          code: dto.code.toUpperCase(),
          address: dto.address,
          isActive: dto.isActive ?? true,
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'BRANCH_CREATED',
          entityType: 'BRANCH',
          entityId: branch.id,
          diff: {
            after: {
              name: branch.name,
              code: branch.code,
              address: branch.address,
              isActive: branch.isActive,
            },
          },
        },
        tx,
      );

      return branch;
    });
  }

  async findAll(tenantId: string, includeInactive = false) {
    return this.prisma.withTenant(tenantId, (tx) =>
      tx.branch.findMany({
        where: {
          tenantId,
          ...(includeInactive ? {} : { isActive: true }),
        },
        include: {
          features: {
            orderBy: { featureKey: 'asc' },
          },
          _count: {
            select: {
              bays: true,
              bookings: true,
              jobCards: true,
              inventoryItems: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
    );
  }

  async findOne(tenantId: string, branchId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const branch = await tx.branch.findFirst({
        where: { id: branchId, tenantId },
        include: {
          features: {
            orderBy: { featureKey: 'asc' },
          },
          bays: {
            orderBy: { name: 'asc' },
          },
        },
      });

      if (!branch) {
        throw new NotFoundException('Branch not found');
      }

      return branch;
    });
  }

  async update(
    tenantId: string,
    actorUserId: string,
    branchId: string,
    dto: UpdateBranchDto,
  ) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.branch.findFirst({
        where: { id: branchId, tenantId },
      });

      if (!existing) {
        throw new NotFoundException('Branch not found');
      }

      const normalizedCode = dto.code?.toUpperCase();

      if (normalizedCode && normalizedCode !== existing.code) {
        const duplicate = await tx.branch.findUnique({
          where: {
            tenantId_code: {
              tenantId,
              code: normalizedCode,
            },
          },
        });

        if (duplicate) {
          throw new ConflictException(
            `Branch code "${normalizedCode}" already exists`,
          );
        }
      }

      const updated = await tx.branch.update({
        where: { id: branchId },
        data: {
          ...(dto.name !== undefined && { name: dto.name }),
          ...(normalizedCode !== undefined && { code: normalizedCode }),
          ...(dto.address !== undefined && { address: dto.address }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'BRANCH_UPDATED',
          entityType: 'BRANCH',
          entityId: branchId,
          diff: {
            before: {
              name: existing.name,
              code: existing.code,
              address: existing.address,
              isActive: existing.isActive,
            },
            after: {
              name: updated.name,
              code: updated.code,
              address: updated.address,
              isActive: updated.isActive,
            },
          },
        },
        tx,
      );

      return updated;
    });
  }

  async deactivate(tenantId: string, actorUserId: string, branchId: string) {
    return this.update(tenantId, actorUserId, branchId, { isActive: false });
  }

  async listFeatures(tenantId: string, branchId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const branch = await tx.branch.findFirst({
        where: { id: branchId, tenantId },
        select: { id: true },
      });

      if (!branch) {
        throw new NotFoundException('Branch not found');
      }

      return tx.branchFeature.findMany({
        where: { tenantId, branchId },
        orderBy: { featureKey: 'asc' },
      });
    });
  }

  async setFeature(
    tenantId: string,
    actorUserId: string,
    branchId: string,
    featureKey: string,
    dto: ToggleBranchFeatureDto,
  ) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const branch = await tx.branch.findFirst({
        where: { id: branchId, tenantId },
        select: { id: true },
      });

      if (!branch) {
        throw new NotFoundException('Branch not found');
      }

      const existing = await tx.branchFeature.findUnique({
        where: {
          branchId_featureKey: {
            branchId,
            featureKey,
          },
        },
      });

      const feature = await tx.branchFeature.upsert({
        where: {
          branchId_featureKey: {
            branchId,
            featureKey,
          },
        },
        create: {
          tenantId,
          branchId,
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
          action: 'BRANCH_FEATURE_UPDATED',
          entityType: 'BRANCH_FEATURE',
          entityId: branchId,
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

  async removeFeatureOverride(
    tenantId: string,
    actorUserId: string,
    branchId: string,
    featureKey: string,
  ) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.branchFeature.findUnique({
        where: {
          branchId_featureKey: {
            branchId,
            featureKey,
          },
        },
      });

      if (!existing || existing.tenantId !== tenantId) {
        throw new NotFoundException('Branch feature override not found');
      }

      await tx.branchFeature.delete({
        where: {
          branchId_featureKey: {
            branchId,
            featureKey,
          },
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'BRANCH_FEATURE_OVERRIDE_REMOVED',
          entityType: 'BRANCH_FEATURE',
          entityId: branchId,
          diff: {
            featureKey,
            before: { isEnabled: existing.isEnabled },
            after: null,
          },
        },
        tx,
      );

      return { deleted: true, branchId, featureKey };
    });
  }
}