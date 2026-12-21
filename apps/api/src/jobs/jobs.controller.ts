import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  JobImportSchema,
  JobListQuerySchema,
  SemanticSearchSchema,
  type Job,
  type JobImport,
  type JobListQuery,
  type JobListResponse,
  type SemanticSearch,
  type SemanticSearchResponse,
} from '@jobmatch/shared';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { JobsService } from './jobs.service';

@ApiTags('jobs')
@ApiBearerAuth()
@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  /**
   * q, city, remote, seniority, skills (comma list), source, company, postedAfter, minScore,
   * sort (date | company | score), page. Items carry your score when it is computed.
   */
  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(JobListQuerySchema)) query: JobListQuery,
  ): Promise<JobListResponse> {
    return this.jobs.list(user.id, query);
  }

  /** { query } (free text) or {} for jobs closest to your profile. Atlas Vector Search. */
  @Post('search/semantic')
  @HttpCode(200)
  semantic(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(SemanticSearchSchema)) body: SemanticSearch,
  ): Promise<SemanticSearchResponse> {
    return this.jobs.semantic(user.id, body);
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
