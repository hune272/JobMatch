import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { RESUME_STATUSES, type ParsedResume, type ResumeStatus } from '@jobmatch/shared';

/**
 * The worker's view of the "resumes" collection (owned by the API): only the fields it reads
 * or writes. strict: false keeps the API's other fields untouched on save.
 */
@Schema({ collection: 'resumes', timestamps: true, strict: false })
export class Resume {
  @Prop({ type: Types.ObjectId }) userId!: Types.ObjectId;
  @Prop() rawText!: string;
  @Prop() version!: number;
  @Prop({ type: String, enum: RESUME_STATUSES }) status!: ResumeStatus;
  @Prop() error?: string;
  @Prop({ type: MongooseSchema.Types.Mixed }) parsed?: ParsedResume;
  @Prop({ type: [Number], default: undefined }) embedding?: number[];
  @Prop() parseMs?: number;
  @Prop() confirmedAt?: Date;
  updatedAt!: Date;
}

export type ResumeDocument = HydratedDocument<Resume>;
export const ResumeSchema = SchemaFactory.createForClass(Resume);
