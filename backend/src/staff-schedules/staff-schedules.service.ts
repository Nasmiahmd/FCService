import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  CreateStaffScheduleDto,
  QueryStaffSchedulesDto,
  UpdateStaffScheduleDto,
} from './dto/staff-schedule.dto.js';

@Injectable()
export class StaffSchedulesService {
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

  async create(
    tenantId: string,
    actorUserId: string,
    dto: CreateStaffScheduleDto,
  ) {
    if (dto.startTime >= dto.endTime) {
      throw new BadRequestException('startTime must be earlier than endTime');
    }

    const isRecurring = dto.specificDate ? false : (dto.isRecurring ?? true);

    return this.prisma.withTenant(tenantId, async (tx) => {
      const user = await tx.user.findFirst({
        where: { id: dto.userId, tenantId },
        select: { id: true },
      });
      if (!user) {
        throw new NotFoundException('User not found');
      }

      const branch = await tx.branch.findFirst({
        where: { id: dto.branchId, tenantId },
        select: { id: true },
      });
      if (!branch) {
        throw new NotFoundException('Branch not found');
      }

      const schedule = await tx.staffBranchSchedule.create({
        data: {
          tenantId,
          userId: dto.userId,
          branchId: dto.branchId,
          dayOfWeek: dto.specificDate
            ? new Date(dto.specificDate).getUTCDay()
            : dto.dayOfWeek,
          specificDate: dto.specificDate ? new Date(dto.specificDate) : null,
          isRecurring,
          isAvailable: dto.isAvailable ?? true,
          startTime: this.toTimeDate(dto.startTime),
          endTime: this.toTimeDate(dto.endTime),
        },
        include: {
          user: { select: { id: true, fullName: true, role: true } },
          branch: { select: { id: true, name: true, code: true } },
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'STAFF_SCHEDULE_CREATED',
          entityType: 'STAFF_BRANCH_SCHEDULE',
          entityId: schedule.id,
          diff: {
            after: {
              userId: schedule.userId,
              branchId: schedule.branchId,
              dayOfWeek: schedule.dayOfWeek,
              specificDate: dto.specificDate ?? null,
              isRecurring: schedule.isRecurring,
              isAvailable: schedule.isAvailable,
              startTime: dto.startTime,
              endTime: dto.endTime,
            },
          },
        },
        tx,
      );

      return {
        ...schedule,
        startTime: this.formatTime(schedule.startTime),
        endTime: this.formatTime(schedule.endTime),
      };
    });
  }

  async findAll(tenantId: string, query: QueryStaffSchedulesDto) {
    const where: Prisma.StaffBranchScheduleWhereInput = {
      tenantId,
      ...(query.branchId && { branchId: query.branchId }),
      ...(query.userId && { userId: query.userId }),
      ...(query.dayOfWeek !== undefined && { dayOfWeek: query.dayOfWeek }),
      ...(query.specificDate && {
        specificDate: new Date(query.specificDate),
      }),
    };

    const schedules = await this.prisma.withTenant(tenantId, (tx) =>
      tx.staffBranchSchedule.findMany({
        where,
        include: {
          user: { select: { id: true, fullName: true, role: true } },
          branch: { select: { id: true, name: true, code: true } },
        },
        orderBy: [
          { branchId: 'asc' },
          { dayOfWeek: 'asc' },
          { startTime: 'asc' },
        ],
      }),
    );

    return schedules.map((s) => ({
      ...s,
      startTime: this.formatTime(s.startTime),
      endTime: this.formatTime(s.endTime),
    }));
  }

  /**
   * Returns effective staff availability for a specific branch and date.
   * Date-specific overrides take precedence over recurring weekly shifts.
   */
  async getEffectiveForDate(
    tenantId: string,
    branchId: string,
    dateStr: string,
  ) {
    const targetDate = new Date(dateStr);
    const dayOfWeek = targetDate.getUTCDay();

    const rows = await this.prisma.withTenant(tenantId, (tx) =>
      tx.staffBranchSchedule.findMany({
        where: {
          tenantId,
          branchId,
          OR: [
            { specificDate: targetDate },
            { isRecurring: true, dayOfWeek, specificDate: null },
          ],
        },
        include: {
          user: { select: { id: true, fullName: true, role: true } },
        },
        orderBy: { startTime: 'asc' },
      }),
    );

    // Group by user: if user has a specificDate override, ignore recurring entries
    const byUser = new Map<string, typeof rows>();
    for (const row of rows) {
      const list = byUser.get(row.userId) ?? [];
      list.push(row);
      byUser.set(row.userId, list);
    }

    const result: Array<{
      id: string;
      userId: string;
      user: { id: string; fullName: string; role: string };
      isOverride: boolean;
      isAvailable: boolean;
      startTime: string;
      endTime: string;
    }> = [];

    for (const userRows of byUser.values()) {
      const overrides = userRows.filter((r) => r.specificDate !== null);
      const effective = overrides.length > 0 ? overrides : userRows;

      for (const r of effective) {
        result.push({
          id: r.id,
          userId: r.userId,
          user: r.user,
          isOverride: r.specificDate !== null,
          isAvailable: r.isAvailable,
          startTime: this.formatTime(r.startTime),
          endTime: this.formatTime(r.endTime),
        });
      }
    }

    return result;
  }

  async update(
    tenantId: string,
    actorUserId: string,
    id: string,
    dto: UpdateStaffScheduleDto,
  ) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.staffBranchSchedule.findFirst({
        where: { id, tenantId },
      });

      if (!existing) {
        throw new NotFoundException('Staff schedule not found');
      }

      const nextStart = dto.startTime ?? this.formatTime(existing.startTime);
      const nextEnd = dto.endTime ?? this.formatTime(existing.endTime);

      if (nextStart >= nextEnd) {
        throw new BadRequestException('startTime must be earlier than endTime');
      }

      const updated = await tx.staffBranchSchedule.update({
        where: { id },
        data: {
          ...(dto.dayOfWeek !== undefined && { dayOfWeek: dto.dayOfWeek }),
          ...(dto.specificDate !== undefined && {
            specificDate: dto.specificDate ? new Date(dto.specificDate) : null,
          }),
          ...(dto.isRecurring !== undefined && { isRecurring: dto.isRecurring }),
          ...(dto.isAvailable !== undefined && { isAvailable: dto.isAvailable }),
          ...(dto.startTime !== undefined && {
            startTime: this.toTimeDate(dto.startTime),
          }),
          ...(dto.endTime !== undefined && {
            endTime: this.toTimeDate(dto.endTime),
          }),
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'STAFF_SCHEDULE_UPDATED',
          entityType: 'STAFF_BRANCH_SCHEDULE',
          entityId: id,
          diff: {
            before: {
              dayOfWeek: existing.dayOfWeek,
              isAvailable: existing.isAvailable,
              startTime: this.formatTime(existing.startTime),
              endTime: this.formatTime(existing.endTime),
            },
            after: {
              dayOfWeek: updated.dayOfWeek,
              isAvailable: updated.isAvailable,
              startTime: nextStart,
              endTime: nextEnd,
            },
          },
        },
        tx,
      );

      return {
        ...updated,
        startTime: nextStart,
        endTime: nextEnd,
      };
    });
  }

  async remove(tenantId: string, actorUserId: string, id: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.staffBranchSchedule.findFirst({
        where: { id, tenantId },
      });

      if (!existing) {
        throw new NotFoundException('Staff schedule not found');
      }

      await tx.staffBranchSchedule.delete({
        where: { id },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'STAFF_SCHEDULE_DELETED',
          entityType: 'STAFF_BRANCH_SCHEDULE',
          entityId: id,
          diff: {
            before: {
              userId: existing.userId,
              branchId: existing.branchId,
              dayOfWeek: existing.dayOfWeek,
              startTime: this.formatTime(existing.startTime),
              endTime: this.formatTime(existing.endTime),
            },
            after: null,
          },
        },
        tx,
      );

      return { deleted: true, id };
    });
  }
}