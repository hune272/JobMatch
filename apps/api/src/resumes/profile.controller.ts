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

@ApiTags('users')
@ApiBearerAuth()
@Controller('me')
export class ProfileController {
  constructor(
    private readonly resumes: ResumesService,
    private readonly users: UsersService,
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
  preferences(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(PreferencesPatchSchema)) body: PreferencesPatch,
  ): Promise<Preferences> {
    return this.users.updatePreferences(user.id, body);
  }
}
