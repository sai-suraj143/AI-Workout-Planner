import { z } from 'zod';
import { pseudonymizeId } from './mlExport.service';
import { estimateOneRepMax } from './coaching/coaching.rules';
import type { IWorkoutExerciseLog, IWorkoutLog } from '../models/WorkoutLog';
import type { IFitnessProfile } from '../models/FitnessProfile';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 500;
const MIN_TIMEOUT_MS = 50;
const MAX_TIMEOUT_MS = 3000;

const EXPERIENCE_LEVEL_MAP: Record<string, number> = {
  beginner: 0,
  intermediate: 1,
  advanced: 2,
};

export const ShadowPredictionResponseSchema = z.object({
  model_version: z.string().min(1),
  shadow_mode: z.literal(true),
  predicted_at: z.string().min(1),
  strength_predictions: z
    .array(
      z.object({
        exercise_key: z.string().nullable().optional(),
        predicted_e1rm_kg: z.number().nullable().optional(),
        baseline_last_e1rm_kg: z.number().nullable().optional(),
        is_estimate: z.boolean().optional(),
      }),
    )
    .default([]),
  adherence_prediction: z
    .object({
      completion_probability: z.number().min(0).max(1),
      baseline_prior_rate: z.number().min(0).max(1),
    })
    .nullable()
    .optional(),
});

export type ShadowPredictionResponse = z.infer<typeof ShadowPredictionResponseSchema>;

export interface ShadowStrengthRequest {
  exercise_key?: string;
  features: Record<string, number | null>;
}

export interface ShadowPredictPayload {
  pseudo_user_id: string;
  prediction_date: string;
  strength_requests: ShadowStrengthRequest[];
  adherence_features: Record<string, number | null>;
}

export interface ShadowPredictResult {
  ok: boolean;
  response?: ShadowPredictionResponse;
  fallbackReason?:
    | 'disabled'
    | 'not_configured'
    | 'timeout'
    | 'http_error'
    | 'invalid_response'
    | 'network_error';
  latencyMs: number;
  statusCode?: number;
}

export interface MlShadowConfig {
  enabled: boolean;
  serviceUrl: string;
  serviceToken: string;
  salt: string;
  timeoutMs: number;
}

const clampTimeoutMs = (raw: string | number | undefined): number => {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_TIMEOUT_MS;
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.trunc(num)));
};

export const readMlShadowConfig = (env: NodeJS.ProcessEnv = process.env): MlShadowConfig => {
  const serviceToken = (env.ML_SERVICE_TOKEN ?? '').trim();
  const salt = (env.ML_EXPORT_SALT ?? serviceToken).trim();
  return {
    enabled: env.ML_SERVICE_ENABLED === 'true',
    serviceUrl: (env.ML_SERVICE_URL ?? '').trim().replace(/\/+$/, ''),
    serviceToken,
    salt,
    timeoutMs: clampTimeoutMs(env.ML_SERVICE_TIMEOUT_MS),
  };
};

const availableTimeMs = (log: IWorkoutLog): number => {
  const date = log.completedAt ?? log.startedAt ?? log.workoutDate;
  return new Date(date).getTime();
};

const bestExerciseStats = (exercise: IWorkoutExerciseLog, cutoffMs: number) => {
  let bestE1rm: number | null = null;
  let bestWeight: number | null = null;
  let bestReps: number | null = null;
  const rpes: number[] = [];
  let volume = 0;
  let completedSets = 0;

  for (const set of exercise.sets ?? []) {
    if (!set.completed) continue;
    if (set.loggedAt && new Date(set.loggedAt).getTime() >= cutoffMs) continue;
    completedSets += 1;
    const w = typeof set.weightKg === 'number' && set.weightKg >= 0 ? set.weightKg : null;
    const r = typeof set.actualReps === 'number' && set.actualReps >= 0 ? set.actualReps : null;
    if (w !== null && r !== null) volume += w * r;
    const est = w !== null && r !== null ? estimateOneRepMax(w, r)?.valueKg ?? null : null;
    if (est !== null && (bestE1rm === null || est > bestE1rm)) {
      bestE1rm = est;
      bestWeight = w;
      bestReps = r;
    } else if (bestWeight === null && w !== null && w > 0) {
      bestWeight = w;
      bestReps = r;
    }
    if (typeof set.rpe === 'number' && Number.isFinite(set.rpe)) {
      rpes.push(set.rpe);
    }
  }

  return {
    bestE1rm,
    bestWeight,
    bestReps,
    meanRpe: rpes.length > 0 ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null,
    completedSets,
    volumeKg: volume > 0 ? volume : null,
  };
};

const linearSlopePerWeek = (points: Array<{ tMs: number; y: number }>): number | null => {
  if (points.length < 2) return null;
  const t0 = points[0].tMs;
  const xs = points.map((p) => (p.tMs - t0) / (7 * MS_PER_DAY));
  const ys = points.map((p) => p.y);
  const span = Math.max(...xs) - Math.min(...xs);
  if (span <= 1e-6) return null;
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i += 1) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }
  if (den <= 1e-9) return null;
  const slope = num / den;
  return Number.isFinite(slope) ? slope : null;
};

const mean = (values: number[]): number | null =>
  values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null;

const std = (values: number[]): number | null => {
  if (values.length === 0) return null;
  if (values.length === 1) return 0;
  const m = mean(values) ?? 0;
  const variance = values.reduce((sum, v) => sum + (v - m) ** 2, 0) / values.length;
  return Math.sqrt(variance);
};

/**
 * Builds strict point-in-time feature vectors (< predictionDate) for shadow scoring.
 * Never includes emails, names, or raw userIds.
 */
export const buildShadowPredictPayload = (params: {
  userId: string;
  salt: string;
  predictionDate: Date;
  logs: IWorkoutLog[];
  profile: IFitnessProfile | null;
  dayIndex: number;
  plannedDurationMin?: number;
  exercises: Array<{
    exerciseKey?: string;
    name: string;
    plannedSets?: number;
    plannedReps?: number;
  }>;
}): ShadowPredictPayload => {
  const cutoffMs = params.predictionDate.getTime();
  const eligibleLogs = params.logs
    .filter(
      (log) =>
        (log.status === 'completed' || log.status === 'abandoned') &&
        availableTimeMs(log) < cutoffMs,
    )
    .sort((a, b) => availableTimeMs(a) - availableTimeMs(b));

  const experienceCode = params.profile
    ? (EXPERIENCE_LEVEL_MAP[params.profile.experienceLevel] ?? 0)
    : 0;
  const goalStrength = params.profile?.goal === 'strength' ? 1 : 0;
  const hasInjury = params.profile?.injuryScreening?.hasCurrentInjury ? 1 : 0;
  const totalPrior30d = eligibleLogs.filter(
    (log) => log.status === 'completed' && cutoffMs - availableTimeMs(log) <= 30 * MS_PER_DAY,
  ).length;

  const strengthRequests: ShadowStrengthRequest[] = params.exercises.map((target) => {
    const history: Array<{
      tMs: number;
      ex: IWorkoutExerciseLog;
      stats: ReturnType<typeof bestExerciseStats>;
    }> = [];

    for (const log of eligibleLogs) {
      const matched = (log.exercises ?? []).find((ex) => {
        if (target.exerciseKey && ex.exerciseKey) {
          return ex.exerciseKey === target.exerciseKey;
        }
        return ex.exerciseName.trim().toLowerCase() === target.name.trim().toLowerCase();
      });
      if (!matched) continue;
      history.push({
        tMs: availableTimeMs(log),
        ex: matched,
        stats: bestExerciseStats(matched, cutoffMs),
      });
    }

    const e1rmPoints = history
      .filter((h) => h.stats.bestE1rm !== null)
      .map((h) => ({ tMs: h.tMs, y: h.stats.bestE1rm as number }));
    const e1rmValues = e1rmPoints.map((p) => p.y);
    const painFlags = history.map((h) =>
      h.ex.painReported === true || h.ex.skipReason === 'pain' ? 1 : 0,
    );
    const last = history[history.length - 1];
    const last3 = e1rmValues.slice(-3);
    const last6 = e1rmValues.slice(-6);

    return {
      ...(target.exerciseKey ? { exercise_key: target.exerciseKey } : {}),
      features: {
        prev_e1rm_1: e1rmValues.length >= 1 ? e1rmValues[e1rmValues.length - 1] : null,
        prev_e1rm_2: e1rmValues.length >= 2 ? e1rmValues[e1rmValues.length - 2] : null,
        prev_e1rm_3: e1rmValues.length >= 3 ? e1rmValues[e1rmValues.length - 3] : null,
        rolling_mean_e1rm_3: mean(last3),
        rolling_mean_e1rm_6: mean(last6),
        rolling_max_e1rm_6: last6.length > 0 ? Math.max(...last6) : null,
        rolling_std_e1rm_6: std(last6),
        e1rm_slope_per_week: linearSlopePerWeek(e1rmPoints.slice(-6)),
        prev_weight_kg: last?.stats.bestWeight ?? null,
        prev_reps: last?.stats.bestReps ?? null,
        prev_rpe: last?.stats.meanRpe ?? null,
        prev_completed_sets: last ? last.stats.completedSets : null,
        prev_volume_kg: last?.stats.volumeKg ?? null,
        prev_pain_reported:
          last && (last.ex.painReported === true || last.ex.skipReason === 'pain') ? 1 : 0,
        prior_pain_rate: mean(painFlags) ?? 0,
        exercise_session_count: history.length,
        days_since_last_exercise_session: last
          ? Math.max(0, (cutoffMs - last.tMs) / MS_PER_DAY)
          : null,
        total_prior_sessions_30d: totalPrior30d,
        experience_level_code: experienceCode,
        goal_strength: goalStrength,
        planned_reps: typeof target.plannedReps === 'number' ? target.plannedReps : null,
        planned_sets: typeof target.plannedSets === 'number' ? target.plannedSets : null,
      },
    };
  });

  const completedLogs = eligibleLogs.filter((log) => log.status === 'completed');
  const logs7d = eligibleLogs.filter((log) => cutoffMs - availableTimeMs(log) <= 7 * MS_PER_DAY);
  const logs28d = eligibleLogs.filter((log) => cutoffMs - availableTimeMs(log) <= 28 * MS_PER_DAY);

  let consecCompleted = 0;
  for (let i = eligibleLogs.length - 1; i >= 0; i -= 1) {
    if (eligibleLogs[i].status === 'completed') consecCompleted += 1;
    else break;
  }
  let consecMissed = 0;
  for (let i = eligibleLogs.length - 1; i >= 0; i -= 1) {
    if (eligibleLogs[i].status === 'abandoned') consecMissed += 1;
    else break;
  }

  let pain28d = 0;
  let skip28d = 0;
  let ex28d = 0;
  for (const log of logs28d) {
    for (const ex of log.exercises ?? []) {
      ex28d += 1;
      if (ex.painReported === true || ex.skipReason === 'pain') pain28d += 1;
      if (ex.skipped) skip28d += 1;
    }
  }

  const durationRatios = completedLogs
    .filter((log) => log.plannedDuration > 0 && log.actualDuration >= 0)
    .map((log) => Math.min(2, log.actualDuration / log.plannedDuration));

  const lastLog = eligibleLogs[eligibleLogs.length - 1];
  const lastCompleted = completedLogs[completedLogs.length - 1];

  return {
    pseudo_user_id: pseudonymizeId('shadow-user', params.userId, params.salt),
    prediction_date: params.predictionDate.toISOString(),
    strength_requests: strengthRequests,
    adherence_features: {
      prior_total_sessions: eligibleLogs.length,
      prior_completed_sessions: completedLogs.length,
      prior_adherence_rate:
        eligibleLogs.length > 0 ? completedLogs.length / eligibleLogs.length : null,
      prior_adherence_rate_7d:
        logs7d.length > 0
          ? logs7d.filter((l) => l.status === 'completed').length / logs7d.length
          : null,
      prior_adherence_rate_28d:
        logs28d.length > 0
          ? logs28d.filter((l) => l.status === 'completed').length / logs28d.length
          : null,
      prior_consecutive_completed: consecCompleted,
      prior_consecutive_missed: consecMissed,
      days_since_last_session: lastLog
        ? Math.max(0, (cutoffMs - availableTimeMs(lastLog)) / MS_PER_DAY)
        : null,
      days_since_last_completed: lastCompleted
        ? Math.max(0, (cutoffMs - availableTimeMs(lastCompleted)) / MS_PER_DAY)
        : null,
      prior_pain_rate_28d: ex28d > 0 ? pain28d / ex28d : 0,
      prior_skip_rate_28d: ex28d > 0 ? skip28d / ex28d : 0,
      prior_avg_duration_ratio: mean(durationRatios),
      day_of_week: params.dayIndex,
      planned_duration_min:
        typeof params.plannedDurationMin === 'number'
          ? params.plannedDurationMin
          : params.profile?.sessionDuration ?? null,
      available_days_count: params.profile?.availableDays?.length ?? 3,
      experience_level_code: experienceCode,
      has_current_injury: hasInjury,
    },
  };
};

export class MlShadowClient {
  private readonly getConfig: () => MlShadowConfig;
  private readonly fetchImpl: typeof fetch;

  constructor(options?: {
    getConfig?: () => MlShadowConfig;
    fetchImpl?: typeof fetch;
  }) {
    this.getConfig = options?.getConfig ?? (() => readMlShadowConfig(process.env));
    this.fetchImpl = options?.fetchImpl ?? fetch;
  }

  isEnabled(): boolean {
    return this.getConfig().enabled;
  }

  async predictShadow(payload: ShadowPredictPayload): Promise<ShadowPredictResult> {
    const started = Date.now();
    const config = this.getConfig();

    if (!config.enabled) {
      return { ok: false, fallbackReason: 'disabled', latencyMs: 0 };
    }
    if (!config.serviceUrl || config.serviceToken.length < 16 || config.salt.length < 16) {
      return { ok: false, fallbackReason: 'not_configured', latencyMs: Date.now() - started };
    }

    try {
      const response = await this.fetchImpl(`${config.serviceUrl}/internal/v1/shadow/predict`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.serviceToken}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(config.timeoutMs),
      });

      const latencyMs = Date.now() - started;

      if (!response.ok) {
        return {
          ok: false,
          fallbackReason: 'http_error',
          statusCode: response.status,
          latencyMs,
        };
      }

      const raw = await response.json();
      const parsed = ShadowPredictionResponseSchema.safeParse(raw);
      if (!parsed.success) {
        return { ok: false, fallbackReason: 'invalid_response', latencyMs };
      }

      return { ok: true, response: parsed.data, latencyMs };
    } catch (error) {
      const latencyMs = Date.now() - started;
      const errName = error instanceof Error ? error.name : '';
      if (errName === 'TimeoutError' || errName === 'AbortError') {
        return { ok: false, fallbackReason: 'timeout', latencyMs };
      }
      return { ok: false, fallbackReason: 'network_error', latencyMs };
    }
  }
}

export const mlShadowClient = new MlShadowClient();
