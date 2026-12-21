import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import {
  APPLICATION_STATUSES,
  EXPLANATION_STATUSES,
  type ApplicationStatus,
  type ExplanationStatus,
  type Tailor,
} from '@jobmatch/shared';

/** The tracker (spec: applications): one card per job you saved or applied to. */
@Schema({ collection: 'applications', timestamps: true })
export class ApplicationEntity {
  @Prop({ type: Types.ObjectId, required: true }) userId!: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) jobId!: Types.ObjectId;
  @Prop({ type: String, enum: APPLICATION_STATUSES, required: true }) status!: ApplicationStatus;
  @Prop({ default: '' }) notes!: string;
  @Prop() appliedAt?: Date;
  @Prop() nextAt?: Date;
  @Prop({ type: [{ status: String, at: Date, _id: false }], default: [] })
  history!: Array<{ status: ApplicationStatus; at: Date }>;
  /** CV advice for this job (written by the worker). */
  @Prop({ type: MongooseSchema.Types.Mixed }) tailor?: Tailor;
  @Prop({ type: String, enum: EXPLANATION_STATUSES, default: 'none' })
  tailorStatus!: ExplanationStatus;
  @Prop({ type: String, enum: ['llm', 'template'] }) tailorSource?: 'llm' | 'template';
  createdAt!: Date;
  updatedAt!: Date;
}

export type ApplicationDocument = HydratedDocument<ApplicationEntity>;
export const ApplicationEntitySchema = SchemaFactory.createForClass(ApplicationEntity);
ApplicationEntitySchema.index({ userId: 1, jobId: 1 }, { unique: true });
ApplicationEntitySchema.index({ userId: 1, status: 1 });
