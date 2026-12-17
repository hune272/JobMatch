import { Controller, Get, NotFoundException } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Me } from '@jobmatch/shared';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  async me(@CurrentUser() auth: AuthUser): Promise<Me> {
    const user = await this.users.findById(auth.id);
    if (!user) throw new NotFoundException();
    return { id: String(user._id), email: user.email, createdAt: user.createdAt.toISOString() };
  }
}
