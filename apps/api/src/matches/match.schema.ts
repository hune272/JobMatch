import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import type { ExplanationStatus, MatchBreakdown, PartialSkill } from '@jobmatch/shared';

/** The API's view of "matches": the worker computes scores; the API reads them. */
@Schema({ collection: 'matches', timestamps: true, strict: false })
export class Match {
  @Prop({ type: Types.ObjectId }) userId!: Types.ObjectId;
  @Prop({ type: Types.ObjectId }) jobId!: Types.ObjectId;
  @Prop() resumeVersion!: number;
  @Prop() score!: number;
  @Prop({ type: MongooseSchema.Types.Mixed }) breakdown!: MatchBreakdown;
  @Prop({ type: MongooseSchema.Types.Mixed }) weights!: MatchBreakdown;
  @Prop({ type: [String] }) matched!: string[];
  @Prop({ type: MongooseSchema.Types.Mixed }) partial!: PartialSkill[];
  @Prop({ type: [String] }) missing!: string[];
  @Prop({ type: [String] }) matchedNice!: string[];
  @Prop({ type: [String] }) missingNice!: string[];
  @Prop({ type: [String] }) blockers!: string[];
  @Prop() capped!: boolean;
  @Prop() explanation?: string;
  @Prop() explanationStatus!: ExplanationStatus;
  @Prop() computedAt!: Date;
}

export type MatchDocument = HydratedDocument<Match>;
export const MatchSchema = SchemaFactory.createForClass(Match);
