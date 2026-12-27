import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IPrivacyNoticeAcceptance {
  version: string;
  acceptedAt: Date;
}

export interface IModelTrainingConsent {
  granted: boolean;
  version: string;
  updatedAt: Date;
  withdrawnAt?: Date | null;
}

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  ageConfirmed?: boolean;
  ageConfirmedAt?: Date;
  privacyNotice?: IPrivacyNoticeAcceptance;
  modelTrainingConsent?: IModelTrainingConsent;
  createdAt: Date;
  updatedAt: Date;
}

const PrivacyNoticeAcceptanceSchema = new Schema<IPrivacyNoticeAcceptance>(
  {
    version: { type: String, required: true, trim: true },
    acceptedAt: { type: Date, required: true },
  },
  { _id: false }
);

const ModelTrainingConsentSchema = new Schema<IModelTrainingConsent>(
  {
    granted: { type: Boolean, required: true, default: false },
    version: { type: String, required: true, trim: true },
    updatedAt: { type: Date, required: true },
    withdrawnAt: { type: Date, default: null },
  },
  { _id: false }
);

// Define the schema
const UserSchema: Schema<IUser> = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    ageConfirmed: { type: Boolean },
    ageConfirmedAt: { type: Date },
    privacyNotice: { type: PrivacyNoticeAcceptanceSchema },
    modelTrainingConsent: { type: ModelTrainingConsentSchema },
  },
  { timestamps: true }
);

// Remove passwordHash when converting to JSON
UserSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.passwordHash;
  return obj;
};

// The unique index on `email` is declared on the field itself (`unique: true`),
// so no separate schema-level index is needed here.

export const User: Model<IUser> = mongoose.model<IUser>('User', UserSchema);
