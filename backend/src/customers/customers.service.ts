import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  CreateCustomerDto,
  QueryCustomersDto,
  UpdateCustomerDto,
} from './dto/customer.dto.js';

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async create(
    tenantId: string,
    actorUserId: string,
    dto: CreateCustomerDto,
  ) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const customer = await tx.customer.create({
        data: {
          tenantId,
          fullName: dto.fullName,
          phone: dto.phone,
          email: dto.email?.toLowerCase() ?? null,
        },
        include: {
          _count: {
            select: { vehicles: true, bookings: true, invoices: true },
          },
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'CUSTOMER_CREATED',
          entityType: 'CUSTOMER',
          entityId: customer.id,
          diff: {
            after: {
              fullName: customer.fullName,
              phone: customer.phone,
              email: customer.email,
            },
          },
        },
        tx,
      );

      return customer;
    });
  }

  async findAll(tenantId: string, query: QueryCustomersDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;

    const where: Prisma.CustomerWhereInput = {
      tenantId,
      ...(query.phone && { phone: { contains: query.phone } }),
      ...(query.search && {
        OR: [
          { fullName: { contains: query.search, mode: 'insensitive' } },
          { phone: { contains: query.search, mode: 'insensitive' } },
          { email: { contains: query.search, mode: 'insensitive' } },
        ],
      }),
    };

    return this.prisma.withTenant(tenantId, async (tx) => {
      const items = await tx.customer.findMany({
        where,
        include: {
          _count: {
            select: { vehicles: true, bookings: true, invoices: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      });

      const total = await tx.customer.count({ where });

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

  async findOne(tenantId: string, customerId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: customerId, tenantId },
        include: {
          vehicles: {
            orderBy: { licensePlate: 'asc' },
          },
          bookings: {
            take: 10,
            orderBy: [{ bookingDate: 'desc' }, { startTime: 'desc' }],
            include: {
              branch: { select: { id: true, name: true, code: true } },
              vehicle: { select: { id: true, licensePlate: true } },
            },
          },
          invoices: {
            take: 10,
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      if (!customer) {
        throw new NotFoundException('Customer not found');
      }

      return customer;
    });
  }

  async update(
    tenantId: string,
    actorUserId: string,
    customerId: string,
    dto: UpdateCustomerDto,
  ) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.customer.findFirst({
        where: { id: customerId, tenantId },
      });

      if (!existing) {
        throw new NotFoundException('Customer not found');
      }

      const updated = await tx.customer.update({
        where: { id: customerId },
        data: {
          ...(dto.fullName !== undefined && { fullName: dto.fullName }),
          ...(dto.phone !== undefined && { phone: dto.phone }),
          ...(dto.email !== undefined && {
            email: dto.email ? dto.email.toLowerCase() : null,
          }),
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'CUSTOMER_UPDATED',
          entityType: 'CUSTOMER',
          entityId: customerId,
          diff: {
            before: {
              fullName: existing.fullName,
              phone: existing.phone,
              email: existing.email,
            },
            after: {
              fullName: updated.fullName,
              phone: updated.phone,
              email: updated.email,
            },
          },
        },
        tx,
      );

      return updated;
    });
  }

  async remove(tenantId: string, actorUserId: string, customerId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.customer.findFirst({
        where: { id: customerId, tenantId },
        include: {
          _count: {
            select: { bookings: true, invoices: true },
          },
        },
      });

      if (!existing) {
        throw new NotFoundException('Customer not found');
      }

      if (existing._count.bookings > 0 || existing._count.invoices > 0) {
        throw new ConflictException(
          'Cannot delete a customer with existing bookings or invoices',
        );
      }

      await tx.customer.delete({
        where: { id: customerId },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'CUSTOMER_DELETED',
          entityType: 'CUSTOMER',
          entityId: customerId,
          diff: {
            before: {
              fullName: existing.fullName,
              phone: existing.phone,
              email: existing.email,
            },
            after: null,
          },
        },
        tx,
      );

      return { deleted: true, id: customerId };
    });
  }
}