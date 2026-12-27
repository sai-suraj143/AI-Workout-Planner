import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IExerciseCatalog extends Document {
  key: string;
  name: string;
  aliases: string[];
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string | null;
  level: string | null;
  force: string | null;
  mechanic: string | null;
  category: string;
  instructions: string[];
  safetyNotes?: string;
  reviewed: boolean;
  manualOverrides?: string[];
  createdAt: Date;
  updatedAt: Date;
}

const ExerciseSchema: Schema<IExerciseCatalog> = new Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    aliases: { type: [String], default: [] },
    primaryMuscles: { type: [String], default: [] },
    secondaryMuscles: { type: [String], default: [] },
    equipment: { type: String, trim: true, default: null },
    level: { type: String, trim: true, default: null },
    force: { type: String, trim: true, default: null },
    mechanic: { type: String, trim: true, default: null },
    category: { type: String, required: true, trim: true },
    instructions: { type: [String], default: [] },
    safetyNotes: { type: String, trim: true },
    reviewed: { type: Boolean, required: true, default: false },
    manualOverrides: { type: [String], default: [] },
  },
  { timestamps: true }
);

ExerciseSchema.index({ name: 1 });
ExerciseSchema.index({ aliases: 1 });
ExerciseSchema.index({ category: 1 });
ExerciseSchema.index({ equipment: 1 });
ExerciseSchema.index({ level: 1 });
ExerciseSchema.index({ primaryMuscles: 1 });

export const Exercise: Model<IExerciseCatalog> = mongoose.model<IExerciseCatalog>('Exercise', ExerciseSchema);
