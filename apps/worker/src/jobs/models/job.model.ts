import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import {
  ENRICHMENT_STATES,
  IMPORT_STATUSES,
  JOB_SENIORITIES,
  JOB_SOURCES,
  type EnrichmentState,
  type ImportStatus,
  type JobLocation,
  type JobRequirements,
  type JobSeniority,
  type JobSource,
  type Salary,
} from '@jobmatch/shared';

/** The "jobs" collection. The worker writes it (and owns its indexes); the API reads it. */
@Schema({ collection: 'jobs', timestamps: true })
export class JobEntity {
  @Prop({ type: String, enum: JOB_SOURCES, required: true }) source!: JobSource;
  @Prop({ required: true }) sourceId!: string;
  @Prop({ required: true }) url!: string;
  @Prop({ required: true }) company!: string;
  /** flatText(company): for filters and per-company dedup. */
  @Prop({ index: true }) companyKey!: string;
  @Prop({ type: Types.ObjectId }) companyId?: Types.ObjectId;
  @Prop({ required: true }) title!: string;
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) location!: JobLocation;
  @Prop({ type: String, enum: JOB_SENIORITIES }) seniority?: JobSeniority;
  @Prop({ default: '' }) description!: string;
  @Prop({ type: MongooseSchema.Types.Mixed }) requirements?: JobRequirements;
  /** Canonical skills (must, nice and taxonomy keywords): the skills filter uses it. */
  @Prop({ type: [String], default: [] }) skills!: string[];
  @Prop({ type: MongooseSchema.Types.Mixed }) salary?: Salary;
  @Prop() postedAt?: Date;
  @Prop({ required: true }) firstSeenAt!: Date;
  @Prop({ required: true }) lastSeenAt!: Date;
  @Prop({ default: false }) expired!: boolean;
  @Prop() expiredAt?: Date;
  @Prop({ index: true }) fingerprint!: string;
  @Prop({ type: Types.ObjectId }) duplicateOf?: Types.ObjectId;
  @Prop({ type: [Number], select: false, default: undefined }) embedding?: number[];
  @Prop({ type: String, enum: ENRICHMENT_STATES, default: 'keywords' })
  enrichment!: EnrichmentState;
  @Prop({ type: String, enum: IMPORT_STATUSES }) importStatus?: ImportStatus;
  @Prop() importError?: string;
}

export type JobDocument = HydratedDocument<JobEntity>;
export const JobEntitySchema = SchemaFactory.createForClass(JobEntity);
JobEntitySchema.index({ source: 1, sourceId: 1 }, { unique: true });
JobEntitySchema.index({ postedAt: -1 });
JobEntitySchema.index({ skills: 1 });
JobEntitySchema.index({ expired: 1, duplicateOf: 1, postedAt: -1 });
JobEntitySchema.index(
  { title: 'text', company: 'text', description: 'text' },
  {
    name: 'jobs_text',
    weights: { title: 10, company: 5, description: 1 },
    default_language: 'none',
  },
);
