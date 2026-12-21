import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import type {
  EnrichmentState,
  ImportStatus,
  JobLocation,
  JobRequirements,
  JobSeniority,
  JobSource,
  Salary,
} from '@jobmatch/shared';

/**
 * The API's view of "jobs": the worker writes jobs and owns the other indexes. The API reads
 * them and creates the placeholder of a manual import.
 */
@Schema({ collection: 'jobs', timestamps: true, strict: false })
export class Job {
  @Prop() source!: JobSource;
  @Prop() sourceId!: string;
  @Prop() url!: string;
  @Prop() company!: string;
  @Prop() companyKey!: string;
  @Prop({ type: Types.ObjectId }) companyId?: Types.ObjectId;
  @Prop() title!: string;
  @Prop({ type: MongooseSchema.Types.Mixed }) location!: JobLocation;
  @Prop() seniority?: JobSeniority;
  @Prop() description!: string;
  @Prop({ type: MongooseSchema.Types.Mixed }) requirements?: JobRequirements;
  @Prop({ type: [String] }) skills!: string[];
  @Prop({ type: MongooseSchema.Types.Mixed }) salary?: Salary;
  @Prop() postedAt?: Date;
  @Prop() firstSeenAt!: Date;
  @Prop() lastSeenAt!: Date;
  @Prop() expired!: boolean;
  @Prop() expiredAt?: Date;
  @Prop() fingerprint!: string;
  @Prop({ type: Types.ObjectId }) duplicateOf?: Types.ObjectId;
  @Prop() enrichment!: EnrichmentState;
  @Prop() importStatus?: ImportStatus;
  @Prop() importError?: string;
  @Prop({ type: Types.ObjectId }) importedBy?: Types.ObjectId;
  /** bge-m3, written by the worker: semantic search. */
  @Prop({ type: [Number], select: false, default: undefined }) embedding?: number[];
}

export type JobDocument = HydratedDocument<Job>;
export const JobSchema = SchemaFactory.createForClass(Job);
// Same definition as in the worker, so GET /jobs?q= works whichever app starts first.
JobSchema.index(
  { title: 'text', company: 'text', description: 'text' },
  {
    name: 'jobs_text',
    weights: { title: 10, company: 5, description: 1 },
    default_language: 'none',
  },
);
