/**
 * Analytics service — all queries are scoped to authenticated userId.
 * Error class follows the project convention (status, code, name).
 */

import { Types } from 'mongoose';
import { WorkoutLog, type IWorkoutExerciseLog, type IWorkoutLog, type WorkoutLogStatus } from '../models/WorkoutLog';
import { Exercise } from '../models/Exercise';
import { detectPlateau, estimateOneRepMax, type CoachingSessionInput, type PlateauResult } from './coaching';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export class AnalyticsServiceError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, message: string, code: string) {
    super(message);
    this.name = 'AnalyticsServiceError';
    this.status = status;
    this.code = code;
  }
}

export interface FrequencyEntry {
  date: string;
  count: number;
}

export interface PlannedVsActual {
  date: string;
  plannedMinutes: number;
  actualMinutes: number;
}

export interface CompletionBreakdown {
  completed: number;
  abandoned: number;
}

export interface ExercisePerformanceEntry {
  exerciseKey?: string;
  groupKey: string;
  exerciseName: string;
  date: string;
  plannedSets: number;
  plannedReps: number;
  actualSets: number;
  actualReps: number;
}

export interface StrengthTrendPoint {
  date: string;
  estimatedOneRepMaxKg: number;
}

export interface StrengthTrendEntry {
  exerciseKey?: string;
  groupKey: string;
  exerciseName: string;
  points: StrengthTrendPoint[];
  latestOneRepMaxKg: number;
  isEstimate: true;
  plateau: PlateauResult;
}

export interface WeeklyMuscleSetsEntry {
  weekStart: string;
  muscle: string;
  sets: number;
}

export interface PlateauFlagEntry {
  exerciseKey?: string;
  groupKey: string;
  exerciseName: string;
  reason: string;
  sessionCount: number;
  spanDays: number;
  weeklyGainPercent: number | null;
}

export interface RecentActivityEntry {
  _id: Types.ObjectId;
  workoutDate: Date;
  dayName: string;
  focus: string;
  plannedDuration: number;
  actualDuration: number | null;
  status: WorkoutLogStatus;
  completedAt: Date | null;
  startedAt: Date;
}

export interface StreakSummary {
  currentStreak: number;
  longestStreak: number;
}

export interface AnalyticsSummaryResult {
  range: string;
  timeZone: string;
  cutoff: string;
  totalWorkouts: number;
  completedWorkouts: number;
  abandonedWorkouts: number;
  inProgressWorkouts: number;
  completionRate: number;
  totalPlannedMinutes: number;
  totalActualMinutes: number;
  averageActualMinutes: number;
  frequency: FrequencyEntry[];
  plannedVsActual: PlannedVsActual[];
  completion: CompletionBreakdown;
  exercisePerformance: ExercisePerformanceEntry[];
  strengthTrends: StrengthTrendEntry[];
  weeklySetsPerMuscle: WeeklyMuscleSetsEntry[];
  plateauFlags: PlateauFlagEntry[];
  recentActivity: RecentActivityEntry[];
  streaks: StreakSummary;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function resolveTimeZone(timeZone?: string): string {
  if (timeZone && isValidTimeZone(timeZone)) {
    return timeZone;
  }
  return 'UTC';
}

/**
 * Formats a Date as YYYY-MM-DD in the given IANA time zone.
 */
export function formatDateInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Adds whole calendar days to a YYYY-MM-DD string using pure UTC calendar math.
 */
export function addCalendarDays(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Whole calendar day difference (later - earlier) between two YYYY-MM-DD strings.
 */
export function diffCalendarDays(earlierDateStr: string, laterDateStr: string): number {
  const [y1, m1, d1] = earlierDateStr.split('-').map(Number);
  const [y2, m2, d2] = laterDateStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / MS_PER_DAY);
}

/**
 * Returns the Monday YYYY-MM-DD starting the week containing `dateStr`.
 */
export function getMondayWeekStart(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = dt.getUTCDay(); // 0 = Sunday, 1 = Monday, ...
  const offset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  return addCalendarDays(dateStr, offset);
}

/**
 * Converts a local calendar midnight (YYYY-MM-DD 00:00:00) in `timeZone` to a UTC Date.
 */
export function startOfDayInTimeZone(dateStr: string, timeZone: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utcGuess = new Date(Date.UTC(y, m - 1, d, 0, 0, 0));

  const getOffsetMs = (instant: Date): number => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(instant);

    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const hour = get('hour') === 24 ? 0 : get('hour');
    const asUtc = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      hour,
      get('minute'),
      get('second'),
    );
    return asUtc - instant.getTime();
  };

  const firstOffset = getOffsetMs(utcGuess);
  const candidate = new Date(utcGuess.getTime() - firstOffset);
  const secondOffset = getOffsetMs(candidate);
  return new Date(utcGuess.getTime() - secondOffset);
}

/**
 * Map a range string (7d, 30d, 90d, 4w, 3m) to the start-of-day cutoff Date
 * in the user's time zone.
 */
export function mapRangeToCutoff(
  range: string,
  timeZone = 'UTC',
  now = new Date(),
): Date {
  const tz = resolveTimeZone(timeZone);
  const num = parseInt(range, 10);
  const unit = range.slice(-1).toLowerCase();
  const todayStr = formatDateInTimeZone(now, tz);

  let cutoffDateStr: string;
  switch (unit) {
    case 'd':
      cutoffDateStr = addCalendarDays(todayStr, -(num - 1));
      break;
    case 'w':
      cutoffDateStr = addCalendarDays(todayStr, -(num * 7 - 1));
      break;
    case 'm': {
      const [y, m, d] = todayStr.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1 - num, d));
      cutoffDateStr = dt.toISOString().slice(0, 10);
      break;
    }
    default:
      throw new Error(`Unsupported range unit: ${unit}`);
  }

  return startOfDayInTimeZone(cutoffDateStr, tz);
}

const getExerciseGroupKey = (exercise: IWorkoutExerciseLog): { groupKey: string; exerciseKey?: string } => {
  const key = typeof exercise.exerciseKey === 'string' ? exercise.exerciseKey.trim() : '';
  if (key.length > 0) {
    return { groupKey: key, exerciseKey: key };
  }
  return { groupKey: exercise.exerciseName.trim().toLowerCase() };
};

const getExerciseActualSummary = (
  exercise: IWorkoutExerciseLog,
): { actualSets: number; actualReps: number } => {
  if (Array.isArray(exercise.sets) && exercise.sets.length > 0) {
    const completedSets = [...exercise.sets]
      .filter((s) => s.completed)
      .sort((a, b) => a.setNumber - b.setNumber);
    const lastWithReps = [...completedSets]
      .reverse()
      .find((s) => typeof s.actualReps === 'number');

    return {
      actualSets: completedSets.length,
      actualReps: lastWithReps?.actualReps ?? exercise.actualReps ?? 0,
    };
  }

  return {
    actualSets: typeof exercise.actualSets === 'number' ? exercise.actualSets : 0,
    actualReps: typeof exercise.actualReps === 'number' ? exercise.actualReps : 0,
  };
};

const toCompletedSetCount = (exercise: IWorkoutExerciseLog): number => {
  if (Array.isArray(exercise.sets) && exercise.sets.length > 0) {
    return exercise.sets.filter((s) => s.completed).length;
  }
  if (typeof exercise.actualSets === 'number' && exercise.actualSets > 0) {
    return exercise.actualSets;
  }
  return exercise.completed ? 1 : 0;
};

/**
 * Computes current and longest consecutive-day streaks using completed workouts
 * and day boundaries in the user's time zone.
 */
export function computeStreaksFromDates(
  completedDates: Date[],
  timeZone = 'UTC',
  now = new Date(),
): StreakSummary {
  const tz = resolveTimeZone(timeZone);
  const uniqueDays = Array.from(
    new Set(completedDates.map((d) => formatDateInTimeZone(new Date(d), tz))),
  ).sort();

  if (uniqueDays.length === 0) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  let longestStreak = 1;
  let running = 1;
  for (let i = 1; i < uniqueDays.length; i += 1) {
    const diff = diffCalendarDays(uniqueDays[i - 1], uniqueDays[i]);
    if (diff === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > longestStreak) {
      longestStreak = running;
    }
  }

  const todayStr = formatDateInTimeZone(now, tz);
  const latestStr = uniqueDays[uniqueDays.length - 1];
  const gapFromToday = diffCalendarDays(latestStr, todayStr);

  // If the most recent completed workout was today (0) or yesterday (1), streak is active.
  // Any older gap means current streak has lapsed to 0.
  let currentStreak = 0;
  if (gapFromToday === 0) {
    currentStreak = 1;
    for (let i = uniqueDays.length - 2; i >= 0; i -= 1) {
      if (diffCalendarDays(uniqueDays[i], uniqueDays[i + 1]) === 1) {
        currentStreak += 1;
      } else {
        break;
      }
    }
  }

  return { currentStreak, longestStreak };
}

export async function getStreak(
  userId: string,
  timeZone = 'UTC',
  now = new Date(),
): Promise<StreakSummary> {
  const objectId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : new Types.ObjectId();
  const docs = await WorkoutLog.find({ userId: objectId, status: 'completed' })
    .select('workoutDate')
    .lean<Array<{ workoutDate: Date }>>()
    .exec();

  return computeStreaksFromDates(
    docs.map((d) => d.workoutDate),
    timeZone,
    now,
  );
}

/**
 * Core analytics summary scoped strictly to `req.user._id` and the selected
 * date range (`workoutDate >= cutoff`), with day/week boundaries evaluated in
 * the user's IANA time zone.
 */
export async function getSummary(
  userId: string,
  range: string,
  cutoff: Date,
  timeZone = 'UTC',
  now = new Date(),
): Promise<AnalyticsSummaryResult> {
  const tz = resolveTimeZone(timeZone);
  const objectId = Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : new Types.ObjectId();

  // Fetch all logs inside the date range once (user-scoped).
  const logsInRange = await WorkoutLog.find({
    userId: objectId,
    workoutDate: { $gte: cutoff },
  })
    .sort({ workoutDate: 1, createdAt: 1 })
    .lean<IWorkoutLog[]>()
    .exec();

  const completedLogs = logsInRange.filter((log) => log.status === 'completed');
  const abandonedLogs = logsInRange.filter((log) => log.status === 'abandoned');
  const inProgressLogs = logsInRange.filter((log) => log.status === 'in_progress');

  const totalWorkouts = logsInRange.length;
  const completedCount = completedLogs.length;
  const abandonedCount = abandonedLogs.length;
  const inProgressCount = inProgressLogs.length;
  const completionRate = totalWorkouts > 0 ? (completedCount / totalWorkouts) * 100 : 0;

  const totalPlannedMinutes = completedLogs.reduce(
    (sum, log) => sum + (typeof log.plannedDuration === 'number' ? log.plannedDuration : 0),
    0,
  );
  const totalActualMinutes = completedLogs.reduce(
    (sum, log) => sum + (typeof log.actualDuration === 'number' ? log.actualDuration : 0),
    0,
  );
  const averageActualMinutes = completedCount > 0 ? totalActualMinutes / completedCount : 0;

  // --- Frequency (daily count for all logs in range, in user time zone) ---
  const frequencyMap = new Map<string, number>();
  for (const log of logsInRange) {
    const day = formatDateInTimeZone(new Date(log.workoutDate), tz);
    frequencyMap.set(day, (frequencyMap.get(day) ?? 0) + 1);
  }
  const frequency: FrequencyEntry[] = Array.from(frequencyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }));

  // --- Planned vs actual per day (completed logs in range, in user time zone) ---
  const plannedVsActualMap = new Map<string, { plannedMinutes: number; actualMinutes: number }>();
  for (const log of completedLogs) {
    const day = formatDateInTimeZone(new Date(log.workoutDate), tz);
    const prev = plannedVsActualMap.get(day) ?? { plannedMinutes: 0, actualMinutes: 0 };
    plannedVsActualMap.set(day, {
      plannedMinutes: prev.plannedMinutes + (log.plannedDuration ?? 0),
      actualMinutes: prev.actualMinutes + (log.actualDuration ?? 0),
    });
  }
  const plannedVsActual: PlannedVsActual[] = Array.from(plannedVsActualMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, values]) => ({ date, ...values }));

  // --- Exercise performance (grouped by exerciseKey with name fallback) ---
  const perfMap = new Map<string, ExercisePerformanceEntry>();
  // --- Coaching sessions per exercise group for strength trends & plateaus ---
  const trendSessionsMap = new Map<
    string,
    {
      exerciseKey?: string;
      exerciseName: string;
      sessions: CoachingSessionInput[];
      dailyBest1RM: Map<string, number>;
    }
  >();

  // Collect keys/names to look up primary muscles from Exercise catalog.
  const lookupKeys = new Set<string>();
  const lookupNames = new Set<string>();

  for (const log of completedLogs) {
    const localDate = formatDateInTimeZone(new Date(log.workoutDate), tz);

    for (const exercise of log.exercises ?? []) {
      const { groupKey, exerciseKey } = getExerciseGroupKey(exercise);
      const { actualSets, actualReps } = getExerciseActualSummary(exercise);

      if (exerciseKey) lookupKeys.add(exerciseKey);
      if (exercise.exerciseName) lookupNames.add(exercise.exerciseName.trim());

      const perfBucketKey = `${localDate}::${groupKey}`;
      const existingPerf = perfMap.get(perfBucketKey);
      if (existingPerf) {
        existingPerf.plannedSets = Math.max(existingPerf.plannedSets, exercise.plannedSets ?? 0);
        existingPerf.plannedReps = Math.max(existingPerf.plannedReps, exercise.plannedReps ?? 0);
        existingPerf.actualSets = Math.max(existingPerf.actualSets, actualSets);
        existingPerf.actualReps = Math.max(existingPerf.actualReps, actualReps);
        if (!existingPerf.exerciseKey && exerciseKey) existingPerf.exerciseKey = exerciseKey;
      } else {
        perfMap.set(perfBucketKey, {
          ...(exerciseKey ? { exerciseKey } : {}),
          groupKey,
          exerciseName: exercise.exerciseName,
          date: localDate,
          plannedSets: exercise.plannedSets ?? 0,
          plannedReps: exercise.plannedReps ?? 0,
          actualSets,
          actualReps,
        });
      }

      // Strength trend session collection (v2 sets with weight & 1-10 reps)
      const sets = Array.isArray(exercise.sets) ? exercise.sets : [];
      let best1RM: number | null = null;
      for (const set of sets) {
        if (!set.completed) continue;
        const est = estimateOneRepMax(set.weightKg, set.actualReps);
        if (est && (best1RM === null || est.valueKg > best1RM)) {
          best1RM = est.valueKg;
        }
      }

      if (best1RM !== null) {
        let entry = trendSessionsMap.get(groupKey);
        if (!entry) {
          entry = {
            ...(exerciseKey ? { exerciseKey } : {}),
            exerciseName: exercise.exerciseName,
            sessions: [],
            dailyBest1RM: new Map<string, number>(),
          };
          trendSessionsMap.set(groupKey, entry);
        }
        entry.exerciseName = exercise.exerciseName;
        if (!entry.exerciseKey && exerciseKey) entry.exerciseKey = exerciseKey;
        entry.sessions.push({
          workoutDate: log.workoutDate,
          sets: sets.map((s) => ({
            setNumber: s.setNumber,
            actualReps: s.actualReps,
            weightKg: s.weightKg,
            durationSeconds: s.durationSeconds,
            rpe: s.rpe,
            completed: s.completed,
          })),
          painReported: exercise.painReported,
          skipped: exercise.skipped,
          skipReason: exercise.skipReason,
        });
        const prevBest = entry.dailyBest1RM.get(localDate);
        if (prevBest === undefined || best1RM > prevBest) {
          entry.dailyBest1RM.set(localDate, best1RM);
        }
      }
    }
  }

  const exercisePerformance = Array.from(perfMap.values()).sort(
    (a, b) => a.date.localeCompare(b.date) || a.exerciseName.localeCompare(b.exerciseName),
  );

  // --- Strength trends & plateau flags ---
  const strengthTrends: StrengthTrendEntry[] = [];
  const plateauFlags: PlateauFlagEntry[] = [];

  for (const [groupKey, entry] of trendSessionsMap.entries()) {
    const points: StrengthTrendPoint[] = Array.from(entry.dailyBest1RM.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, estimatedOneRepMaxKg]) => ({ date, estimatedOneRepMaxKg }));

    if (points.length === 0) continue;

    const plateau = detectPlateau(entry.sessions);
    strengthTrends.push({
      ...(entry.exerciseKey ? { exerciseKey: entry.exerciseKey } : {}),
      groupKey,
      exerciseName: entry.exerciseName,
      points,
      latestOneRepMaxKg: points[points.length - 1].estimatedOneRepMaxKg,
      isEstimate: true,
      plateau,
    });

    if (plateau.isPlateau) {
      plateauFlags.push({
        ...(entry.exerciseKey ? { exerciseKey: entry.exerciseKey } : {}),
        groupKey,
        exerciseName: entry.exerciseName,
        reason: plateau.reason,
        sessionCount: plateau.sessionCount,
        spanDays: plateau.spanDays,
        weeklyGainPercent: plateau.weeklyGainPercent,
      });
    }
  }

  strengthTrends.sort((a, b) => a.exerciseName.localeCompare(b.exerciseName));
  plateauFlags.sort((a, b) => a.exerciseName.localeCompare(b.exerciseName));

  // --- Weekly sets per muscle (using Exercise catalog primaryMuscles) ---
  const weeklySetsPerMuscle: WeeklyMuscleSetsEntry[] = [];
  if (lookupKeys.size > 0 || lookupNames.size > 0) {
    const catalogDocs = await Exercise.find(
      {
        $or: [
          ...(lookupKeys.size > 0 ? [{ key: { $in: Array.from(lookupKeys) } }] : []),
          ...(lookupNames.size > 0 ? [{ name: { $in: Array.from(lookupNames) } }] : []),
        ],
      },
      { key: 1, name: 1, primaryMuscles: 1 },
    )
      .lean<Array<{ key: string; name: string; primaryMuscles: string[] }>>()
      .exec();

    const musclesByKey = new Map<string, string[]>();
    const musclesByName = new Map<string, string[]>();
    for (const doc of catalogDocs) {
      const muscles = (doc.primaryMuscles ?? []).map((m) => m.trim().toLowerCase()).filter(Boolean);
      if (muscles.length === 0) continue;
      musclesByKey.set(doc.key, muscles);
      musclesByName.set(doc.name.trim().toLowerCase(), muscles);
    }

    const bucketMap = new Map<string, number>();
    for (const log of completedLogs) {
      const localDate = formatDateInTimeZone(new Date(log.workoutDate), tz);
      const weekStart = getMondayWeekStart(localDate);

      for (const exercise of log.exercises ?? []) {
        const setCount = toCompletedSetCount(exercise);
        if (setCount <= 0) continue;
        const { exerciseKey } = getExerciseGroupKey(exercise);
        const muscles =
          (exerciseKey ? musclesByKey.get(exerciseKey) : undefined) ??
          musclesByName.get(exercise.exerciseName.trim().toLowerCase());
        if (!muscles) continue;

        for (const muscle of muscles) {
          const bucketKey = `${weekStart}::${muscle}`;
          bucketMap.set(bucketKey, (bucketMap.get(bucketKey) ?? 0) + setCount);
        }
      }
    }

    for (const [bucketKey, sets] of bucketMap.entries()) {
      const [weekStart, muscle] = bucketKey.split('::');
      weeklySetsPerMuscle.push({ weekStart, muscle, sets });
    }
    weeklySetsPerMuscle.sort(
      (a, b) => a.weekStart.localeCompare(b.weekStart) || a.muscle.localeCompare(b.muscle),
    );
  }

  // --- Recent activity (last 5 completed workouts IN RANGE) ---
  const recentActivity: RecentActivityEntry[] = [...completedLogs]
    .sort((a, b) => {
      const ta = new Date(a.completedAt ?? a.workoutDate).getTime();
      const tb = new Date(b.completedAt ?? b.workoutDate).getTime();
      return tb - ta;
    })
    .slice(0, 5)
    .map((w) => ({
      _id: w._id instanceof Types.ObjectId ? w._id : new Types.ObjectId(),
      workoutDate: w.workoutDate instanceof Date ? w.workoutDate : new Date(w.workoutDate),
      dayName: w.dayName,
      focus: w.focus,
      plannedDuration: typeof w.plannedDuration === 'number' ? w.plannedDuration : 0,
      actualDuration: w.actualDuration != null ? w.actualDuration : null,
      status: w.status,
      completedAt: w.completedAt instanceof Date ? w.completedAt : null,
      startedAt: w.startedAt instanceof Date ? w.startedAt : new Date(w.startedAt),
    }));

  // --- Streaks (user time zone) ---
  const streaks = await getStreak(userId, tz, now);

  return {
    range,
    timeZone: tz,
    cutoff: cutoff.toISOString(),
    totalWorkouts,
    completedWorkouts: completedCount,
    abandonedWorkouts: abandonedCount,
    inProgressWorkouts: inProgressCount,
    completionRate,
    totalPlannedMinutes,
    totalActualMinutes,
    averageActualMinutes: Math.round(averageActualMinutes),
    frequency,
    plannedVsActual,
    completion: { completed: completedCount, abandoned: abandonedCount },
    exercisePerformance,
    strengthTrends,
    weeklySetsPerMuscle,
    plateauFlags,
    recentActivity,
    streaks,
  };
}
