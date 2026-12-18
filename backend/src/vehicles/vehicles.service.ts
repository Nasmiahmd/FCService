import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  CreateVehicleDto,
  QueryVehiclesDto,
  UpdateVehicleDto,
} from './dto/vehicle.dto.js';

@Injectable()
export class VehiclesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async create(
    tenantId: string,
    actorUserId: string,
    dto: CreateVehicleDto,
  ) {
    const normalizedPlate = dto.licensePlate.trim().toUpperCase();

    return this.prisma.withTenant(tenantId, async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: dto.customerId, tenantId },
        select: { id: true },
      });

      if (!customer) {
        throw new NotFoundException('Customer not found');
      }

      const duplicate = await tx.vehicle.findFirst({
        where: { tenantId, licensePlate: normalizedPlate },
        select: { id: true },
      });

      if (duplicate) {
        throw new ConflictException(
          `Vehicle with license plate "${normalizedPlate}" already exists`,
        );
      }

      const vehicle = await tx.vehicle.create({
        data: {
          tenantId,
          customerId: dto.customerId,
          licensePlate: normalizedPlate,
          make: dto.make.trim(),
          model: dto.model.trim(),
          year: dto.year ?? null,
          vin: dto.vin?.trim().toUpperCase() ?? null,
          color: dto.color?.trim() ?? null,
        },
        include: {
          customer: {
            select: { id: true, fullName: true, phone: true },
          },
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'VEHICLE_CREATED',
          entityType: 'VEHICLE',
          entityId: vehicle.id,
          diff: {
            after: {
              customerId: vehicle.customerId,
              licensePlate: vehicle.licensePlate,
              make: vehicle.make,
              model: vehicle.model,
              year: vehicle.year,
            },
          },
        },
        tx,
      );

      return vehicle;
    });
  }

  async findAll(tenantId: string, query: QueryVehiclesDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;

    const where: Prisma.VehicleWhereInput = {
      customer: { tenantId },
      ...(query.customerId && { customerId: query.customerId }),
      ...(query.search && {
        OR: [
          { licensePlate: { contains: query.search, mode: 'insensitive' } },
          { make: { contains: query.search, mode: 'insensitive' } },
          { model: { contains: query.search, mode: 'insensitive' } },
          { vin: { contains: query.search, mode: 'insensitive' } },
        ],
      }),
    };

    return this.prisma.withTenant(tenantId, async (tx) => {
      const items = await tx.vehicle.findMany({
        where,
        include: {
          customer: {
            select: { id: true, fullName: true, phone: true },
          },
          _count: {
            select: { bookings: true, jobCards: true },
          },
        },
        orderBy: { licensePlate: 'asc' },
        skip,
        take: limit,
      });

      const total = await tx.vehicle.count({ where });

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

  async findOne(tenantId: string, vehicleId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const vehicle = await tx.vehicle.findFirst({
        where: { id: vehicleId, tenantId },
        include: {
          customer: {
            select: { id: true, fullName: true, phone: true, email: true },
          },
          bookings: {
            take: 10,
            orderBy: [{ bookingDate: 'desc' }, { startTime: 'desc' }],
            include: {
              branch: { select: { id: true, name: true, code: true } },
            },
          },
          jobCards: {
            take: 10,
            orderBy: { createdAt: 'desc' },
            include: {
              branch: { select: { id: true, name: true, code: true } },
            },
          },
        },
      });

      if (!vehicle) {
        throw new NotFoundException('Vehicle not found');
      }

      return vehicle;
    });
  }

  async update(
    tenantId: string,
    actorUserId: string,
    vehicleId: string,
    dto: UpdateVehicleDto,
  ) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.vehicle.findFirst({
        where: { id: vehicleId, tenantId },
      });

      if (!existing) {
        throw new NotFoundException('Vehicle not found');
      }

      if (dto.customerId && dto.customerId !== existing.customerId) {
        const customer = await tx.customer.findFirst({
          where: { id: dto.customerId, tenantId },
          select: { id: true },
        });
        if (!customer) {
          throw new NotFoundException('Target customer not found');
        }
      }

      const normalizedPlate = dto.licensePlate?.trim().toUpperCase();
      if (normalizedPlate && normalizedPlate !== existing.licensePlate) {
        const duplicate = await tx.vehicle.findFirst({
          where: { tenantId, licensePlate: normalizedPlate },
          select: { id: true },
        });
        if (duplicate) {
          throw new ConflictException(
            `Vehicle with license plate "${normalizedPlate}" already exists`,
          );
        }
      }

      const updated = await tx.vehicle.update({
        where: { id: vehicleId },
        data: {
          ...(dto.customerId !== undefined && { customerId: dto.customerId }),
          ...(normalizedPlate !== undefined && { licensePlate: normalizedPlate }),
          ...(dto.make !== undefined && { make: dto.make.trim() }),
          ...(dto.model !== undefined && { model: dto.model.trim() }),
          ...(dto.year !== undefined && { year: dto.year }),
          ...(dto.vin !== undefined && {
            vin: dto.vin ? dto.vin.trim().toUpperCase() : null,
          }),
          ...(dto.color !== undefined && {
            color: dto.color ? dto.color.trim() : null,
          }),
        },
        include: {
          customer: {
            select: { id: true, fullName: true, phone: true },
          },
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'VEHICLE_UPDATED',
          entityType: 'VEHICLE',
          entityId: vehicleId,
          diff: {
            before: {
              customerId: existing.customerId,
              licensePlate: existing.licensePlate,
              make: existing.make,
              model: existing.model,
              year: existing.year,
            },
            after: {
              customerId: updated.customerId,
              licensePlate: updated.licensePlate,
              make: updated.make,
              model: updated.model,
              year: updated.year,
            },
          },
        },
        tx,
      );

      return updated;
    });
  }

  async remove(tenantId: string, actorUserId: string, vehicleId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.vehicle.findFirst({
        where: { id: vehicleId, tenantId },
        include: {
          _count: {
            select: { bookings: true, jobCards: true },
          },
        },
      });

      if (!existing) {
        throw new NotFoundException('Vehicle not found');
      }

      if (existing._count.bookings > 0 || existing._count.jobCards > 0) {
        throw new ConflictException(
          'Cannot delete a vehicle with existing bookings or job cards',
        );
      }

      await tx.vehicle.delete({
        where: { id: vehicleId },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'VEHICLE_DELETED',
          entityType: 'VEHICLE',
          entityId: vehicleId,
          diff: {
            before: {
              customerId: existing.customerId,
              licensePlate: existing.licensePlate,
              make: existing.make,
              model: existing.model,
            },
            after: null,
          },
        },
        tx,
      );

      return { deleted: true, id: vehicleId };
    });
  }
}