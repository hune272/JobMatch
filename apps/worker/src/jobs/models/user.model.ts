import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';
import type { Preferences } from '@jobmatch/shared';

/** Read-only view of "users": the preferences, and the address for alerts. */
@Schema({ collection: 'users', strict: false })
export class UserView {
  @Prop() email?: string;
  @Prop({ type: MongooseSchema.Types.Mixed }) preferences?: Partial<Preferences>;
}

export const UserViewSchema = SchemaFactory.createForClass(UserView);
