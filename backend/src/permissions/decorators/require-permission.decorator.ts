import { SetMetadata } from '@nestjs/common';
import { AccessLevel } from '../../generated/prisma/client.js';

export const PERMISSION_KEY = 'required_permission';

export interface RequiredPermission {
  featureKey: string;
  level: AccessLevel;
}

export const RequirePermission = (
  featureKey: string,
  level: AccessLevel = AccessLevel.READ,
) => SetMetadata(PERMISSION_KEY, { featureKey, level } satisfies RequiredPermission);