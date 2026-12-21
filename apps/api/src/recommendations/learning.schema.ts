import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import {
  EXPLANATION_STATUSES,
  LEARNING_STATUSES,
  type ExplanationStatus,
  type LearningStatus,
} from '@jobmatch/shared';

/** One skill you decided to learn (status) and its plan (written by the worker's LLM). */
@Schema({ collection: 'learning', timestamps: true })
export class Learning {
  @Prop({ type: Types.ObjectId, required: true }) userId!: Types.ObjectId;
  /** Canonical skill name. */
  @Prop({ required: true }) skill!: string;
  @Prop({ type: String, enum: LEARNING_STATUSES }) status?: LearningStatus;
  @Prop({ type: MongooseSchema.Types.Mixed }) plan?: {
    steps: string[];
    project: { title: string; description: string; buildsOn: string[] };
    resumeVersion?: number;
  };
  @Prop({ type: String, enum: EXPLANATION_STATUSES, default: 'none' })
  planStatus!: ExplanationStatus;
  @Prop({ type: String, enum: ['llm', 'template'] }) planSource?: 'llm' | 'template';
}

export type LearningDocument = HydratedDocument<Learning>;
export const LearningSchema = SchemaFactory.createForClass(Learning);
LearningSchema.index({ userId: 1, skill: 1 }, { unique: true });
