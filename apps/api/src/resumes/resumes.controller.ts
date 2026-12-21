import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import {
  ParsedResumeSchema,
  RESUME_MAX_BYTES,
  type ParsedResume,
  type Resume,
  type ResumeStatusResponse,
} from '@jobmatch/shared';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ResumesService, type UploadedCv } from './resumes.service';
import { MatchesService } from '../matches/matches.service';

@ApiTags('resumes')
@ApiBearerAuth()
@Controller('resumes')
export class ResumesController {
  constructor(
    private readonly resumes: ResumesService,
    private readonly matches: MatchesService,
  ) {}

  /** Multipart upload, field "file": PDF or DOCX, max 5 MB (bigger → 413). Kept in memory. */
  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: RESUME_MAX_BYTES, files: 1 },
    }),
  )
  upload(@CurrentUser() user: AuthUser, @UploadedFile() file?: UploadedCv): Promise<Resume> {
    return this.resumes.upload(user.id, file);
  }

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<Resume[]> {
    return this.resumes.list(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<Resume> {
    return this.resumes.get(user.id, id);
  }

  @Get(':id/status')
  status(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<ResumeStatusResponse> {
    return this.resumes.status(user.id, id);
  }

  @Patch(':id/parsed')
  updateParsed(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ParsedResumeSchema)) body: ParsedResume,
  ): Promise<Resume> {
    return this.resumes.updateParsed(user.id, id, body);
  }

  /** Makes this version the active profile; every score is recomputed for it. */
  @Post(':id/confirm')
  @HttpCode(200)
  async confirm(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<Resume> {
    const resume = await this.resumes.confirm(user.id, id);
    await this.matches.recompute('profile');
    return resume;
  }
}
