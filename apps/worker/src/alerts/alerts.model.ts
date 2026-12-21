import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { AlertFrequency } from '@jobmatch/shared';

/** Saved searches (owned by the API); the worker reads them and writes lastAlertAt. */
@Schema({ collection: 'savedSearches', strict: false })
export class SavedSearchView {
  @Prop({ type: Types.ObjectId }) userId!: Types.ObjectId;
  @Prop() name!: string;
  @Prop({ type: Object }) filters!: Record<string, string>;
  @Prop() alertFrequency!: AlertFrequency;
  @Prop() lastAlertAt?: Date;
  @Prop() createdAt?: Date;
}
export const SavedSearchViewSchema = SchemaFactory.createForClass(SavedSearchView);
