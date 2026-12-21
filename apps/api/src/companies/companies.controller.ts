import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FollowCompanySchema, type Company, type FollowCompany } from '@jobmatch/shared';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CompaniesService } from './companies.service';

@ApiTags('companies')
@ApiBearerAuth()
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  /** The companies you follow, with their ATS and number of active jobs. */
  @Get()
  list(@CurrentUser() user: AuthUser): Promise<Company[]> {
    return this.companies.list(user.id);
  }

  /** { name } and/or { careersUrl }; the worker detects the ATS, then reads the jobs. */
  @Post('follow')
  follow(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(FollowCompanySchema)) body: FollowCompany,
  ): Promise<Company> {
    return this.companies.follow(user.id, body);
  }

  @Delete(':id/follow')
  @HttpCode(204)
  unfollow(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.companies.unfollow(user.id, id);
  }
}
