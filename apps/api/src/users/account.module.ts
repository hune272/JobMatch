import { Body, Controller, Delete, Get, Header, Module } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  DeleteAccountSchema,
  type DeleteAccount,
  type DeleteAccountResponse,
} from '@jobmatch/shared';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AccountService } from './account.service';

/** GET /me/export and DELETE /me: your data (GDPR). */
@ApiTags('users')
@ApiBearerAuth()
@Controller('me')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  /** All your data as one JSON file (right of access / portability). */
  @Get('export')
  @Header('Content-Disposition', 'attachment; filename="jobmatch-export.json"')
  export(@CurrentUser() auth: AuthUser) {
    return this.account.export(auth.id);
  }

  /**
   * Deletes the account and everything stored for it (right to erasure). In this single-user app
   * the account from ADMIN_EMAIL is created again, empty, at the next API start.
   */
  @Delete()
  remove(
    @CurrentUser() auth: AuthUser,
    @Body(new ZodValidationPipe(DeleteAccountSchema)) body: DeleteAccount,
  ): Promise<DeleteAccountResponse> {
    return this.account.delete(auth.id, body.password);
  }
}

@Module({ providers: [AccountService], controllers: [AccountController] })
export class AccountModule {}
