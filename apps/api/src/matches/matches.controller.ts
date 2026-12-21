import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Match } from '@jobmatch/shared';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { MatchesService } from './matches.service';

@ApiTags('matches')
@ApiBearerAuth()
@Controller('matches')
export class MatchesController {
  constructor(private readonly matches: MatchesService) {}

  /** Recompute every score (also done after a confirmed CV or changed preferences). */
  @Post('recompute')
  @HttpCode(202)
  recompute(): Promise<{ queued: true }> {
    return this.matches.recompute('manual');
  }

  /** Score, breakdown, matched / missing skills; asks for the explanation the first time. */
  @Get(':jobId')
  get(@CurrentUser() user: AuthUser, @Param('jobId') jobId: string): Promise<Match> {
    return this.matches.get(user.id, jobId);
  }
}
