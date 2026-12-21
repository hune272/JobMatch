import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  LearningPatchSchema,
  type LearningPatch,
  type LearningPlan,
  type RecommendationsResponse,
  type SkillGapsResponse,
} from '@jobmatch/shared';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { RecommendationsService } from './recommendations.service';

@ApiTags('recommendations')
@ApiBearerAuth()
@Controller('recommendations')
export class RecommendationsController {
  constructor(private readonly service: RecommendationsService) {}

  /** "Aplică acum", "Aproape" and companies to watch, from your scores. */
  @Get()
  list(@CurrentUser() user: AuthUser): Promise<RecommendationsResponse> {
    return this.service.recommendations(user.id);
  }

  /** Missing required skills in the jobs in your area, by how much they would help. */
  @Get('skill-gaps')
  gaps(@CurrentUser() user: AuthUser): Promise<SkillGapsResponse> {
    return this.service.skillGaps(user.id);
  }
}

@ApiTags('recommendations')
@ApiBearerAuth()
@Controller('skill-gaps')
export class LearningController {
  constructor(private readonly service: RecommendationsService) {}

  /** Official docs, steps and a project idea; planStatus "pending" while the LLM writes it. */
  @Get(':skill/plan')
  plan(
    @CurrentUser() user: AuthUser,
    @Param('skill') skill: string,
    @Query('refresh') refresh?: string,
  ): Promise<LearningPlan> {
    return this.service.plan(user.id, skill, refresh === 'true' || refresh === '1');
  }

  /** { status: "to-learn" | "learning" | "learned" } */
  @Patch(':skill')
  status(
    @CurrentUser() user: AuthUser,
    @Param('skill') skill: string,
    @Body(new ZodValidationPipe(LearningPatchSchema)) body: LearningPatch,
  ) {
    return this.service.setStatus(user.id, skill, body.status);
  }

  /** Adds a learned skill to your profile (you confirm it in the web first). */
  @Post(':skill/add-to-profile')
  addToProfile(@CurrentUser() user: AuthUser, @Param('skill') skill: string) {
    return this.service.addToProfile(user.id, skill);
  }
}
