import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { RESUME_STATUSES, type ParsedResume, type ResumeStatus } from '@jobmatch/shared';

@Schema({ collection: 'resumes', timestamps: true })
export class Resume {
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId!: Types.ObjectId;
  @Prop({ required: true }) version!: number;
  /** Path of the stored file, relative to UPLOADS_DIR. */
  @Prop({ required: true }) fileKey!: string;
  @Prop({ required: true }) fileName!: string;
  @Prop({ required: true }) mimeType!: string;
  @Prop({ required: true }) size!: number;
  @Prop({ default: '' }) rawText!: string;
  @Prop({ type: String, enum: RESUME_STATUSES, default: 'uploaded' }) status!: ResumeStatus;
  @Prop() error?: string;
  /** Validated against ParsedResumeSchema before every write. */
  @Prop({ type: MongooseSchema.Types.Mixed }) parsed?: ParsedResume;
  /** bge-m3 embedding of the profile, written by the worker (used for matching in M3). */
  @Prop({ type: [Number], select: false, default: undefined }) embedding?: number[];
  @Prop() parseMs?: number;
  @Prop() confirmedAt?: Date;
  createdAt!: Date;
  updatedAt!: Date;
}

export type ResumeDocument = HydratedDocument<Resume>;
export const ResumeSchema = SchemaFactory.createForClass(Resume);
ResumeSchema.index({ userId: 1, version: -1 }, { unique: true });
