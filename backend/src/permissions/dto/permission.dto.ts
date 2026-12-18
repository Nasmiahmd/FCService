import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { AccessLevel } from '../../generated/prisma/client.js';

export class UpsertPermissionDto {
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  role: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  featureKey: string;

  @IsEnum(AccessLevel)
  accessLevel: AccessLevel;
}

export class QueryPermissionsDto {
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsOptional()
  @IsString()
  role?: string;

  @IsOptional()
  @IsString()
  featureKey?: string;
}