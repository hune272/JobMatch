import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  JobImportSchema,
  JobListQuerySchema,
  type Job,
  type JobImport,
  type JobListQuery,
  type JobListResponse,
} from '@jobmatch/shared';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { JobsService } from './jobs.service';

@ApiTags('jobs')
@ApiBearerAuth()
@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  /** q, city, remote, seniority, skills (comma list), source, company, postedAfter, sort, page. */
  @Get()
  list(
    @Query(new ZodValidationPipe(JobListQuerySchema)) query: JobListQuery,
  ): Promise<JobListResponse> {
    return this.jobs.list(query);
  }

  /** { url } or { text }; LinkedIn, eJobs and BestJobs need the pasted text. 202: poll GET /jobs/:id. */
  @Post('import')
  @HttpCode(202)
  import(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(JobImportSchema)) body: JobImport,
  ): Promise<Job> {
    return this.jobs.import(user.id, body);
  }

  @Get(':id')
  get(@Param('id') id: string): Promise<Job> {
    return this.jobs.get(id);
  }
}
