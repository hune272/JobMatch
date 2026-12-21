import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import {
  RUN_STATUSES,
  RUNNABLE_SOURCES,
  type RunStatus,
  type RunnableSource,
} from '@jobmatch/shared';

/** One run of a source (spec: sourceRuns). */
@Schema({ collection: 'sourceRuns' })
export class SourceRunEntity {
  @Prop({ type: String, enum: RUNNABLE_SOURCES, required: true }) source!: RunnableSource;
  @Prop() company?: string;
  @Prop({ type: String, enum: ['schedule', 'manual', 'follow'] }) trigger!:
    'schedule' | 'manual' | 'follow';
  @Prop({ type: String, enum: RUN_STATUSES }) status!: RunStatus;
  @Prop({ required: true }) startedAt!: Date;
  @Prop() finishedAt?: Date;
  @Prop({ default: 0 }) fetched!: number;
  @Prop({ default: 0 }) inserted!: number;
  @Prop({ default: 0 }) updated!: number;
  @Prop({ default: 0 }) expired!: number;
  @Prop({ default: 0 }) duplicates!: number;
  /** Error messages ("errors" is reserved by Mongoose); the API returns them as errors. */
  @Prop({ type: [String], default: [] }) messages!: string[];
}

export type SourceRunDocument = HydratedDocument<SourceRunEntity>;
export const SourceRunEntitySchema = SchemaFactory.createForClass(SourceRunEntity);
SourceRunEntitySchema.index({ source: 1, startedAt: -1 });
