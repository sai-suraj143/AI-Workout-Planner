export const SKIP_REASONS = [
  'pain',
  'no_equipment',
  'too_hard',
  'no_time',
  'dislike',
  'other',
] as const;

export type SkipReason = (typeof SKIP_REASONS)[number];

export const SKIP_REASON_LABELS: Record<SkipReason, string> = {
  pain: 'Pain or discomfort',
  no_equipment: 'Equipment unavailable',
  too_hard: 'Too hard',
  no_time: 'Short on time',
  dislike: 'Dislike exercise',
  other: 'Other',
};

export interface WorkoutSetLog {
  setNumber: number;
  targetReps?: number;
  targetWeightKg?: number;
  actualReps?: number;
  weightKg?: number;
  durationSeconds?: number;
  rpe?: number;
  completed: boolean;
  loggedAt?: Date | string;
}

export interface WorkoutExerciseLog {
  _id: string;
  workoutLogId?: string;
  exerciseId: string; // Reference to exercise in plan
  exerciseKey?: string;
  exerciseName: string;
  plannedSets?: number; // For repetition-based exercises
  plannedReps?: number; // For repetition-based exercises
  plannedDuration?: number; // seconds for timed exercises
  actualSets?: number; // Completed sets
  actualReps?: number; // Completed reps (for last set if tracking per set)
  actualDuration?: number; // seconds actually spent
  sets?: WorkoutSetLog[];
  completed: boolean; // Whether the exercise was completed
  skipped: boolean; // Whether the exercise was skipped
  skipReason?: SkipReason;
  painReported?: boolean;
  notes?: string | null;
}

export interface WorkoutLog {
  _id: string;
  schemaVersion?: number;
  userId: string;
  planId: string;
  planDayId: string; // Reference to the specific day in the plan
  dayIndex: number; // 0-6 for week (mirrors plan dayIndex)
  workoutDate: Date | string;
  dayName: string; // e.g., 'monday'
  focus: string;
  plannedDuration: number; // minutes from plan
  actualDuration: number; // minutes actually spent
  status: 'in_progress' | 'completed' | 'abandoned';
  exercises: WorkoutExerciseLog[];
  startedAt: Date | string;
  completedAt?: Date | string | null;
  notes?: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface WorkoutExercisePatch {
  _id: string;
  sets?: WorkoutSetLog[];
  completed?: boolean;
  skipped?: boolean;
  skipReason?: SkipReason;
  painReported?: boolean;
  notes?: string | null;
}

export interface WorkoutLogUpdatePayload {
  actualDuration?: number;
  exercises?: WorkoutExercisePatch[];
  notes?: string | null;
}
