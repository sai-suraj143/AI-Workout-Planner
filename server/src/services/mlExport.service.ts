import crypto from 'node:crypto';
import { User, type IUser } from '../models/User';
import { FitnessProfile, type IFitnessProfile } from '../models/FitnessProfile';
import { WorkoutPlan, type IWorkoutPlan } from '../models/WorkoutPlan';
import { WorkoutLog, type IWorkoutLog } from '../models/WorkoutLog';
import {
  CoachingRecommendation,
  type ICoachingRecommendation,
} from '../models/CoachingRecommendation';
import { MODEL_TRAINING_CONSENT_VERSION } from '../config/privacy';

export const ML_EXPORT_SCHEMA_VERSION = 'ml-export-v1';
export const MIN_ML_EXPORT_SALT_LENGTH = 16;

export interface MlExportSet {
  setNumber: number;
  targetReps?: number;
  targetWeightKg?: number;
  actualReps?: number;
  weightKg?: number;
  durationSeconds?: number;
  rpe?: number;
  completed: boolean;
  loggedAt?: string;
}

export interface MlExportExerciseLog {
  exerciseKey?: string;
  plannedSets?: number;
  plannedReps?: number;
  plannedDuration?: number;
  actualSets?: number;
  actualReps?: number;
  actualDuration?: number;
  completed: boolean;
  skipped: boolean;
  skipReason?: string;
  painReported?: boolean;
  sets: MlExportSet[];
}

export interface MlExportWorkoutLog {
  pseudoLogId: string;
  pseudoPlanId: string;
  dayIndex: number;
  workoutDate: string;
  startedAt: string;
  completedAt: string | null;
  plannedDuration: number;
  actualDuration: number;
  status: IWorkoutLog['status'];
  exercises: MlExportExerciseLog[];
}

export interface MlExportPlanDay {
  dayIndex: number;
  restDay: boolean;
  estimatedDuration: number;
  exercises: Array<{
    exerciseKey?: string;
    sets?: number;
    reps?: number;
    durationSeconds?: number;
    equipment?: string | null;
  }>;
}

export interface MlExportPlan {
  pseudoPlanId: string;
  createdAt: string;
  status: IWorkoutPlan['status'];
  days: MlExportPlanDay[];
}

export interface MlExportCoachingRec {
  pseudoRecId: string;
  pseudoPlanId?: string;
  dayIndex?: number;
  exerciseKey?: string;
  action: ICoachingRecommendation['action'];
  ruleVersion: string;
  shownAt: string;
  estimatedOneRepMaxKg?: number;
  plateau: boolean;
  outcomeLoggedAt?: string;
  outcome?: {
    status: string;
    completed: boolean;
    skipped: boolean;
    skipReason?: string;
    painReported?: boolean;
    actualSets?: number;
    actualReps?: number;
    actualWeightKg?: number;
    actualDurationSeconds?: number;
    averageRpe?: number;
  };
}

export interface MlExportProfile {
  goal: string;
  experienceLevel: string;
  trainingLocation: string;
  equipmentCount: number;
  availableDaysCount: number;
  sessionDuration: number;
  sport: string;
  hasCurrentInjury: boolean | null;
  injuryAreas: string[];
  injuryRedFlagSymptoms: boolean | null;
  createdAt: string;
  updatedAt: string;
}

export interface MlExportUserRecord {
  pseudoUserId: string;
  consentVersion: string;
  consentedAt: string;
  profile: MlExportProfile | null;
  plans: MlExportPlan[];
  workoutLogs: MlExportWorkoutLog[];
  coachingRecommendations: MlExportCoachingRec[];
}

export interface MlTrainingExport {
  schemaVersion: typeof ML_EXPORT_SCHEMA_VERSION;
  modelTrainingConsentVersion: string;
  exportedAt: string;
  pseudonymizationMethod: 'hmac-sha256-domain-separated';
  userCount: number;
  workoutLogCount: number;
  recommendationCount: number;
  users: MlExportUserRecord[];
}

export const assertValidExportSalt = (salt: string): void => {
  if (typeof salt !== 'string' || salt.trim().length < MIN_ML_EXPORT_SALT_LENGTH) {
    throw new Error(
      `ML_EXPORT_SALT must be at least ${MIN_ML_EXPORT_SALT_LENGTH} characters long.`,
    );
  }
};

/**
 * Generates a deterministic, domain-separated pseudonymous ID for ML export/shadow use.
 * Raw MongoDB ObjectIds, emails, and names are never exposed in exported datasets.
 */
export const pseudonymizeId = (domain: string, rawId: string, salt: string): string => {
  assertValidExportSalt(salt);
  return crypto
    .createHmac('sha256', salt)
    .update(`${domain}:${rawId}`)
    .digest('hex')
    .slice(0, 32);
};

const toIso = (value: Date | string | null | undefined): string | undefined => {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
};

const toExportProfile = (profile: IFitnessProfile | null): MlExportProfile | null => {
  if (!profile) return null;
  return {
    goal: profile.goal,
    experienceLevel: profile.experienceLevel,
    trainingLocation: profile.trainingLocation,
    equipmentCount: Array.isArray(profile.equipment) ? profile.equipment.length : 0,
    availableDaysCount: Array.isArray(profile.availableDays) ? profile.availableDays.length : 0,
    sessionDuration: profile.sessionDuration,
    sport: profile.sport,
    hasCurrentInjury:
      typeof profile.injuryScreening?.hasCurrentInjury === 'boolean'
        ? profile.injuryScreening.hasCurrentInjury
        : null,
    injuryAreas: Array.isArray(profile.injuryScreening?.areas)
      ? [...profile.injuryScreening.areas]
      : [],
    injuryRedFlagSymptoms:
      typeof profile.injuryScreening?.redFlagSymptoms === 'boolean'
        ? profile.injuryScreening.redFlagSymptoms
        : null,
    createdAt: toIso(profile.createdAt) ?? new Date(0).toISOString(),
    updatedAt: toIso(profile.updatedAt) ?? new Date(0).toISOString(),
  };
};

/**
 * Exports training data strictly for users with active (granted and non-withdrawn)
 * model-training consent. Strips all direct personal identifiers and free-text notes.
 */
export const exportConsentedTrainingData = async (options: {
  salt: string;
  exportedAt?: Date;
}): Promise<MlTrainingExport> => {
  assertValidExportSalt(options.salt);
  const exportedAt = (options.exportedAt ?? new Date()).toISOString();

  const consentedUsers = await User.find({
    'modelTrainingConsent.granted': true,
    $or: [
      { 'modelTrainingConsent.withdrawnAt': null },
      { 'modelTrainingConsent.withdrawnAt': { $exists: false } },
    ],
  })
    .select('_id modelTrainingConsent')
    .lean<Array<Pick<IUser, '_id' | 'modelTrainingConsent'>>>()
    .exec();

  const users: MlExportUserRecord[] = [];
  let workoutLogCount = 0;
  let recommendationCount = 0;

  for (const user of consentedUsers) {
    const rawUserId = user._id.toString();
    const pseudoUserId = pseudonymizeId('user', rawUserId, options.salt);

    const [profile, plans, logs, recs] = await Promise.all([
      FitnessProfile.findOne({ userId: user._id }).lean<IFitnessProfile>().exec(),
      WorkoutPlan.find({ userId: user._id }).sort({ createdAt: 1 }).lean<IWorkoutPlan[]>().exec(),
      WorkoutLog.find({ userId: user._id }).sort({ workoutDate: 1, startedAt: 1 }).lean<IWorkoutLog[]>().exec(),
      CoachingRecommendation.find({ userId: user._id }).sort({ shownAt: 1 }).lean<ICoachingRecommendation[]>().exec(),
    ]);

    const exportPlans: MlExportPlan[] = plans.map((plan) => ({
      pseudoPlanId: pseudonymizeId('plan', plan._id.toString(), options.salt),
      createdAt: toIso(plan.createdAt) ?? exportedAt,
      status: plan.status,
      days: (plan.days ?? []).map((day) => ({
        dayIndex: day.dayIndex,
        restDay: Boolean(day.restDay),
        estimatedDuration: day.estimatedDuration ?? 0,
        exercises: (day.exercises ?? []).map((ex) => ({
          ...(ex.exerciseKey ? { exerciseKey: ex.exerciseKey } : {}),
          ...(typeof ex.sets === 'number' ? { sets: ex.sets } : {}),
          ...(typeof ex.reps === 'number' ? { reps: ex.reps } : {}),
          ...(typeof ex.durationSeconds === 'number' ? { durationSeconds: ex.durationSeconds } : {}),
          equipment: ex.equipment ?? null,
        })),
      })),
    }));

    const exportLogs: MlExportWorkoutLog[] = logs.map((log) => ({
      pseudoLogId: pseudonymizeId('log', log._id.toString(), options.salt),
      pseudoPlanId: pseudonymizeId('plan', log.planId.toString(), options.salt),
      dayIndex: log.dayIndex,
      workoutDate: toIso(log.workoutDate) ?? exportedAt,
      startedAt: toIso(log.startedAt) ?? exportedAt,
      completedAt: toIso(log.completedAt) ?? null,
      plannedDuration: log.plannedDuration,
      actualDuration: log.actualDuration,
      status: log.status,
      exercises: (log.exercises ?? []).map((ex) => ({
        ...(ex.exerciseKey ? { exerciseKey: ex.exerciseKey } : {}),
        ...(typeof ex.plannedSets === 'number' ? { plannedSets: ex.plannedSets } : {}),
        ...(typeof ex.plannedReps === 'number' ? { plannedReps: ex.plannedReps } : {}),
        ...(typeof ex.plannedDuration === 'number' ? { plannedDuration: ex.plannedDuration } : {}),
        ...(typeof ex.actualSets === 'number' ? { actualSets: ex.actualSets } : {}),
        ...(typeof ex.actualReps === 'number' ? { actualReps: ex.actualReps } : {}),
        ...(typeof ex.actualDuration === 'number' ? { actualDuration: ex.actualDuration } : {}),
        completed: Boolean(ex.completed),
        skipped: Boolean(ex.skipped),
        ...(ex.skipReason ? { skipReason: ex.skipReason } : {}),
        ...(typeof ex.painReported === 'boolean' ? { painReported: ex.painReported } : {}),
        sets: (ex.sets ?? []).map((s) => ({
          setNumber: s.setNumber,
          ...(typeof s.targetReps === 'number' ? { targetReps: s.targetReps } : {}),
          ...(typeof s.targetWeightKg === 'number' ? { targetWeightKg: s.targetWeightKg } : {}),
          ...(typeof s.actualReps === 'number' ? { actualReps: s.actualReps } : {}),
          ...(typeof s.weightKg === 'number' ? { weightKg: s.weightKg } : {}),
          ...(typeof s.durationSeconds === 'number' ? { durationSeconds: s.durationSeconds } : {}),
          ...(typeof s.rpe === 'number' ? { rpe: s.rpe } : {}),
          completed: Boolean(s.completed),
          ...(s.loggedAt ? { loggedAt: toIso(s.loggedAt) } : {}),
        })),
      })),
    }));

    const exportRecs: MlExportCoachingRec[] = recs.map((rec) => ({
      pseudoRecId: pseudonymizeId('rec', rec._id.toString(), options.salt),
      ...(rec.planId ? { pseudoPlanId: pseudonymizeId('plan', rec.planId.toString(), options.salt) } : {}),
      ...(typeof rec.dayIndex === 'number' ? { dayIndex: rec.dayIndex } : {}),
      ...(rec.exerciseKey ? { exerciseKey: rec.exerciseKey } : {}),
      action: rec.action,
      ruleVersion: rec.ruleVersion,
      shownAt: toIso(rec.shownAt) ?? exportedAt,
      ...(typeof rec.estimatedOneRepMaxKg === 'number'
        ? { estimatedOneRepMaxKg: rec.estimatedOneRepMaxKg }
        : {}),
      plateau: Boolean(rec.plateau),
      ...(rec.outcomeLoggedAt ? { outcomeLoggedAt: toIso(rec.outcomeLoggedAt) } : {}),
      ...(rec.outcome
        ? {
            outcome: {
              status: rec.outcome.status,
              completed: Boolean(rec.outcome.completed),
              skipped: Boolean(rec.outcome.skipped),
              ...(rec.outcome.skipReason ? { skipReason: rec.outcome.skipReason } : {}),
              ...(typeof rec.outcome.painReported === 'boolean'
                ? { painReported: rec.outcome.painReported }
                : {}),
              ...(typeof rec.outcome.actualSets === 'number'
                ? { actualSets: rec.outcome.actualSets }
                : {}),
              ...(typeof rec.outcome.actualReps === 'number'
                ? { actualReps: rec.outcome.actualReps }
                : {}),
              ...(typeof rec.outcome.actualWeightKg === 'number'
                ? { actualWeightKg: rec.outcome.actualWeightKg }
                : {}),
              ...(typeof rec.outcome.actualDurationSeconds === 'number'
                ? { actualDurationSeconds: rec.outcome.actualDurationSeconds }
                : {}),
              ...(typeof rec.outcome.averageRpe === 'number'
                ? { averageRpe: rec.outcome.averageRpe }
                : {}),
            },
          }
        : {}),
    }));

    workoutLogCount += exportLogs.length;
    recommendationCount += exportRecs.length;

    users.push({
      pseudoUserId,
      consentVersion: user.modelTrainingConsent?.version ?? MODEL_TRAINING_CONSENT_VERSION,
      consentedAt: toIso(user.modelTrainingConsent?.updatedAt) ?? exportedAt,
      profile: toExportProfile(profile),
      plans: exportPlans,
      workoutLogs: exportLogs,
      coachingRecommendations: exportRecs,
    });
  }

  return {
    schemaVersion: ML_EXPORT_SCHEMA_VERSION,
    modelTrainingConsentVersion: MODEL_TRAINING_CONSENT_VERSION,
    exportedAt,
    pseudonymizationMethod: 'hmac-sha256-domain-separated',
    userCount: users.length,
    workoutLogCount,
    recommendationCount,
    users,
  };
};
