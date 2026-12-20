import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { JOBS_QUEUE } from '@jobmatch/shared';
import { Company, CompanySchema } from './company.schema';
import { CompaniesService } from './companies.service';
import { CompaniesController } from './companies.controller';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Company.name, schema: CompanySchema }]),
    BullModule.registerQueue({ name: JOBS_QUEUE }),
  ],
  providers: [CompaniesService],
  controllers: [CompaniesController],
  exports: [MongooseModule],
})
export class CompaniesModule {}
