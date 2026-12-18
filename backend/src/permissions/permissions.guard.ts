import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsService } from './permissions.service.js';
import {
  PERMISSION_KEY,
  type RequiredPermission,
} from './decorators/require-permission.decorator.js';
import type { AuthUser } from '../auth/decorators/current-user.decorator.js';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissionsService: PermissionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<RequiredPermission>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!required) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user: AuthUser | undefined = request.user;

    if (!user) {
      throw new ForbiddenException('Missing authenticated user');
    }

    const branchId: string | undefined =
      request.params?.branchId ?? request.body?.branchId ?? request.query?.branchId;

    const allowed = await this.permissionsService.hasPermission(
      user.tenantId,
      user.role,
      required.featureKey,
      required.level,
      branchId,
    );

    if (!allowed) {
      throw new ForbiddenException(
        `Insufficient permission for "${required.featureKey}" (requires ${required.level})`,
      );
    }

    return true;
  }
}