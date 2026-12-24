import {
  Controller,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Queue } from 'bullmq';
import { HydratedDocument, Model } from 'mongoose';
import {
  INGEST_ALL_JOB,
  JOBS_QUEUE,
  RUNNABLE_SOURCES,
  SOURCE_META,
  SOURCE_RUN_JOB,
  compact,
  robotsDisabledReason,
  type AtsKind,
  type RunnableSource,
  type RunStatus,
  type SourceInfo,
  type SourceRun as SourceRunDto,
  type SourceRunJob,
} from '@jobmatch/shared';
import { Company } from '../companies/company.schema';
import { CompaniesModule } from '../companies/companies.module';

/** The API's read view of sourceRuns (written by the worker). */
@Schema({ collection: 'sourceRuns', strict: false })
export class SourceRun {
  @Prop() source!: RunnableSource;
  @Prop() company?: string;
  @Prop() trigger!: 'schedule' | 'manual' | 'follow';
  @Prop() status!: RunStatus;
  @Prop() startedAt!: Date;
  @Prop() finishedAt?: Date;
  @Prop() fetched!: number;
  @Prop() inserted!: number;
  @Prop() updated!: number;
  @Prop() expired!: number;
  @Prop() duplicates!: number;
  /** "errors" is reserved by Mongoose: the worker stores them as messages. */
  @Prop({ type: [String] }) messages!: string[];
}
export const SourceRunSchema = SchemaFactory.createForClass(SourceRun);

function toRunDto(doc: HydratedDocument<SourceRun>): SourceRunDto {
  return compact({
    id: String(doc._id),
    source: doc.source,
    company: doc.company,
    trigger: doc.trigger,
    status: doc.status,
    startedAt: new Date(doc.startedAt).toISOString(),
    finishedAt: doc.finishedAt ? new Date(doc.finishedAt).toISOString() : undefined,
    fetched: doc.fetched ?? 0,
    inserted: doc.inserted ?? 0,
    updated: doc.updated ?? 0,
    expired: doc.expired ?? 0,
    duplicates: doc.duplicates ?? 0,
    errors: doc.messages ?? [],
  });
}

const isRunnable = (name: string): name is RunnableSource =>
  (RUNNABLE_SOURCES as readonly string[]).includes(name);

@Injectable()
export class SourcesService {
  constructor(
    @InjectModel(SourceRun.name) private readonly runs: Model<SourceRun>,
    @InjectModel(Company.name) private readonly companies: Model<Company>,
    @InjectQueue(JOBS_QUEUE) private readonly queue: Queue,
    private readonly cfg: ConfigService,
  ) {}

  private disabledReason(name: RunnableSource): string | undefined {
    if (name === 'jooble' && !this.cfg.get<string>('JOOBLE_API_KEY')) {
      return 'Lipsește JOOBLE_API_KEY în .env';
    }
    return robotsDisabledReason(name, { STRICT_ROBOTS: this.cfg.get<string>('STRICT_ROBOTS') });
  }

  async list(): Promise<SourceInfo[]> {
    return Promise.all(
      RUNNABLE_SOURCES.map(async (name): Promise<SourceInfo> => {
        const meta = SOURCE_META[name];
        const [last, companies] = await Promise.all([
          this.runs.findOne({ source: name }).sort({ startedAt: -1 }).exec(),
          meta.kind === 'ats'
            ? this.companies
                .countDocuments({ ats: name as AtsKind, 'followedBy.0': { $exists: true } })
                .exec()
            : Promise.resolve(undefined),
        ]);
        const disabledReason = this.disabledReason(name);
        return compact({
          name,
          label: meta.label,
          kind: meta.kind as 'ats' | 'feed',
          enabled: !disabledReason,
          disabledReason,
          companies,
          lastRun: last ? toRunDto(last) : undefined,
        });
      }),
    );
  }

  /** One source, or "all" (every enabled source, as the 6-hour schedule does). */
  async run(name: string): Promise<{ queued: true }> {
    if (name === 'all') {
      await this.queue.add(
        INGEST_ALL_JOB,
        { trigger: 'manual' },
        { removeOnComplete: 50, removeOnFail: 50 },
      );
      return { queued: true };
    }
    if (!isRunnable(name)) throw new NotFoundException(`Sursă necunoscută: ${name}`);
    await this.queue.add(
      SOURCE_RUN_JOB,
      { source: name, trigger: 'manual' } satisfies SourceRunJob,
      { removeOnComplete: 200, removeOnFail: 200 },
    );
    return { queued: true };
  }

  async listRuns(source?: string, limit = 20): Promise<SourceRunDto[]> {
    const filter = source && isRunnable(source) ? { source } : {};
    const docs = await this.runs
      .find(filter)
      .sort({ startedAt: -1 })
      .limit(Math.min(Math.max(1, limit), 100))
      .exec();
    return docs.map(toRunDto);
  }
}

@ApiTags('sources')
@ApiBearerAuth()
@Controller('sources')
export class SourcesController {
  constructor(private readonly sources: SourcesService) {}

  /** Every source: enabled or why not, followed companies (ATS), last run. */
  @Get()
  list(): Promise<SourceInfo[]> {
    return this.sources.list();
  }

  @Get('runs')
  runs(@Query('source') source?: string, @Query('limit') limit?: string): Promise<SourceRunDto[]> {
    return this.sources.listRuns(source, limit ? Number(limit) || 20 : 20);
  }

  /** Queues a run now (responses stay cached for HTTP_CACHE_HOURS, 6h by default). */
  @Post(':name/run')
  @HttpCode(202)
  run(@Param('name') name: string): Promise<{ queued: true }> {
    return this.sources.run(name);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([{ name: SourceRun.name, schema: SourceRunSchema }]),
    BullModule.registerQueue({ name: JOBS_QUEUE }),
    CompaniesModule,
  ],
  providers: [SourcesService],
  controllers: [SourcesController],
})
export class SourcesModule {}
