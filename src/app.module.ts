import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { HealthController } from './health.controller';
import { OrganizationsModule } from './organizations/organizations.module';
import { DepartmentsModule } from './departments/departments.module';
import { PositionsModule } from './positions/positions.module';

@Module({
  imports: [DatabaseModule, OrganizationsModule, DepartmentsModule, PositionsModule],
  controllers: [HealthController],
})
export class AppModule {}
