import { Types } from 'mongoose';
import {
  WorkoutLog,
  IWorkoutLog,
  IWorkoutSetLog,
  WORKOUT_LOG_SCHEMA_VERSION,
} from '../models/WorkoutLog';
import { WorkoutPlan } from '../models/WorkoutPlan';
import { coachingService } from './coaching/coaching.service';
import type { UpdateWorkoutValues } from '../validators/workoutLogValidators';

export class WorkoutLogServiceError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, message: string, code: string) {
    super(message);
    this.name = 'WorkoutLogServiceError';
    this.status = status;
    this.code = code;
  }
}

const deriveSummaryFromSets = (
  sets: IWorkoutSetLog[],
): { actualSets: number; actualReps: number; actualDuration?: number } => {
  const completedSets = [...sets]
    .filter((set) => set.completed)
    .sort((a, b) => a.setNumber - b.setNumber);

  const actualSets = completedSets.length;
  const lastSetWithReps = [...completedSets]
    .reverse()
    .find((set) => typeof set.actualReps === 'number');
  const actualReps = lastSetWithReps?.actualReps ?? 0;

  const hasDuration = completedSets.some((set) => typeof set.durationSeconds === 'number');
  const actualDuration = hasDuration
    ? completedSets.reduce((sum, set) => sum + (set.durationSeconds ?? 0), 0)
    : undefined;

  return { actualSets, actualReps, actualDuration };
};

export class WorkoutLogService {
  /**
   * Start a workout session from a specific plan/day
   */
  async startWorkout(userId: string, planId: string, dayIndex: number): Promise<IWorkoutLog> {
    // Verify user owns the plan
    const plan = await WorkoutPlan.findOne({ _id: planId, userId: userId });
    if (!plan) {
      throw new WorkoutLogServiceError(
        404,
        'Workout plan not found or you do not have permission to access it',
        'plan_not_found'
      );
    }

    // Verify dayIndex exists and is not a rest day
    if (dayIndex < 0 || dayIndex >= plan.days.length) {
      throw new WorkoutLogServiceError(
        400,
        'Invalid day index',
        'invalid_day_index'
      );
    }

    const day = plan.days[dayIndex];
    if (day.restDay) {
      throw new WorkoutLogServiceError(
        400,
        'Cannot start a workout on a rest day',
        'rest_day'
      );
    }

    // Check if user already has an active workout for this plan/day
    const existingWorkout = await WorkoutLog.findOne({
      userId: userId,
      planId: planId,
      dayIndex: dayIndex,
      status: 'in_progress'
    });

    if (existingWorkout) {
      throw new WorkoutLogServiceError(
        409,
        'You already have an active workout for this plan and day',
        'active_workout_exists'
      );
    }

    // Create the workout log with planned data copied from the plan
    const workoutLog = new WorkoutLog({
      schemaVersion: WORKOUT_LOG_SCHEMA_VERSION,
      userId: new Types.ObjectId(userId),
      planId: new Types.ObjectId(planId),
      planDayId: `${planId}-day${dayIndex}`, // Simple reference format
      dayIndex: dayIndex,
      workoutDate: new Date(),
      dayName: day.dayName,
      focus: day.focus,
      plannedDuration: day.estimatedDuration,
      actualDuration: 0,
      status: 'in_progress',
      completedAt: null,
      exercises: day.exercises.map(exercise => {
        const plannedSetCount =
          typeof exercise.sets === 'number' && exercise.sets > 0
            ? Math.min(20, Math.trunc(exercise.sets))
            : 0;
        const prebuiltSets: IWorkoutSetLog[] = Array.from(
          { length: plannedSetCount },
          (_unused, index) => ({
            setNumber: index + 1,
            ...(exercise.reps !== undefined ? { targetReps: exercise.reps } : {}),
            completed: false,
          })
        );

        const resolvedKey = exercise.exerciseKey || exercise.exerciseId || undefined;

        return {
          exerciseId: exercise.exerciseId || '',
          ...(resolvedKey ? { exerciseKey: resolvedKey } : {}),
          exerciseName: exercise.name,
          plannedSets: exercise.sets,
          plannedReps: exercise.reps,
          plannedDuration: exercise.durationSeconds,
          actualSets: 0,
          actualReps: 0,
          actualDuration: 0,
          sets: prebuiltSets,
          completed: false,
          skipped: false,
          notes: undefined
        };
      }),
      startedAt: new Date()
    });

    try {
      return await workoutLog.save();
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
        throw new WorkoutLogServiceError(
          409,
          'You already have an active workout for this plan and day',
          'active_workout_exists'
        );
      }
      throw error;
    }
  }

  async getActiveWorkout(userId: string, planId: string, dayIndex: number): Promise<IWorkoutLog | null> {
    return WorkoutLog.findOne({ userId, planId, dayIndex, status: 'in_progress' });
  }

  /**
   * Get a workout log by ID, ensuring it belongs to the user
   */
  async getWorkoutById(userId: string, workoutId: string): Promise<IWorkoutLog | null> {
    return WorkoutLog.findOne({ _id: workoutId, userId: userId });
  }

  /**
   * Update an in-progress workout.
   * Matches exercise patches by `_id`, ignores client names and planned fields,
   * never adds or removes exercises from a partial payload, and derives
   * `actualSets` / `actualReps` from `sets` when `sets` is present.
   */
  async updateWorkout(
    userId: string,
    workoutId: string,
    updates: UpdateWorkoutValues
  ): Promise<IWorkoutLog | null> {
    // Ensure the workout exists and belongs to the user
    const workout = await WorkoutLog.findOne({ _id: workoutId, userId: userId });
    if (!workout) {
      return null;
    }

    // Only allow updates to in_progress workouts
    if (workout.status !== 'in_progress') {
      throw new WorkoutLogServiceError(
        400,
        'Can only update workouts that are in progress',
        'invalid_workout_status'
      );
    }

    if (updates.actualDuration !== undefined) {
      workout.actualDuration = updates.actualDuration;
    }
    if (updates.notes !== undefined) {
      workout.notes = updates.notes;
    }

    if (updates.exercises !== undefined) {
      const existingById = new Map(
        workout.exercises.map((exercise) => [exercise._id.toString(), exercise])
      );

      for (const patch of updates.exercises) {
        const existing = existingById.get(patch._id);
        if (!existing) {
          throw new WorkoutLogServiceError(
            400,
            `Unknown exercise id: ${patch._id}`,
            'unknown_exercise'
          );
        }
      }

      const now = new Date();
      for (const patch of updates.exercises) {
        const existing = existingById.get(patch._id)!;

        if (patch.completed !== undefined) {
          existing.completed = patch.completed;
        }
        if (patch.skipped !== undefined) {
          existing.skipped = patch.skipped;
        }
        if (patch.skipReason !== undefined) {
          existing.skipReason = patch.skipReason;
        }
        if (patch.painReported !== undefined) {
          existing.painReported = patch.painReported;
        }
        if (patch.notes !== undefined) {
          existing.notes = patch.notes;
        }

        if (patch.sets !== undefined) {
          const existingSetsByNumber = new Map(
            (existing.sets ?? []).map((set) => [set.setNumber, set])
          );

          const normalizedSets: IWorkoutSetLog[] = patch.sets.map((incomingSet) => {
            const previousSet = existingSetsByNumber.get(incomingSet.setNumber);
            const loggedAt =
              incomingSet.loggedAt ??
              (incomingSet.completed ? previousSet?.loggedAt ?? now : undefined);

            return {
              setNumber: incomingSet.setNumber,
              ...(incomingSet.targetReps !== undefined
                ? { targetReps: incomingSet.targetReps }
                : previousSet?.targetReps !== undefined
                  ? { targetReps: previousSet.targetReps }
                  : {}),
              ...(incomingSet.targetWeightKg !== undefined
                ? { targetWeightKg: incomingSet.targetWeightKg }
                : previousSet?.targetWeightKg !== undefined
                  ? { targetWeightKg: previousSet.targetWeightKg }
                  : {}),
              ...(incomingSet.actualReps !== undefined ? { actualReps: incomingSet.actualReps } : {}),
              ...(incomingSet.weightKg !== undefined ? { weightKg: incomingSet.weightKg } : {}),
              ...(incomingSet.durationSeconds !== undefined
                ? { durationSeconds: incomingSet.durationSeconds }
                : {}),
              ...(incomingSet.rpe !== undefined ? { rpe: incomingSet.rpe } : {}),
              completed: incomingSet.completed,
              ...(loggedAt !== undefined ? { loggedAt } : {}),
            };
          });

          existing.sets = normalizedSets;
          const derived = deriveSummaryFromSets(normalizedSets);
          existing.actualSets = derived.actualSets;
          existing.actualReps = derived.actualReps;
          if (derived.actualDuration !== undefined) {
            existing.actualDuration = derived.actualDuration;
          }
        } else {
          if (patch.actualSets !== undefined) {
            existing.actualSets = patch.actualSets;
          }
          if (patch.actualReps !== undefined) {
            existing.actualReps = patch.actualReps;
          }
          if (patch.actualDuration !== undefined) {
            existing.actualDuration = patch.actualDuration;
          }
        }
      }
    }

    workout.updatedAt = new Date();
    return await workout.save();
  }

  /**
   * Mark workout as completed
   */
  async completeWorkout(userId: string, workoutId: string): Promise<IWorkoutLog | null> {
    const workout = await WorkoutLog.findOne({ _id: workoutId, userId: userId });
    if (!workout) {
      return null;
    }

    const now = new Date();
    const completedWorkout = await WorkoutLog.findOneAndUpdate(
      { _id: workoutId, userId, status: 'in_progress' },
      {
        $set: {
          status: 'completed',
          completedAt: now,
          actualDuration: Math.floor((now.getTime() - workout.startedAt.getTime()) / 60000),
          updatedAt: now
        }
      },
      { new: true, runValidators: true }
    );

    if (!completedWorkout) {
      throw new WorkoutLogServiceError(
        400,
        'Can only complete workouts that are in progress',
        'invalid_workout_status'
      );
    }

    await coachingService.linkOutcomesForWorkoutLog(userId, completedWorkout).catch((err) => {
      console.error('[coaching] failed to link completed workout outcomes:', err);
    });

    return completedWorkout;
  }

  /**
   * Mark workout as abandoned
   */
  async abandonWorkout(userId: string, workoutId: string): Promise<IWorkoutLog | null> {
    const workout = await WorkoutLog.findOne({ _id: workoutId, userId: userId });
    if (!workout) {
      return null;
    }

    const now = new Date();
    const abandonedWorkout = await WorkoutLog.findOneAndUpdate(
      { _id: workoutId, userId, status: 'in_progress' },
      {
        $set: {
          status: 'abandoned',
          actualDuration: Math.floor((now.getTime() - workout.startedAt.getTime()) / 60000),
          updatedAt: now
        }
      },
      { new: true, runValidators: true }
    );

    if (!abandonedWorkout) {
      throw new WorkoutLogServiceError(
        400,
        'Can only abandon workouts that are in progress',
        'invalid_workout_status'
      );
    }

    await coachingService.linkOutcomesForWorkoutLog(userId, abandonedWorkout).catch((err) => {
      console.error('[coaching] failed to link abandoned workout outcomes:', err);
    });

    return abandonedWorkout;
  }

  /**
   * Get workout history for a user
   */
  async getWorkoutHistory(userId: string, limit: number = 20, offset: number = 0): Promise<IWorkoutLog[]> {
    return WorkoutLog.find({ userId: userId })
      .sort({ createdAt: -1 })
      .skip(offset)
      .limit(limit)
      .exec();
  }
}

// Export singleton instance
export const workoutLogService = new WorkoutLogService();
