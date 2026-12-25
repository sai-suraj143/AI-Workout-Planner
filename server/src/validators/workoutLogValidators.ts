import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { SkipReason } from '../models/WorkoutLog';

/**
 * Validation schemas for workout log endpoints
 */

// Schema for starting a workout
export const startWorkoutSchema = z.object({
  planId: z.string().nonempty('Plan ID is required'),
  dayIndex: z.number().int().min(0).max(6),
});

export const workoutSetSchema = z.object({
  setNumber: z.number().int().min(1).max(20),
  targetReps: z.number().int().min(0).optional(),
  targetWeightKg: z.number().min(0).optional(),
  actualReps: z.number().int().min(0).max(100).optional(),
  weightKg: z.number().min(0).max(500).optional(),
  durationSeconds: z.number().int().min(0).max(7200).optional(),
  rpe: z
    .number()
    .min(1)
    .max(10)
    .refine((value) => Number.isInteger(value * 2), {
      message: 'RPE must be in steps of 0.5',
    })
    .optional(),
  completed: z.boolean(),
  loggedAt: z.coerce.date().optional(),
});

// Per-exercise update schema:
// Accepts only `_id`, `sets`, `completed`, `skipped`, `skipReason`, `painReported`,
// and `notes` for v2 clients, plus legacy `actualSets`, `actualReps`, and
// `actualDuration` when `sets` is absent. Unknown fields such as names and
// planned values from the client are stripped by Zod.
export interface ParsedUpdateWorkoutExercise {
  _id: string;
  sets?: Array<{
    setNumber: number;
    targetReps?: number;
    targetWeightKg?: number;
    actualReps?: number;
    weightKg?: number;
    durationSeconds?: number;
    rpe?: number;
    completed: boolean;
    loggedAt?: Date;
  }>;
  actualSets?: number;
  actualReps?: number;
  actualDuration?: number;
  completed?: boolean;
  skipped?: boolean;
  skipReason?: (typeof SkipReason)[number];
  painReported?: boolean;
  notes?: string | null;
}

export const updateWorkoutExerciseSchema = z
  .object({
    _id: z.string().nonempty(),
    sets: z
      .array(workoutSetSchema)
      .max(20)
      .refine(
        (sets) => new Set(sets.map((s) => s.setNumber)).size === sets.length,
        { message: 'Duplicate setNumber in sets' },
      )
      .optional(),
    actualSets: z.number().int().min(0).optional(),
    actualReps: z.number().int().min(0).optional(),
    actualDuration: z.number().int().min(0).optional(),
    completed: z.boolean().optional(),
    skipped: z.boolean().optional(),
    skipReason: z.enum(SkipReason).optional(),
    painReported: z.boolean().optional(),
    notes: z.string().optional().nullable(),
  })
  .transform(({ actualSets, actualReps, actualDuration, ...rest }): ParsedUpdateWorkoutExercise => {
    if (rest.sets !== undefined) {
      // Ignore legacy summary fields when sets is present; the service derives them.
      return rest;
    }
    return {
      ...rest,
      ...(actualSets !== undefined ? { actualSets } : {}),
      ...(actualReps !== undefined ? { actualReps } : {}),
      ...(actualDuration !== undefined ? { actualDuration } : {}),
    };
  });

// Schema for updating a workout
export const updateWorkoutSchema = z.object({
  actualDuration: z.number().int().min(0).optional(),
  exercises: z.array(updateWorkoutExerciseSchema).optional(),
  notes: z.string().optional().nullable(),
});

// Empty schema for completion/abandonment (no body needed)
export const workoutActionSchema = z.object({});

/**
 * Type inference helpers
 */
export type StartWorkoutValues = z.infer<typeof startWorkoutSchema>;
export type UpdateWorkoutValues = z.infer<typeof updateWorkoutSchema>;
export type UpdateWorkoutExerciseValues = z.infer<typeof updateWorkoutExerciseSchema>;
export type WorkoutSetValues = z.infer<typeof workoutSetSchema>;

// Optional Express middlewares (controllers validate directly so validation runs once)
export const validateStartWorkout = (req: Request, res: Response, next: NextFunction) => {
  const result = startWorkoutSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: 'Invalid input',
      errors: result.error.issues,
    });
  }
  req.body = result.data;
  return next();
};

export const validateUpdateWorkout = (req: Request, res: Response, next: NextFunction) => {
  const result = updateWorkoutSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: 'Invalid input',
      errors: result.error.issues,
    });
  }
  req.body = result.data;
  return next();
};
