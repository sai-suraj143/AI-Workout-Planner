import { Types } from 'mongoose';
import { WorkoutPlan } from '../../models/WorkoutPlan';
import { WorkoutLog, type IWorkoutExerciseLog, type IWorkoutLog } from '../../models/WorkoutLog';
import { FitnessProfile, type IFitnessProfile } from '../../models/FitnessProfile';
import {
  CoachingRecommendation,
  type ICoachingOutcome,
  type ICoachingShadowPrediction,
} from '../../models/CoachingRecommendation';
import {
  buildShadowPredictPayload,
  mlShadowClient,
  readMlShadowConfig,
  type MlShadowClient,
} from '../mlShadow.service';
import { COACHING_RULE_VERSION } from './coaching.config';
import { recommendNextTarget } from './coaching.rules';
import type {
  CoachingRecommendationOutput,
  CoachingSessionInput,
  CoachingSetInput,
} from './coaching.types';

export class CoachingServiceError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, message: string, code: string) {
    super(message);
    this.name = 'CoachingServiceError';
    this.status = status;
    this.code = code;
  }
}

export interface PersistedCoachingRecommendation extends CoachingRecommendationOutput {
  recommendationId: string;
  shownAt: Date;
}

const normalizeName = (name: string): string => name.trim().toLowerCase();

const exerciseMatches = (
  candidate: { exerciseKey?: string; exerciseId?: string; exerciseName: string },
  target: { exerciseKey?: string; exerciseId?: string; name: string },
): boolean => {
  if (target.exerciseKey && candidate.exerciseKey) {
    return target.exerciseKey === candidate.exerciseKey;
  }
  if (target.exerciseId && candidate.exerciseId) {
    return target.exerciseId === candidate.exerciseId;
  }
  return normalizeName(candidate.exerciseName) === normalizeName(target.name);
};

const toSessionSets = (exercise: IWorkoutExerciseLog): CoachingSetInput[] => {
  if (exercise.sets && exercise.sets.length > 0) {
    return exercise.sets.map((set) => ({
      setNumber: set.setNumber,
      ...(set.actualReps !== undefined ? { actualReps: set.actualReps } : {}),
      ...(set.weightKg !== undefined ? { weightKg: set.weightKg } : {}),
      ...(set.durationSeconds !== undefined ? { durationSeconds: set.durationSeconds } : {}),
      ...(set.rpe !== undefined ? { rpe: set.rpe } : {}),
      completed: Boolean(set.completed),
    }));
  }

  // Compatibility with legacy v1 documents without per-set arrays (no weight/RPE).
  const count =
    typeof exercise.actualSets === 'number' && exercise.actualSets > 0
      ? Math.min(20, Math.trunc(exercise.actualSets))
      : exercise.completed
        ? 1
        : 0;

  return Array.from({ length: count }, (_unused, index) => ({
    setNumber: index + 1,
    ...(exercise.actualReps !== undefined ? { actualReps: exercise.actualReps } : {}),
    ...(exercise.actualDuration !== undefined ? { durationSeconds: exercise.actualDuration } : {}),
    completed: true,
  }));
};

const summarizeExerciseOutcome = (
  exercise: IWorkoutExerciseLog,
  workoutStatus: IWorkoutLog['status'],
): ICoachingOutcome => {
  const completedSets = (exercise.sets ?? []).filter((s) => s.completed);
  const weights = completedSets
    .map((s) => s.weightKg)
    .filter((w): w is number => typeof w === 'number' && Number.isFinite(w));
  const rpes = completedSets
    .map((s) => s.rpe)
    .filter((r): r is number => typeof r === 'number' && Number.isFinite(r));
  const durationSum = completedSets.reduce(
    (sum, s) => sum + (typeof s.durationSeconds === 'number' ? s.durationSeconds : 0),
    0,
  );
  const lastRepsSet = [...completedSets]
    .sort((a, b) => a.setNumber - b.setNumber)
    .reverse()
    .find((s) => typeof s.actualReps === 'number');

  const status: ICoachingOutcome['status'] = exercise.skipped
    ? 'skipped'
    : workoutStatus === 'abandoned'
      ? 'abandoned'
      : 'completed';

  return {
    status,
    completed: Boolean(exercise.completed),
    skipped: Boolean(exercise.skipped),
    ...(exercise.skipReason ? { skipReason: exercise.skipReason } : {}),
    ...(exercise.painReported !== undefined ? { painReported: exercise.painReported } : {}),
    actualSets:
      completedSets.length > 0 ? completedSets.length : exercise.actualSets,
    actualReps:
      lastRepsSet?.actualReps ?? exercise.actualReps,
    ...(weights.length > 0 ? { actualWeightKg: Math.max(...weights) } : {}),
    ...(durationSum > 0
      ? { actualDurationSeconds: durationSum }
      : exercise.actualDuration !== undefined
        ? { actualDurationSeconds: exercise.actualDuration }
        : {}),
    ...(rpes.length > 0
      ? { averageRpe: Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 100) / 100 }
      : {}),
  };
};

export class CoachingService {
  private readonly shadowClient: MlShadowClient;

  constructor(shadowClient: MlShadowClient = mlShadowClient) {
    this.shadowClient = shadowClient;
  }

  async getNextTargetsForDay(
    userId: string,
    planId: string,
    dayIndex: number,
  ): Promise<{ ruleVersion: string; recommendations: PersistedCoachingRecommendation[] }> {
    if (!Types.ObjectId.isValid(planId)) {
      throw new CoachingServiceError(400, 'Invalid plan ID', 'invalid_plan_id');
    }

    const userObjectId = new Types.ObjectId(userId);
    const plan = await WorkoutPlan.findOne({ _id: planId, userId: userObjectId }).lean().exec();
    if (!plan) {
      throw new CoachingServiceError(404, 'Workout plan not found', 'plan_not_found');
    }

    const day = plan.days.find((d) => d.dayIndex === dayIndex) ?? plan.days[dayIndex];
    if (!day) {
      throw new CoachingServiceError(400, 'Invalid day index', 'invalid_day_index');
    }

    if (day.restDay || day.exercises.length === 0) {
      return { ruleVersion: COACHING_RULE_VERSION, recommendations: [] };
    }

    const logs = await WorkoutLog.find({
      userId: userObjectId,
      status: { $in: ['completed', 'abandoned'] },
    })
      .sort({ workoutDate: -1, createdAt: -1 })
      .lean<IWorkoutLog[]>()
      .exec();

    const shownAt = new Date();
    const outputs: CoachingRecommendationOutput[] = [];
    const docsToCreate: Array<{
      userId: Types.ObjectId;
      planId: Types.ObjectId;
      dayIndex: number;
      exerciseKey?: string;
      exerciseName: string;
      action: CoachingRecommendationOutput['action'];
      target: CoachingRecommendationOutput['target'];
      reason: string;
      ruleVersion: string;
      shownAt: Date;
      estimatedOneRepMaxKg?: number;
      plateau: boolean;
      shadowPrediction?: ICoachingShadowPrediction;
    }> = [];

    // Run shadow-mode inference only when explicitly enabled.
    // Predictions are recorded internally only and NEVER returned to users.
    let shadowStrengthByIndex: Array<ICoachingShadowPrediction | undefined> = [];
    if (this.shadowClient.isEnabled()) {
      const config = readMlShadowConfig(process.env);
      const salt = config.salt;
      if (salt.length >= 16) {
        const profile = await FitnessProfile.findOne({ userId: userObjectId })
          .lean<IFitnessProfile>()
          .exec();
        const shadowPayload = buildShadowPredictPayload({
          userId,
          salt,
          predictionDate: shownAt,
          logs,
          profile,
          dayIndex,
          plannedDurationMin: day.estimatedDuration,
          exercises: day.exercises.map((ex) => ({
            exerciseKey: ex.exerciseKey || ex.exerciseId || undefined,
            name: ex.name,
            plannedSets: ex.sets,
            plannedReps: ex.reps,
          })),
        });
        const shadowResult = await this.shadowClient.predictShadow(shadowPayload);
        if (shadowResult.ok && shadowResult.response) {
          const sr = shadowResult.response;
          console.info(
            `[ml:shadow] ok=true version=${sr.model_version} latencyMs=${shadowResult.latencyMs} count=${sr.strength_predictions.length}`,
          );
          shadowStrengthByIndex = day.exercises.map((_ex, idx) => {
            const pred = sr.strength_predictions[idx];
            return {
              modelVersion: sr.model_version,
              predictedAt: new Date(sr.predicted_at),
              predictedOneRepMaxKg: pred?.predicted_e1rm_kg ?? null,
              baselineLastOneRepMaxKg: pred?.baseline_last_e1rm_kg ?? null,
              adherenceProbability: sr.adherence_prediction?.completion_probability ?? null,
              baselinePriorRate: sr.adherence_prediction?.baseline_prior_rate ?? null,
              latencyMs: shadowResult.latencyMs,
            };
          });
        } else {
          console.warn(
            `[ml:shadow] ok=false fallback=${shadowResult.fallbackReason ?? 'unknown'} status=${shadowResult.statusCode ?? '-'} latencyMs=${shadowResult.latencyMs}`,
          );
        }
      }
    }

    for (const exercise of day.exercises) {
      const exerciseKey = exercise.exerciseKey || exercise.exerciseId || undefined;
      const sessions: CoachingSessionInput[] = [];

      for (const log of logs) {
        const matchedExercise = log.exercises.find((candidate) =>
          exerciseMatches(candidate, {
            exerciseKey,
            exerciseId: exercise.exerciseId,
            name: exercise.name,
          }),
        );
        if (!matchedExercise) continue;

        sessions.push({
          workoutDate: log.workoutDate,
          sets: toSessionSets(matchedExercise),
          painReported: matchedExercise.painReported,
          skipped: matchedExercise.skipped,
          skipReason: matchedExercise.skipReason,
        });
      }

      const output = recommendNextTarget(
        {
          exerciseKey,
          exerciseName: exercise.name,
          equipment: exercise.equipment,
          plannedSets: exercise.sets,
          plannedReps: exercise.reps,
          plannedDurationSeconds: exercise.durationSeconds,
        },
        sessions,
      );

      outputs.push(output);
      docsToCreate.push({
        userId: userObjectId,
        planId: new Types.ObjectId(planId),
        dayIndex,
        ...(output.exerciseKey ? { exerciseKey: output.exerciseKey } : {}),
        exerciseName: output.exerciseName,
        action: output.action,
        target: output.target,
        reason: output.reason,
        ruleVersion: output.ruleVersion,
        shownAt,
        ...(output.estimatedOneRepMaxKg !== undefined
          ? { estimatedOneRepMaxKg: output.estimatedOneRepMaxKg }
          : {}),
        plateau: output.plateau.isPlateau,
        ...(shadowStrengthByIndex[docsToCreate.length]
          ? { shadowPrediction: shadowStrengthByIndex[docsToCreate.length] }
          : {}),
      });
    }

    const saved = await CoachingRecommendation.insertMany(docsToCreate);

    return {
      ruleVersion: COACHING_RULE_VERSION,
      recommendations: outputs.map((output, index) => ({
        ...output,
        recommendationId: saved[index]._id.toString(),
        shownAt,
      })),
    };
  }

  /**
   * Links the most recent unlinked coaching recommendation shown to this user
   * for each exercise in the finished workout log.
   */
  async linkOutcomesForWorkoutLog(
    userId: string,
    workoutLog: IWorkoutLog,
  ): Promise<number> {
    const userObjectId = new Types.ObjectId(userId);
    const loggedAt = workoutLog.completedAt ?? workoutLog.updatedAt ?? new Date();
    let linkedCount = 0;

    for (const exercise of workoutLog.exercises) {
      const matchClause = exercise.exerciseKey
        ? {
            $or: [
              { exerciseKey: exercise.exerciseKey },
              { exerciseName: exercise.exerciseName },
            ],
          }
        : { exerciseName: exercise.exerciseName };

      const rec = await CoachingRecommendation.findOne({
        userId: userObjectId,
        outcomeWorkoutLogId: { $exists: false },
        shownAt: { $lte: loggedAt },
        ...matchClause,
      })
        .sort({ shownAt: -1 })
        .exec();

      if (!rec) continue;

      rec.outcomeWorkoutLogId = workoutLog._id as Types.ObjectId;
      rec.outcomeExerciseLogId = exercise._id.toString();
      rec.outcomeLoggedAt = loggedAt;
      rec.outcome = summarizeExerciseOutcome(exercise, workoutLog.status);
      await rec.save();
      linkedCount += 1;
    }

    return linkedCount;
  }
}

export const coachingService = new CoachingService();
