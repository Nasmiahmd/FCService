import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AppConfigModule } from './config/config.module.js';
import { TenantsModule } from './tenants/tenants.module.js';
import { BranchesModule } from './branches/branches.module.js';
import { UsersModule } from './users/users.module.js';
import { PermissionsModule } from './permissions/permissions.module.js';
import { StaffSchedulesModule } from './staff-schedules/staff-schedules.module.js';


@Module({
  imports: [AppConfigModule, PrismaModule, AuthModule, AuditModule, TenantsModule, BranchesModule, UsersModule, PermissionsModule, StaffSchedulesModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
