import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service.js';
import { LoginDto, RegisterDto } from './dto/auth.dto.js';

export interface JwtPayload {
  sub: string;      // userId
  tenantId: string;
  email: string;
  role: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto) {
    const existingTenant = await this.prisma.tenant.findUnique({
      where: { slug: dto.tenantSlug },
    });

    if (existingTenant) {
      throw new ConflictException('Tenant slug is already taken');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const { tenant, branch, user } = await this.prisma.$transaction(
      async (tx) => {
        const tenant = await tx.tenant.create({
          data: {
            name: dto.tenantName,
            slug: dto.tenantSlug,
          },
        });

        // Requirement ID-01: Auto-create a default branch ("Rule No.1")
        const branch = await tx.branch.create({
          data: {
            tenantId: tenant.id,
            name: 'Main Branch',
            code: 'MAIN',
            isActive: true,
          },
        });

        const user = await tx.user.create({
          data: {
            tenantId: tenant.id,
            email: dto.email.toLowerCase(),
            fullName: dto.fullName,
            passwordHash,
            role: 'OWNER',
          },
        });

        return { tenant, branch, user };
      },
    );

    const auth = await this.signToken(
      user.id,
      tenant.id,
      user.email,
      user.role,
    );

    return {
      ...auth,
      defaultBranch: {
        id: branch.id,
        name: branch.name,
        code: branch.code,
      },
    };
  }

  async login(dto: LoginDto) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: dto.tenantSlug },
    });

    if (!tenant || !tenant.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Run user lookup inside tenant RLS scope
    const user = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.user.findUnique({
        where: {
          tenantId_email: {
            tenantId: tenant.id,
            email: dto.email.toLowerCase(),
          },
        },
      }),
    );

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.signToken(user.id, tenant.id, user.email, user.role);
  }

  private async signToken(
    userId: string,
    tenantId: string,
    email: string,
    role: string,
  ) {
    const payload: JwtPayload = {
      sub: userId,
      tenantId,
      email,
      role,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      user: {
        id: userId,
        tenantId,
        email,
        role,
      },
    };
  }
}