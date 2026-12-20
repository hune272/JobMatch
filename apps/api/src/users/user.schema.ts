import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { DEFAULT_PREFERENCES } from '@jobmatch/shared';

@Schema({ _id: false })
export class Preferences {
  @Prop({ type: [String], default: () => [...DEFAULT_PREFERENCES.cities] }) cities!: string[];
  @Prop({ type: [String], default: () => [...DEFAULT_PREFERENCES.workMode] }) workMode!: string[];
  @Prop({ type: [String], default: () => [...DEFAULT_PREFERENCES.seniority] })
  seniority!: string[];
  @Prop() minSalary?: number;
  @Prop({ type: [String], default: () => [...DEFAULT_PREFERENCES.languages] })
  languages!: string[];
  @Prop({ type: [String], default: [] }) excludeSkills!: string[];
  @Prop({ default: false }) extendedMode!: boolean;
}

@Schema({ collection: 'users', timestamps: { createdAt: true, updatedAt: true } })
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true }) email!: string;
  @Prop({ required: true }) passwordHash!: string;
  @Prop({ type: Preferences, default: () => ({}) }) preferences!: Preferences;
  createdAt!: Date;
}

export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
