import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ApplicationCreateSchema,
  ApplicationPatchSchema,
  type Application,
  type ApplicationCreate,
  type ApplicationPatch,
} from '@jobmatch/shared';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ApplicationsService } from './applications.service';

@ApiTags('applications')
@ApiBearerAuth()
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly apps: ApplicationsService) {}

  /** Tracker cards; ?jobId= for one job. */
  @Get()
  list(@CurrentUser() user: AuthUser, @Query('jobId') jobId?: string): Promise<Application[]> {
    return this.apps.list(user.id, jobId);
  }

  /** { jobId, status?, notes? } — 409 when the job is already in the tracker. */
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(ApplicationCreateSchema)) body: ApplicationCreate,
  ): Promise<Application> {
    return this.apps.create(user.id, body);
  }

  /** Status (kept in history), notes, appliedAt, nextAt. */
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ApplicationPatchSchema)) body: ApplicationPatch,
  ): Promise<Application> {
    return this.apps.update(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.apps.remove(user.id, id);
  }

  /** CV advice for this job, from your profile only. 202: poll until tailorStatus is "ready". */
  @Post(':id/tailor')
  @HttpCode(202)
  tailor(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<Application> {
    return this.apps.tailor(user.id, id);
  }
}
