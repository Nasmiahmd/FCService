import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QueryAuditLogsDto } from './dto/query-audit-logs.dto.js';

export interface CreateAuditLogInput {
  tenantId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  diff?: Record<string, unknown> | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Writes an immutable audit log entry.
   * Pass `tx` when calling inside an existing `prisma.withTenant()` transaction
   * so the audit log commits or rolls back atomically with the business action.
   */
  async log(input: CreateAuditLogInput, tx?: Prisma.TransactionClient) {
    const data: Prisma.AuditLogUncheckedCreateInput = {
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      diff: input.diff ? (input.diff as Prisma.InputJsonValue) : Prisma.JsonNull,
    };

    if (tx) {
      return tx.auditLog.create({ data });
    }

    return this.prisma.withTenant(input.tenantId, (client) =>
      client.auditLog.create({ data }),
    );
  }

  async findAll(tenantId: string, query: QueryAuditLogsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;

    const where: Prisma.AuditLogWhereInput = {
      ...(query.entityType && { entityType: query.entityType }),
      ...(query.entityId && { entityId: query.entityId }),
      ...(query.actorUserId && { actorUserId: query.actorUserId }),
      ...(query.action && { action: query.action }),
      ...((query.from || query.to) && {
        createdAt: {
          ...(query.from && { gte: new Date(query.from) }),
          ...(query.to && { lte: new Date(query.to) }),
        },
      }),
    };

    return this.prisma.withTenant(tenantId, async (tx) => {
      const items = await tx.auditLog.findMany({
        where,
        include: {
          actor: {
            select: {
              id: true,
              fullName: true,
              email: true,
              role: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      });

      const total = await tx.auditLog.count({ where });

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

  async findByEntity(tenantId: string, entityType: string, entityId: string) {
    return this.prisma.withTenant(tenantId, (tx) =>
      tx.auditLog.findMany({
        where: { entityType, entityId },
        include: {
          actor: {
            select: {
              id: true,
              fullName: true,
              email: true,
              role: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    );
  }
}