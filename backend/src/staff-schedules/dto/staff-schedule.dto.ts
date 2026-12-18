import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

const TIME_HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export class CreateStaffScheduleDto {
  @IsUUID()
  userId: string;

  @IsUUID()
  branchId: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek: number; // 0 (Sun) - 6 (Sat)

  @IsOptional()
  @IsDateString()
  specificDate?: string; // e.g. "2026-12-25" for overrides/time off

  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean = true;

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean = true;

  @Matches(TIME_HH_MM_REGEX, { message: 'startTime must be in HH:mm format' })
  startTime: string;

  @Matches(TIME_HH_MM_REGEX, { message: 'endTime must be in HH:mm format' })
  endTime: string;
}

export class UpdateStaffScheduleDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek?: number;

  @IsOptional()
  @IsDateString()
  specificDate?: string | null;

  @IsOptional()
  @IsBoolean()
  isRecurring?: boolean;

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;

  @IsOptional()
  @Matches(TIME_HH_MM_REGEX, { message: 'startTime must be in HH:mm format' })
  startTime?: string;

  @IsOptional()
  @Matches(TIME_HH_MM_REGEX, { message: 'endTime must be in HH:mm format' })
  endTime?: string;
}

export class QueryStaffSchedulesDto {
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek?: number;

  @IsOptional()
  @IsDateString()
  specificDate?: string;
}