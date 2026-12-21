import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

/** The API owns "learning" and "applications"; the worker writes the LLM parts. */
@Schema({ collection: 'learning', timestamps: true, strict: false })
export class LearningView {
  @Prop({ type: Types.ObjectId }) userId!: Types.ObjectId;
  @Prop() skill!: string;
  @Prop({ type: MongooseSchema.Types.Mixed }) plan?: unknown;
  @Prop() planStatus?: string;
  @Prop() planSource?: string;
}
export const LearningViewSchema = SchemaFactory.createForClass(LearningView);

@Schema({ collection: 'applications', timestamps: true, strict: false })
export class ApplicationView {
  @Prop({ type: Types.ObjectId }) userId!: Types.ObjectId;
  @Prop({ type: Types.ObjectId }) jobId!: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.Mixed }) tailor?: unknown;
  @Prop() tailorStatus?: string;
  @Prop() tailorSource?: string;
}
export const ApplicationViewSchema = SchemaFactory.createForClass(ApplicationView);
