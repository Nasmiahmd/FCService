import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, BookingStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  CreateBookingDto,
  QueryBookingsDto,
  UpdateBookingDto,
} from './dto/booking.dto.js';

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private toTimeDate(time: string): Date {
    const [hours, minutes] = time.split(':').map(Number);
    return new Date(Date.UTC(1970, 0, 1, hours, minutes, 0, 0));
  }

  private formatTime(date: Date): string {
    return date.toISOString().slice(11, 16); // "HH:mm"
  }

  private formatBooking<T extends { startTime: Date; endTime: Date }>(row: T) {
    return {
      ...row,
      startTime: this.formatTime(row.startTime),
      endTime: this.formatTime(row.endTime),
    };
  }

  private isExclusionConstraintError(err: unknown): boolean {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      const code = (err.meta as { code?: string } | undefined)?.code;
      return code === '23P01' || err.message.includes('23P01');
    }
    return false;
  }

  async create(tenantId: string, actorUserId: string, dto: CreateBookingDto) {
    if (dto.startTime >= dto.endTime) {
      throw new BadRequestException('startTime must be earlier than endTime');
    }

    const bookingDate = new Date(dto.bookingDate);
    const startTime = this.toTimeDate(dto.startTime);
    const endTime = this.toTimeDate(dto.endTime);

    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        const branch = await tx.branch.findFirst({
          where: { id: dto.branchId, tenantId },
          select: { id: true },
        });
        if (!branch) {
          throw new NotFoundException('Branch not found');
        }

        const customer = await tx.customer.findFirst({
          where: { id: dto.customerId, tenantId },
          select: { id: true },
        });
        if (!customer) {
          throw new NotFoundException('Customer not found');
        }

        const vehicle = await tx.vehicle.findFirst({
          where: {
            id: dto.vehicleId,
            customerId: dto.customerId,
            customer: { tenantId },
          },
          select: { id: true },
        });
        if (!vehicle) {
          throw new NotFoundException(
            'Vehicle not found for the specified customer',
          );
        }

        if (dto.bayId) {
          const bay = await tx.bay.findFirst({
            where: { id: dto.bayId, branchId: dto.branchId, isActive: true },
            select: { id: true },
          });
          if (!bay) {
            throw new NotFoundException('Active bay not found in this branch');
          }

          // Overlap check: existing.startTime < new.endTime AND existing.endTime > new.startTime
          const conflict = await tx.booking.findFirst({
            where: {
              branchId: dto.branchId,
              bayId: dto.bayId,
              bookingDate,
              status: { not: 'CANCELLED' },
              startTime: { lt: endTime },
              endTime: { gt: startTime },
            },
            select: { id: true, startTime: true, endTime: true },
          });

          if (conflict) {
            throw new ConflictException(
              `Bay is already booked from ${this.formatTime(conflict.startTime)} to ${this.formatTime(conflict.endTime)} on ${dto.bookingDate}`,
            );
          }
        }

        const booking = await tx.booking.create({
          data: {
            tenantId,
            branchId: dto.branchId,
            customerId: dto.customerId,
            vehicleId: dto.vehicleId,
            bayId: dto.bayId,
            bookingDate,
            startTime,
            endTime,
            status: 'CONFIRMED',
          },
          include: {
            branch: { select: { id: true, name: true, code: true } },
            customer: { select: { id: true, fullName: true, phone: true } },
            vehicle: {
              select: { id: true, licensePlate: true, make: true, model: true },
            },
            bay: { select: { id: true, name: true } },
          },
        });

        await this.auditService.log(
          {
            tenantId,
            actorUserId,
            action: 'BOOKING_CREATED',
            entityType: 'BOOKING',
            entityId: booking.id,
            diff: {
              after: {
                branchId: booking.branchId,
                bayId: booking.bayId,
                customerId: booking.customerId,
                vehicleId: booking.vehicleId,
                bookingDate: dto.bookingDate,
                startTime: dto.startTime,
                endTime: dto.endTime,
                status: booking.status,
              },
            },
          },
          tx,
        );

        return this.formatBooking(booking);
      });
    } catch (err) {
      if (this.isExclusionConstraintError(err)) {
        throw new ConflictException(
          'This bay is already booked during the selected time slot',
        );
      }
      throw err;
    }
  }

  async findAll(tenantId: string, query: QueryBookingsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;

    const where: Prisma.BookingWhereInput = {
      branch: { tenantId },
      ...(query.branchId && { branchId: query.branchId }),
      ...(query.bayId && { bayId: query.bayId }),
      ...(query.customerId && { customerId: query.customerId }),
      ...(query.vehicleId && { vehicleId: query.vehicleId }),
      ...(query.status && { status: query.status }),
      ...(query.date && { bookingDate: new Date(query.date) }),
      ...(!query.date &&
        (query.from || query.to) && {
          bookingDate: {
            ...(query.from && { gte: new Date(query.from) }),
            ...(query.to && { lte: new Date(query.to) }),
          },
        }),
    };

    return this.prisma.withTenant(tenantId, async (tx) => {
      const items = await tx.booking.findMany({
        where,
        include: {
          branch: { select: { id: true, name: true, code: true } },
          customer: { select: { id: true, fullName: true, phone: true } },
          vehicle: {
            select: { id: true, licensePlate: true, make: true, model: true },
          },
          bay: { select: { id: true, name: true } },
        },
        orderBy: [{ bookingDate: 'asc' }, { startTime: 'asc' }],
        skip,
        take: limit,
      });

      const total = await tx.booking.count({ where });

      return {
        items: items.map((item) => this.formatBooking(item)),
        meta: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      };
    });
  }

  async findOne(tenantId: string, bookingId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const booking = await tx.booking.findFirst({
        where: { id: bookingId, branch: { tenantId } },
        include: {
          branch: { select: { id: true, name: true, code: true } },
          customer: {
            select: { id: true, fullName: true, phone: true, email: true },
          },
          vehicle: true,
          bay: { select: { id: true, name: true } },
        },
      });

      if (!booking) {
        throw new NotFoundException('Booking not found');
      }

      return this.formatBooking(booking);
    });
  }

  async update(
    tenantId: string,
    actorUserId: string,
    bookingId: string,
    dto: UpdateBookingDto,
  ) {
    try {
      return await this.prisma.withTenant(tenantId, async (tx) => {
        const existing = await tx.booking.findFirst({
          where: { id: bookingId, branch: { tenantId } },
        });

        if (!existing) {
          throw new NotFoundException('Booking not found');
        }

        const nextBayId = dto.bayId !== undefined ? dto.bayId : existing.bayId;
        const nextDate = dto.bookingDate
          ? new Date(dto.bookingDate)
          : existing.bookingDate;
        const nextStartStr =
          dto.startTime ?? this.formatTime(existing.startTime);
        const nextEndStr = dto.endTime ?? this.formatTime(existing.endTime);
        const nextStatus: BookingStatus = dto.status ?? existing.status;

        if (nextStartStr >= nextEndStr) {
          throw new BadRequestException(
            'startTime must be earlier than endTime',
          );
        }

        const nextStart = this.toTimeDate(nextStartStr);
        const nextEnd = this.toTimeDate(nextEndStr);

        if (dto.bayId) {
          const bay = await tx.bay.findFirst({
            where: {
              id: dto.bayId,
              branchId: existing.branchId,
              isActive: true,
            },
            select: { id: true },
          });
          if (!bay) {
            throw new NotFoundException('Active bay not found in this branch');
          }
        }

        if (nextBayId && nextStatus !== 'CANCELLED') {
          const conflict = await tx.booking.findFirst({
            where: {
              id: { not: bookingId },
              branchId: existing.branchId,
              bayId: nextBayId,
              bookingDate: nextDate,
              status: { not: 'CANCELLED' },
              startTime: { lt: nextEnd },
              endTime: { gt: nextStart },
            },
            select: { id: true, startTime: true, endTime: true },
          });

          if (conflict) {
            throw new ConflictException(
              `Bay is already booked from ${this.formatTime(conflict.startTime)} to ${this.formatTime(conflict.endTime)}`,
            );
          }
        }

        const data: Prisma.BookingUncheckedUpdateInput = {
          ...(dto.bayId !== undefined && { bayId: dto.bayId }),
          ...(dto.bookingDate !== undefined && { bookingDate: nextDate }),
          ...(dto.startTime !== undefined && { startTime: nextStart }),
          ...(dto.endTime !== undefined && { endTime: nextEnd }),
          ...(dto.status !== undefined && {
            status: nextStatus,
          }),
        };

        const updated = await tx.booking.update({
          where: { id: bookingId },
          data,
          include: {
            branch: { select: { id: true, name: true, code: true } },
            customer: { select: { id: true, fullName: true, phone: true } },
            vehicle: {
              select: { id: true, licensePlate: true, make: true, model: true },
            },
            bay: { select: { id: true, name: true } },
          },
        });

        await this.auditService.log(
          {
            tenantId,
            actorUserId,
            action: 'BOOKING_UPDATED',
            entityType: 'BOOKING',
            entityId: bookingId,
            diff: {
              before: {
                bayId: existing.bayId,
                startTime: this.formatTime(existing.startTime),
                endTime: this.formatTime(existing.endTime),
                status: existing.status,
              },
              after: {
                bayId: updated.bayId,
                startTime: nextStartStr,
                endTime: nextEndStr,
                status: updated.status,
              },
            },
          },
          tx,
        );

        return this.formatBooking(updated);
      });
    } catch (err) {
      if (this.isExclusionConstraintError(err)) {
        throw new ConflictException(
          'This bay is already booked during the selected time slot',
        );
      }
      throw err;
    }
  }

  async cancel(tenantId: string, actorUserId: string, bookingId: string) {
    return this.update(tenantId, actorUserId, bookingId, {
      status: BookingStatus.CANCELLED,
    });
  }
}
