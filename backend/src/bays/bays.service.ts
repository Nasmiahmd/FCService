import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CreateBayDto, QueryBaysDto, UpdateBayDto } from './dto/bay.dto.js';

@Injectable()
export class BaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async create(tenantId: string, actorUserId: string, dto: CreateBayDto) {
    const normalizedName = dto.name.trim();

    return this.prisma.withTenant(tenantId, async (tx) => {
      const branch = await tx.branch.findFirst({
        where: { id: dto.branchId, tenantId },
        select: { id: true },
      });

      if (!branch) {
        throw new NotFoundException('Branch not found');
      }

      const duplicate = await tx.bay.findFirst({
        where: {
          branchId: dto.branchId,
          name: { equals: normalizedName, mode: 'insensitive' },
        },
        select: { id: true },
      });

      if (duplicate) {
        throw new ConflictException(
          `Bay "${normalizedName}" already exists in this branch`,
        );
      }

      const bay = await tx.bay.create({
        data: {
          branchId: dto.branchId,
          name: normalizedName,
          isActive: dto.isActive ?? true,
        },
        include: {
          branch: {
            select: { id: true, name: true, code: true },
          },
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'BAY_CREATED',
          entityType: 'BAY',
          entityId: bay.id,
          diff: {
            after: {
              branchId: bay.branchId,
              name: bay.name,
              isActive: bay.isActive,
            },
          },
        },
        tx,
      );

      return bay;
    });
  }

  async findAll(tenantId: string, query: QueryBaysDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;

    const where: Prisma.BayWhereInput = {
      branch: { tenantId },
      ...(query.branchId && { branchId: query.branchId }),
      ...(query.includeInactive === 'true' ? {} : { isActive: true }),
    };

    return this.prisma.withTenant(tenantId, async (tx) => {
      const items = await tx.bay.findMany({
        where,
        include: {
          branch: {
            select: { id: true, name: true, code: true },
          },
          _count: {
            select: { bookings: true },
          },
        },
        orderBy: [{ branchId: 'asc' }, { name: 'asc' }],
        skip,
        take: limit,
      });

      const total = await tx.bay.count({ where });

      return {
        items,
        meta: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      };
    });
  }

  async findOne(tenantId: string, bayId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const bay = await tx.bay.findFirst({
        where: { id: bayId, branch: { tenantId } },
        include: {
          branch: {
            select: { id: true, name: true, code: true },
          },
          bookings: {
            take: 10,
            orderBy: [{ bookingDate: 'desc' }, { startTime: 'desc' }],
            include: {
              customer: { select: { id: true, fullName: true, phone: true } },
              vehicle: { select: { id: true, licensePlate: true } },
            },
          },
        },
      });

      if (!bay) {
        throw new NotFoundException('Bay not found');
      }

      return bay;
    });
  }

  async update(
    tenantId: string,
    actorUserId: string,
    bayId: string,
    dto: UpdateBayDto,
  ) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.bay.findFirst({
        where: { id: bayId, branch: { tenantId } },
      });

      if (!existing) {
        throw new NotFoundException('Bay not found');
      }

      const normalizedName = dto.name?.trim();
      if (
        normalizedName &&
        normalizedName.toLowerCase() !== existing.name.toLowerCase()
      ) {
        const duplicate = await tx.bay.findFirst({
          where: {
            branchId: existing.branchId,
            name: { equals: normalizedName, mode: 'insensitive' },
          },
          select: { id: true },
        });

        if (duplicate) {
          throw new ConflictException(
            `Bay "${normalizedName}" already exists in this branch`,
          );
        }
      }

      const updated = await tx.bay.update({
        where: { id: bayId },
        data: {
          ...(normalizedName !== undefined && { name: normalizedName }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        },
        include: {
          branch: {
            select: { id: true, name: true, code: true },
          },
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'BAY_UPDATED',
          entityType: 'BAY',
          entityId: bayId,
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

  async remove(tenantId: string, actorUserId: string, bayId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.bay.findFirst({
        where: { id: bayId, branch: { tenantId } },
        include: {
          _count: {
            select: { bookings: true },
          },
        },
      });

      if (!existing) {
        throw new NotFoundException('Bay not found');
      }

      if (existing._count.bookings > 0) {
        throw new ConflictException(
          'Cannot delete a bay with existing bookings. Deactivate it instead.',
        );
      }

      await tx.bay.delete({
        where: { id: bayId },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'BAY_DELETED',
          entityType: 'BAY',
          entityId: bayId,
          diff: {
            before: {
              branchId: existing.branchId,
              name: existing.name,
              isActive: existing.isActive,
            },
            after: null,
          },
        },
        tx,
      );

      return { deleted: true, id: bayId };
    });
  }
}