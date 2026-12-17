import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  CreateUserDto,
  QueryUsersDto,
  ResetPasswordDto,
  UpdateUserDto,
} from './dto/user.dto.js';

const USER_PUBLIC_SELECT = {
  id: true,
  tenantId: true,
  email: true,
  fullName: true,
  role: true,
  isActive: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async create(tenantId: string, actorUserId: string, dto: CreateUserDto) {
    const email = dto.email.toLowerCase();
    const role = dto.role.toUpperCase();
    const passwordHash = await bcrypt.hash(dto.password, 12);

    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.user.findUnique({
        where: {
          tenantId_email: {
            tenantId,
            email,
          },
        },
        select: { id: true },
      });

      if (existing) {
        throw new ConflictException(
          `A user with email "${email}" already exists in this tenant`,
        );
      }

      const user = await tx.user.create({
        data: {
          tenantId,
          email,
          fullName: dto.fullName,
          passwordHash,
          role,
          isActive: dto.isActive ?? true,
        },
        select: USER_PUBLIC_SELECT,
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'USER_CREATED',
          entityType: 'USER',
          entityId: user.id,
          diff: {
            after: {
              email: user.email,
              fullName: user.fullName,
              role: user.role,
              isActive: user.isActive,
            },
          },
        },
        tx,
      );

      return user;
    });
  }

  async findAll(tenantId: string, query: QueryUsersDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = {
      tenantId,
      ...(query.includeInactive === 'true' ? {} : { isActive: true }),
      ...(query.role && { role: query.role.toUpperCase() }),
      ...(query.search && {
        OR: [
          { fullName: { contains: query.search, mode: 'insensitive' } },
          { email: { contains: query.search, mode: 'insensitive' } },
        ],
      }),
    };

    return this.prisma.withTenant(tenantId, async (tx) => {
      const items = await tx.user.findMany({
        where,
        select: USER_PUBLIC_SELECT,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      });

      const total = await tx.user.count({ where });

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

  async findOne(tenantId: string, userId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const user = await tx.user.findFirst({
        where: { id: userId, tenantId },
        select: {
          ...USER_PUBLIC_SELECT,
          schedules: {
            include: {
              branch: {
                select: { id: true, name: true, code: true },
              },
            },
            orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
          },
        },
      });

      if (!user) {
        throw new NotFoundException('User not found');
      }

      return user;
    });
  }

  async update(
    tenantId: string,
    actorUserId: string,
    userId: string,
    dto: UpdateUserDto,
  ) {
    if (actorUserId === userId && dto.isActive === false) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.user.findFirst({
        where: { id: userId, tenantId },
        select: USER_PUBLIC_SELECT,
      });

      if (!existing) {
        throw new NotFoundException('User not found');
      }

      const normalizedRole = dto.role?.toUpperCase();

      const updated = await tx.user.update({
        where: { id: userId },
        data: {
          ...(dto.fullName !== undefined && { fullName: dto.fullName }),
          ...(normalizedRole !== undefined && { role: normalizedRole }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        },
        select: USER_PUBLIC_SELECT,
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'USER_UPDATED',
          entityType: 'USER',
          entityId: userId,
          diff: {
            before: {
              fullName: existing.fullName,
              role: existing.role,
              isActive: existing.isActive,
            },
            after: {
              fullName: updated.fullName,
              role: updated.role,
              isActive: updated.isActive,
            },
          },
        },
        tx,
      );

      return updated;
    });
  }

  async resetPassword(
    tenantId: string,
    actorUserId: string,
    userId: string,
    dto: ResetPasswordDto,
  ) {
    const passwordHash = await bcrypt.hash(dto.newPassword, 12);

    return this.prisma.withTenant(tenantId, async (tx) => {
      const existing = await tx.user.findFirst({
        where: { id: userId, tenantId },
        select: { id: true, email: true },
      });

      if (!existing) {
        throw new NotFoundException('User not found');
      }

      await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId,
          action: 'USER_PASSWORD_RESET',
          entityType: 'USER',
          entityId: userId,
          diff: { email: existing.email },
        },
        tx,
      );

      return { updated: true, userId };
    });
  }

  async deactivate(tenantId: string, actorUserId: string, userId: string) {
    return this.update(tenantId, actorUserId, userId, { isActive: false });
  }
}