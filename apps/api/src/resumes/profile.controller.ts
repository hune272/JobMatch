import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  PreferencesPatchSchema,
  type Preferences,
  type PreferencesPatch,
  type Profile,
} from '@jobmatch/shared';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { UsersService } from '../users/users.service';
import { ResumesService } from './resumes.service';
import { MatchesService } from '../matches/matches.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('me')
export class ProfileController {
  constructor(
    private readonly resumes: ResumesService,
    private readonly users: UsersService,
    private readonly matches: MatchesService,
  ) {}

  /** The active profile (confirmed CV, else the newest parsed one) plus preferences. */
  @Get('profile')
  async profile(@CurrentUser() user: AuthUser): Promise<Profile> {
    const [resume, preferences] = await Promise.all([
      this.resumes.current(user.id),
      this.users.getPreferences(user.id),
    ]);
    return { resume, preferences };
  }

  @Patch('preferences')
  /** Level and place are part of the score: every score is recomputed. */
  async preferences(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(PreferencesPatchSchema)) body: PreferencesPatch,
  ): Promise<Preferences> {
    const prefs = await this.users.updatePreferences(user.id, body);
    await this.matches.recompute('preferences');
    return prefs;
  }
}
