export type AnalyticsRange = '7d' | '30d' | '90d';

export interface FrequencyEntry {
  date: string;
  count: number;
}

export interface PlannedVsActualEntry {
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
  groupKey?: string;
  exerciseName: string;
  date?: string;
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
  plateau: {
    isPlateau: boolean;
    sessionCount: number;
    spanDays: number;
    weeklyGainPercent: number | null;
    startOneRepMaxKg: number | null;
    endOneRepMaxKg: number | null;
    reason: string;
  };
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
  _id: string;
  workoutDate: string | Date;
  dayName: string;
  focus: string;
  plannedDuration: number;
  actualDuration: number | null;
  status: 'completed' | 'abandoned' | 'in_progress';
  completedAt: string | Date | null;
  startedAt: string | Date;
}

export interface StreakSummary {
  currentStreak: number;
  longestStreak: number;
}

export interface AnalyticsSummary {
  range?: string;
  timeZone?: string;
  cutoff?: string;
  totalWorkouts: number;
  completedWorkouts: number;
  abandonedWorkouts: number;
  inProgressWorkouts: number;
  completionRate: number;
  totalPlannedMinutes: number;
  totalActualMinutes: number;
  averageActualMinutes: number;
  frequency: FrequencyEntry[];
  plannedVsActual: PlannedVsActualEntry[];
  completion: CompletionBreakdown;
  exercisePerformance: ExercisePerformanceEntry[];
  strengthTrends?: StrengthTrendEntry[];
  weeklySetsPerMuscle?: WeeklyMuscleSetsEntry[];
  plateauFlags?: PlateauFlagEntry[];
  recentActivity: RecentActivityEntry[];
  streaks?: StreakSummary;
}

export interface AnalyticsResponse {
  success: boolean;
  analytics: AnalyticsSummary;
}
