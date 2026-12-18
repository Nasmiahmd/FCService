import { Injectable, NotFoundException } from '@nestjs/common';
import { AccessLevel, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  QueryPermissionsDto,
  UpsertPermissionDto,
} from './dto/permission.dto.js';

const ACCESS_RANK: Record<AccessLevel, number> = {
  [AccessLevel.NONE]: 0,
  [AccessLevel.READ]: 1,
  [AccessLevel.WRITE]: 2,
  [AccessLevel.ADMIN]: 3,
};

@Injectable()
export class PermissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async upsert(
    tenantId: string,
    actorUserId: string,
    dto: UpsertPermissionDto,
  ) {
    const role = dto.role.toUpperCase();
    const branchId = dto.branchId ?? null;

    return this.prisma.withTenant(tenantId, async (tx) => {
      if (branchId) {
        const branch = await tx.branch.findFirst({
          where: { id: branchId, tenantId },
          select: { id: true },
        });

        if (!branch) {
          throw new NotFoundException('Branch not found');
        }
      }

      const existing = await tx.rolePermission.findFirst({
        where: {
          tenantId,
          branchId,
          role,
          featureKey: dto.featureKey,
        },
      });

      const permission = existing
        ? await tx.rolePermission.update({
            where: { id: existing.id },
            data: { accessLevel: dto.accessLevel },
          })
        : await tx.rolePermission.create({
            data: {
              tenantId,
              branchId,
              role,
              featureKey: dto.featureKey,
              accessLevel: dto.accessLevel,
            },
          });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: existing ? 'PERMISSION_UPDATED' : 'PERMISSION_CREATED',
          entityType: 'ROLE_PERMISSION',
          entityId: permission.id,
          diff: {
            role,
            branchId,
            featureKey: dto.featureKey,
            before: existing ? { accessLevel: existing.accessLevel } : null,
            after: { accessLevel: permission.accessLevel },
          },
        },
        tx,
      );

      return permission;
    });
  }

  async findAll(tenantId: string, query: QueryPermissionsDto) {
    const where: Prisma.RolePermissionWhereInput = {
      tenantId,
      ...(query.branchId && { branchId: query.branchId }),
      ...(query.role && { role: query.role.toUpperCase() }),
      ...(query.featureKey && { featureKey: query.featureKey }),
    };

    return this.prisma.withTenant(tenantId, (tx) =>
      tx.rolePermission.findMany({
        where,
        include: {
          branch: {
            select: { id: true, name: true, code: true },
          },
        },
        orderBy: [{ role: 'asc' }, { featureKey: 'asc' }],
      }),
    );
  }

  async remove(tenantId: string, actorUserId: string, id: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.rolePermission.findFirst({
        where: { id, tenantId },
      });

      if (!existing) {
        throw new NotFoundException('Permission rule not found');
      }

      await tx.rolePermission.delete({
        where: { id },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'PERMISSION_DELETED',
          entityType: 'ROLE_PERMISSION',
          entityId: id,
          diff: {
            before: {
              role: existing.role,
              branchId: existing.branchId,
              featureKey: existing.featureKey,
              accessLevel: existing.accessLevel,
            },
            after: null,
          },
        },
        tx,
      );

      return { deleted: true, id };
    });
  }

  /**
   * Resolves effective access level:
   * 1. OWNER always has ADMIN access
   * 2. Branch-specific override (if branchId provided)
   * 3. Tenant-wide default (branchId = null)
   * 4. Defaults to NONE
   */
  async hasPermission(
    tenantId: string,
    role: string,
    featureKey: string,
    requiredLevel: AccessLevel,
    branchId?: string,
  ): Promise<boolean> {
    const normalizedRole = role.toUpperCase();

    if (normalizedRole === 'OWNER') {
      return true;
    }

    const effectiveLevel = await this.prisma.withTenant(tenantId, async (tx) => {
      if (branchId) {
        const branchRule = await tx.rolePermission.findFirst({
          where: {
            tenantId,
            branchId,
            role: normalizedRole,
            featureKey,
          },
          select: { accessLevel: true },
        });

        if (branchRule) {
          return branchRule.accessLevel;
        }
      }

      const tenantRule = await tx.rolePermission.findFirst({
        where: {
          tenantId,
          branchId: null,
          role: normalizedRole,
          featureKey,
        },
        select: { accessLevel: true },
      });

      return tenantRule?.accessLevel ?? AccessLevel.NONE;
    });

    return ACCESS_RANK[effectiveLevel] >= ACCESS_RANK[requiredLevel];
  }
}