import { Module } from '@nestjs/common';
import { StaffSchedulesController } from './staff-schedules.controller.js';
import { StaffSchedulesService } from './staff-schedules.service.js';

@Module({
  controllers: [StaffSchedulesController],
  providers: [StaffSchedulesService],
  exports: [StaffSchedulesService],
})
export class StaffSchedulesModule {}