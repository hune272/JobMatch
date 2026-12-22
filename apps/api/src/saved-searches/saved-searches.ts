import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UnprocessableEntityException,
  Header,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Model, Types } from 'mongoose';
import {
  ALERT_FREQUENCIES,
  JobListQuerySchema,
  buildJobQuery,
  SavedSearchCreateSchema,
  SavedSearchPatchSchema,
  compact,
  type AlertFrequency,
  type SavedSearch,
  type SavedSearchCreate,
  type SavedSearchPatch,
} from '@jobmatch/shared';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { Public } from '../common/public.decorator';
import { Job, JobSchema } from '../jobs/job.schema';

/** Spec: savedSearches. The e-mail alerts themselves come in M5; the frequency is stored now. */
@Schema({ collection: 'savedSearches', timestamps: true })
export class SavedSearchEntity {
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId!: Types.ObjectId;
  @Prop({ required: true }) name!: string;
  @Prop({ type: Object, default: {} }) filters!: Record<string, string>;
  @Prop({ type: String, enum: ALERT_FREQUENCIES, default: 'none' }) alertFrequency!: AlertFrequency;
  @Prop() lastRunAt?: Date;
  /** Written by the worker when it sends the alert e-mail. */
  @Prop() lastAlertAt?: Date;
  createdAt!: Date;
}
export const SavedSearchEntitySchema = SchemaFactory.createForClass(SavedSearchEntity);

const MAX_PER_USER = 20;

/** Same as the worker's: the link in the alert e-mail. */
export function unsubscribeToken(searchId: string, secret: string): string {
  return createHmac('sha256', secret)
    .update(`unsubscribe:${searchId}`)
    .digest('base64url')
    .slice(0, 32);
}
type Doc = Partial<SavedSearchEntity> & { _id: Types.ObjectId };
const oid = (id: string) => new Types.ObjectId(id);

/** The jobs filter of a saved search, or undefined when it no longer validates. */
export function savedSearchFilter(filters: Record<string, string>) {
  const parsed = JobListQuerySchema.safeParse(filters);
  return parsed.success ? buildJobQuery(parsed.data).filter : undefined;
}

@Injectable()
export class SavedSearchesService {
  private readonly log = new Logger(SavedSearchesService.name);

  constructor(
    @InjectModel(SavedSearchEntity.name) private readonly searches: Model<SavedSearchEntity>,
    @InjectModel(Job.name) private readonly jobs: Model<Job>,
    private readonly cfg: ConfigService,
  ) {}

  private async toDto(d: Doc): Promise<SavedSearch> {
    const filter = savedSearchFilter(d.filters ?? {});
    const since = d.lastRunAt ?? d.createdAt ?? new Date(0);
    const newCount = filter
      ? await this.jobs.countDocuments({ ...filter, firstSeenAt: { $gt: since } }).exec()
      : 0;
    return compact({
      id: String(d._id),
      name: d.name ?? '',
      filters: d.filters ?? {},
      alertFrequency: d.alertFrequency ?? 'none',
      lastRunAt: d.lastRunAt ? new Date(d.lastRunAt).toISOString() : undefined,
      newCount,
      createdAt: new Date(d.createdAt ?? 0).toISOString(),
    });
  }

  private async find(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Căutare inexistentă');
    const doc = await this.searches.findOne({ _id: oid(id), userId: oid(userId) }).exec();
    if (!doc) throw new NotFoundException('Căutare inexistentă');
    return doc;
  }

  async list(userId: string): Promise<SavedSearch[]> {
    const docs = (await this.searches
      .find({ userId: oid(userId) })
      .sort({ createdAt: -1 })
      .lean()
      .exec()) as Doc[];
    return Promise.all(docs.map((d) => this.toDto(d)));
  }

  async create(userId: string, body: SavedSearchCreate): Promise<SavedSearch> {
    const filters = Object.fromEntries(
      Object.entries(body.filters).filter(([k, v]) => v !== '' && k !== 'page'),
    );
    if (!savedSearchFilter(filters)) {
      throw new UnprocessableEntityException('Filtrele căutării nu sunt valide.');
    }
    const count = await this.searches.countDocuments({ userId: oid(userId) }).exec();
    if (count >= MAX_PER_USER) {
      throw new UnprocessableEntityException(`Poți salva cel mult ${MAX_PER_USER} căutări.`);
    }
    const doc = await this.searches.create({
      userId: oid(userId),
      name: body.name,
      filters,
      alertFrequency: body.alertFrequency,
      lastRunAt: new Date(),
    });
    if (body.alertFrequency !== 'none') {
      this.log.log(`Alert "${body.name}" (${body.alertFrequency}): e-mails come in M5`);
    }
    return this.toDto(doc.toObject ? (doc.toObject() as Doc) : (doc as unknown as Doc));
  }

  async update(userId: string, id: string, patch: SavedSearchPatch): Promise<SavedSearch> {
    const doc = await this.find(userId, id);
    await this.searches.updateOne({ _id: doc._id }, patch).exec();
    return this.toDto((await this.searches.findById(doc._id).lean().exec()) as Doc);
  }

  /** You opened it: the new-jobs count starts again from now. */
  async seen(userId: string, id: string): Promise<SavedSearch> {
    const doc = await this.find(userId, id);
    await this.searches.updateOne({ _id: doc._id }, { lastRunAt: new Date() }).exec();
    return this.toDto((await this.searches.findById(doc._id).lean().exec()) as Doc);
  }

  /** From the e-mail, without logging in: the token proves the link came from the alert. */
  async unsubscribe(id: string, token: string): Promise<string | null> {
    if (!Types.ObjectId.isValid(id) || !token) return null;
    const secret =
      this.cfg.get<string>('ALERTS_SECRET') ?? this.cfg.get<string>('JWT_ACCESS_SECRET', '');
    const expected = Buffer.from(unsubscribeToken(id, secret));
    const given = Buffer.from(token);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const doc = await this.searches.findById(id).lean().exec();
    if (!doc) return null;
    await this.searches.updateOne({ _id: doc._id }, { alertFrequency: 'none' }).exec();
    return doc.name;
  }

  async remove(userId: string, id: string) {
    const doc = await this.find(userId, id);
    await this.searches.deleteOne({ _id: doc._id }).exec();
  }
}

@ApiTags('saved-searches')
@ApiBearerAuth()
@Controller('saved-searches')
export class SavedSearchesController {
  constructor(private readonly service: SavedSearchesService) {}

  /** Your searches with how many new jobs each has since you last opened it. */
  @Get()
  list(@CurrentUser() user: AuthUser): Promise<SavedSearch[]> {
    return this.service.list(user.id);
  }

  /** { name, filters (the /joburi URL parameters), alertFrequency } */
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(SavedSearchCreateSchema)) body: SavedSearchCreate,
  ): Promise<SavedSearch> {
    return this.service.create(user.id, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(SavedSearchPatchSchema)) body: SavedSearchPatch,
  ): Promise<SavedSearch> {
    return this.service.update(user.id, id, body);
  }

  @Post(':id/seen')
  @HttpCode(200)
  seen(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<SavedSearch> {
    return this.service.seen(user.id, id);
  }

  /** Link in the alert e-mail: turns the alert off (no login; signed link). */
  @Public()
  @Get(':id/unsubscribe')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async unsubscribe(@Param('id') id: string, @Query('token') token: string): Promise<string> {
    const name = await this.service.unsubscribe(id, token ?? '');
    const body = name
      ? `Alerta pentru „${name.replace(/[<>&]/g, '')}” e oprită. O poți porni din nou din Setări.`
      : 'Link invalid sau expirat.';
    return `<!doctype html><meta charset="utf-8"><title>JobMatch</title><p style="font-family:sans-serif">${body}</p>`;
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.service.remove(user.id, id);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SavedSearchEntity.name, schema: SavedSearchEntitySchema },
      { name: Job.name, schema: JobSchema },
    ]),
  ],
  providers: [SavedSearchesService],
  controllers: [SavedSearchesController],
})
export class SavedSearchesModule {}
