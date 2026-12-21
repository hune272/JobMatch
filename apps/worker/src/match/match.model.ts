import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import {
  EXPLANATION_STATUSES,
  type ExplanationStatus,
  type MatchBreakdown,
  type PartialSkill,
} from '@jobmatch/shared';

/** The "matches" collection: one score per user and job. The worker writes it; the API reads it. */
@Schema({ collection: 'matches', timestamps: true })
export class MatchEntity {
  @Prop({ type: Types.ObjectId, required: true }) userId!: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) jobId!: Types.ObjectId;
  @Prop({ required: true }) resumeVersion!: number;
  @Prop({ required: true }) score!: number;
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) breakdown!: MatchBreakdown;
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) weights!: MatchBreakdown;
  @Prop({ type: [String], default: [] }) matched!: string[];
  @Prop({ type: MongooseSchema.Types.Mixed, default: [] }) partial!: PartialSkill[];
  @Prop({ type: [String], default: [] }) missing!: string[];
  @Prop({ type: [String], default: [] }) matchedNice!: string[];
  @Prop({ type: [String], default: [] }) missingNice!: string[];
  @Prop({ type: [String], default: [] }) blockers!: string[];
  @Prop({ default: false }) capped!: boolean;
  /** Changes when what the explanation talks about changes (then the explanation is dropped). */
  @Prop() signature!: string;
  @Prop() explanation?: string;
  @Prop({ type: String, enum: ['llm', 'template'] }) explanationSource?: 'llm' | 'template';
  @Prop({ type: String, enum: EXPLANATION_STATUSES, default: 'none' })
  explanationStatus!: ExplanationStatus;
  @Prop({ required: true }) computedAt!: Date;
}

export const MatchEntitySchema = SchemaFactory.createForClass(MatchEntity);
MatchEntitySchema.index({ userId: 1, jobId: 1 }, { unique: true });
MatchEntitySchema.index({ userId: 1, score: -1 });

/** The taxonomy ("skills", owned by the API). The worker adds the embedding of each name. */
@Schema({ collection: 'skills', strict: false })
export class SkillView {
  @Prop() canonical!: string;
  @Prop({ type: [Number], default: undefined }) embedding?: number[];
}

export const SkillViewSchema = SchemaFactory.createForClass(SkillView);
