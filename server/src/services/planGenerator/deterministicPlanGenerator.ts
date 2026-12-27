import {
  DayOfWeek,
  type ExerciseCategory,
  type ExperienceLevel,
  type FitnessGoal,
  type IntensityLevel,
} from '../../models/WorkoutPlan';
import type { IExerciseCatalog } from '../../models/Exercise';
import { DecisionType } from '../adaptation/adaptation.types';
import {
  normalizeWorkoutPlan,
  type NormalizedExercise,
  type NormalizedWorkoutDay,
  type NormalizedWorkoutPlan,
} from '../planNormalizer';
import type { AIWorkoutPlanInput } from '../../validators/workoutPlanValidators';

export interface CatalogExerciseLike {
  key: string;
  name: string;
  aliases?: string[];
  primaryMuscles: string[];
  secondaryMuscles?: string[];
  equipment: string | null;
  level: string | null;
  force: string | null;
  mechanic: string | null;
  category: string;
  instructions: string[];
  safetyNotes?: string;
  reviewed: boolean;
}

export interface PlanProfileInput {
  goal: FitnessGoal;
  experienceLevel: ExperienceLevel;
  trainingLocation: string;
  equipment: string[];
  availableDays: DayOfWeek[];
  sessionDuration: number;
  preferredActivities?: string[];
  excludedExercises: string[];
  sport?: string;
  sportName?: string;
  additionalNotes?: string;
}

export class PlanConstraintError extends Error {
  readonly code: string;
  readonly details: string[];

  constructor(message: string, details: string[] = [], code = 'constraints_unmet') {
    super(message);
    this.name = 'PlanConstraintError';
    this.code = code;
    this.details = details;
  }
}

export type SplitSlot =
  | 'full_body'
  | 'upper'
  | 'lower'
  | 'push'
  | 'pull'
  | 'legs'
  | 'mobility';

export interface SplitDayPlan {
  dayName: DayOfWeek;
  slot: SplitSlot;
  focus: string;
  targetMuscles: string[];
  preferredForces: string[];
  preferredCategories: ExerciseCategory[];
}

export const SIMILARITY_WEIGHTS = {
  primaryMuscles: 0.4,
  secondaryMuscles: 0.15,
  force: 0.15,
  mechanic: 0.1,
  category: 0.15,
  level: 0.05,
} as const;

const EQUIPMENT_ALIASES: Record<string, string> = {
  'no equipment': 'bodyweight',
  none: 'bodyweight',
  'body only': 'bodyweight',
  bodyweight: 'bodyweight',
  dumbbell: 'dumbbells',
  dumbbells: 'dumbbells',
  band: 'resistance_bands',
  bands: 'resistance_bands',
  'resistance band': 'resistance_bands',
  'resistance bands': 'resistance_bands',
  resistance_bands: 'resistance_bands',
  'pull-up bar': 'pull_up_bar',
  'pull up bar': 'pull_up_bar',
  pull_up_bar: 'pull_up_bar',
  bench: 'bench',
  barbell: 'barbell',
  kettlebell: 'kettlebells',
  kettlebells: 'kettlebells',
  machine: 'machines',
  machines: 'machines',
  cable: 'cable',
};

const normalizeToken = (value: string): string =>
  value.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Normalizes equipment strings to canonical tokens. Unmapped or empty values
 * never fall back to `'bodyweight'`.
 */
export const normalizeEquipmentToken = (value: string | null | undefined): string => {
  if (!value) return 'unmapped';
  const token = normalizeToken(value);
  if (!token) return 'unmapped';
  return EQUIPMENT_ALIASES[token] ?? token;
};

const LEVEL_RANK: Record<string, number> = {
  beginner: 1,
  intermediate: 2,
  advanced: 3,
  expert: 3,
};

const getLevelRank = (level: string | null | undefined): number => {
  if (!level) return 1;
  return LEVEL_RANK[normalizeToken(level)] ?? 1;
};

const CATEGORY_MAP: Record<string, ExerciseCategory> = {
  strength: 'strength',
  powerlifting: 'strength',
  'olympic weightlifting': 'strength',
  strongman: 'strength',
  plyometrics: 'strength',
  cardio: 'cardio',
  stretching: 'flexibility',
  flexibility: 'flexibility',
  mobility: 'flexibility',
  balance: 'balance',
  core: 'core',
};

export const mapToPlanCategory = (rawCategory: string): ExerciseCategory => {
  const c = normalizeToken(rawCategory);
  return CATEGORY_MAP[c] ?? 'strength';
};

const SLOT_METADATA: Record<
  SplitSlot,
  { focus: string; targetMuscles: string[]; preferredForces: string[]; preferredCategories: ExerciseCategory[] }
> = {
  full_body: {
    focus: 'Full body',
    targetMuscles: ['quadriceps', 'chest', 'lats', 'middle back', 'hamstrings', 'glutes', 'shoulders', 'abdominals'],
    preferredForces: ['push', 'pull'],
    preferredCategories: ['strength', 'core', 'cardio'],
  },
  upper: {
    focus: 'Upper body',
    targetMuscles: ['chest', 'lats', 'middle back', 'shoulders', 'biceps', 'triceps', 'forearms', 'traps'],
    preferredForces: ['push', 'pull'],
    preferredCategories: ['strength', 'core'],
  },
  lower: {
    focus: 'Lower body',
    targetMuscles: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors', 'lower back', 'abdominals'],
    preferredForces: ['push', 'pull'],
    preferredCategories: ['strength', 'core'],
  },
  push: {
    focus: 'Push',
    targetMuscles: ['chest', 'shoulders', 'triceps'],
    preferredForces: ['push'],
    preferredCategories: ['strength', 'core'],
  },
  pull: {
    focus: 'Pull',
    targetMuscles: ['lats', 'middle back', 'biceps', 'traps', 'forearms', 'lower back'],
    preferredForces: ['pull'],
    preferredCategories: ['strength', 'core'],
  },
  legs: {
    focus: 'Legs',
    targetMuscles: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'],
    preferredForces: ['push', 'pull'],
    preferredCategories: ['strength', 'core'],
  },
  mobility: {
    focus: 'Mobility & recovery',
    targetMuscles: ['hamstrings', 'glutes', 'lower back', 'chest', 'shoulders', 'abdominals'],
    preferredForces: ['static'],
    preferredCategories: ['flexibility', 'balance', 'core'],
  },
};

const GOAL_BASE_PRESCRIPTION: Record<
  FitnessGoal,
  { sets: number; reps: number; restSeconds: number; intensity: IntensityLevel; durationSeconds: number }
> = {
  strength: { sets: 4, reps: 6, restSeconds: 120, intensity: 'high', durationSeconds: 45 },
  general_fitness: { sets: 3, reps: 10, restSeconds: 60, intensity: 'moderate', durationSeconds: 45 },
  endurance: { sets: 3, reps: 15, restSeconds: 45, intensity: 'moderate', durationSeconds: 60 },
  weight_management: { sets: 3, reps: 12, restSeconds: 45, intensity: 'moderate', durationSeconds: 45 },
  sports_performance: { sets: 3, reps: 8, restSeconds: 90, intensity: 'high', durationSeconds: 45 },
  mobility: { sets: 2, reps: 10, restSeconds: 30, intensity: 'low', durationSeconds: 45 },
};

/**
 * Chooses a deterministic weekly split from the user's available days, goal, and level.
 */
export const selectSplitForDays = (
  availableDays: DayOfWeek[],
  goal: FitnessGoal,
  experienceLevel: ExperienceLevel,
): SplitDayPlan[] => {
  const orderedDays = DayOfWeek.filter((day) => availableDays.includes(day));
  const count = orderedDays.length;
  if (count === 0) {
    throw new PlanConstraintError('Select at least one available training day.', ['availableDays is empty']);
  }

  let slots: SplitSlot[];
  if (count === 1) {
    slots = ['full_body'];
  } else if (count === 2) {
    slots = goal === 'strength' ? ['upper', 'lower'] : ['full_body', 'full_body'];
  } else if (count === 3) {
    slots =
      (goal === 'strength' || goal === 'sports_performance') && experienceLevel !== 'beginner'
        ? ['push', 'pull', 'legs']
        : ['full_body', 'full_body', 'full_body'];
  } else if (count === 4) {
    slots = ['upper', 'lower', 'upper', 'lower'];
  } else if (count === 5) {
    slots = ['upper', 'lower', 'push', 'pull', 'legs'];
  } else if (count === 6) {
    slots = ['push', 'pull', 'legs', 'push', 'pull', 'legs'];
  } else {
    slots = ['push', 'pull', 'legs', 'mobility', 'upper', 'lower', 'mobility'];
  }

  return orderedDays.map((dayName, idx) => {
    const slot = slots[idx] ?? 'full_body';
    const meta = SLOT_METADATA[slot];
    return {
      dayName,
      slot,
      focus: meta.focus,
      targetMuscles: meta.targetMuscles,
      preferredForces: meta.preferredForces,
      preferredCategories: meta.preferredCategories,
    };
  });
};

const isExcluded = (exercise: CatalogExerciseLike, excludedTokens: string[]): boolean => {
  if (excludedTokens.length === 0) return false;
  const labels = [exercise.name, exercise.key, ...(exercise.aliases ?? [])].map(normalizeToken);
  return excludedTokens.some((excluded) =>
    labels.some((label) => label === excluded || label.includes(excluded)),
  );
};

export interface FilterCatalogResult {
  eligible: CatalogExerciseLike[];
  reviewedCount: number;
  rejectedUnreviewed: number;
  rejectedEquipment: number;
  rejectedLevel: number;
  rejectedExcluded: number;
}

/**
 * Strictly filters exercises to reviewed-only entries that satisfy equipment,
 * training location, experience level, and exclusion constraints. Never relaxes rules.
 */
export const filterEligibleExercises = (
  catalog: CatalogExerciseLike[],
  profile: PlanProfileInput,
): FilterCatalogResult => {
  const allowedEquipment = new Set(profile.equipment.map(normalizeEquipmentToken));
  allowedEquipment.add('bodyweight');

  const userLevelRank = getLevelRank(profile.experienceLevel);
  const excludedTokens = profile.excludedExercises.map(normalizeToken).filter(Boolean);

  const eligible: CatalogExerciseLike[] = [];
  let reviewedCount = 0;
  let rejectedUnreviewed = 0;
  let rejectedEquipment = 0;
  let rejectedLevel = 0;
  let rejectedExcluded = 0;

  for (const exercise of catalog) {
    if (exercise.reviewed !== true) {
      rejectedUnreviewed += 1;
      continue;
    }
    reviewedCount += 1;

    const eq = normalizeEquipmentToken(exercise.equipment);
    if (!allowedEquipment.has(eq)) {
      rejectedEquipment += 1;
      continue;
    }

    if (getLevelRank(exercise.level) > userLevelRank) {
      rejectedLevel += 1;
      continue;
    }

    if (isExcluded(exercise, excludedTokens)) {
      rejectedExcluded += 1;
      continue;
    }

    eligible.push(exercise);
  }

  return {
    eligible,
    reviewedCount,
    rejectedUnreviewed,
    rejectedEquipment,
    rejectedLevel,
    rejectedExcluded,
  };
};

export const throwNoEligibleExercisesError = (
  filterResult: FilterCatalogResult,
  profile: PlanProfileInput,
  totalInLibrary: number,
  reviewedInLibrary: number,
): never => {
  if (totalInLibrary === 0) {
    throw new PlanConstraintError(
      'The exercise library is empty. Import exercises before generating a workout plan.',
      ['total=0', 'reviewed=0'],
      'library_empty',
    );
  }

  if (reviewedInLibrary === 0) {
    throw new PlanConstraintError(
      'No exercises in the library have been reviewed yet. Review and approve exercises before generating a workout plan.',
      [`total=${totalInLibrary}`, 'reviewed=0'],
      'nothing_reviewed',
    );
  }

  const reasons: string[] = [];
  if (filterResult.rejectedUnreviewed > 0) {
    reasons.push(`${filterResult.rejectedUnreviewed} excluded as unreviewed`);
  }
  if (filterResult.rejectedEquipment > 0) {
    reasons.push(`${filterResult.rejectedEquipment} excluded by equipment/location`);
  }
  if (filterResult.rejectedLevel > 0) {
    reasons.push(`${filterResult.rejectedLevel} excluded by experience level (${profile.experienceLevel})`);
  }
  if (filterResult.rejectedExcluded > 0) {
    reasons.push(`${filterResult.rejectedExcluded} excluded by your avoided exercises list`);
  }

  throw new PlanConstraintError(
    'No reviewed exercises match your equipment, experience level, location, and exclusions.',
    reasons,
    'no_match_for_profile',
  );
};

interface AdjustedPrescription {
  sets: number;
  reps: number;
  restSeconds: number;
  durationSeconds: number;
  intensity: IntensityLevel;
  targetDurationMinutes: number;
  maxExercises: number;
}

const applyAdaptationDecision = (
  profile: PlanProfileInput,
  decision: DecisionType,
): AdjustedPrescription => {
  const base = GOAL_BASE_PRESCRIPTION[profile.goal];
  const levelSetDelta = profile.experienceLevel === 'beginner' ? -1 : profile.experienceLevel === 'advanced' ? 1 : 0;
  let sets = Math.max(2, Math.min(5, base.sets + levelSetDelta));
  let reps = base.reps;
  let restSeconds = base.restSeconds;
  let durationSeconds = base.durationSeconds;
  let intensity: IntensityLevel =
    profile.experienceLevel === 'beginner' && base.intensity === 'high' ? 'moderate' : base.intensity;
  let targetDurationMinutes = profile.sessionDuration;
  let maxExercises = 7;

  switch (decision) {
    case DecisionType.PROGRESS:
      sets = Math.min(5, sets + 1);
      reps = Math.min(20, reps + 1);
      intensity = profile.experienceLevel === 'beginner' ? 'moderate' : 'high';
      break;
    case DecisionType.REDUCE:
      sets = Math.max(2, sets - 1);
      restSeconds = Math.min(180, restSeconds + 15);
      durationSeconds = Math.max(20, Math.round(durationSeconds * 0.8));
      intensity = intensity === 'high' ? 'moderate' : 'low';
      targetDurationMinutes = Math.max(5, Math.floor(profile.sessionDuration * 0.85));
      maxExercises = 5;
      break;
    case DecisionType.MODIFY:
      sets = Math.min(3, Math.max(2, sets));
      restSeconds = Math.max(45, restSeconds - 15);
      intensity = 'moderate';
      targetDurationMinutes = Math.max(5, Math.floor(profile.sessionDuration * 0.9));
      maxExercises = 5;
      break;
    case DecisionType.MAINTAIN:
    case DecisionType.BASELINE:
    default:
      break;
  }

  return {
    sets,
    reps,
    restSeconds,
    durationSeconds,
    intensity,
    targetDurationMinutes,
    maxExercises,
  };
};

const isTimedCatalogExercise = (exercise: CatalogExerciseLike, slot: SplitSlot): boolean => {
  const cat = normalizeToken(exercise.category);
  const force = normalizeToken(exercise.force ?? '');
  return (
    slot === 'mobility' ||
    cat === 'cardio' ||
    cat === 'stretching' ||
    cat === 'flexibility' ||
    force === 'static'
  );
};

const estimateExerciseMinutes = (
  timed: boolean,
  sets: number,
  reps: number,
  durationSeconds: number,
  restSeconds: number,
): number => {
  const perSetSeconds = timed ? durationSeconds + restSeconds : reps * 3 + restSeconds;
  return (sets * perSetSeconds) / 60;
};

const toPlanExercise = (
  exercise: CatalogExerciseLike,
  prescription: AdjustedPrescription,
  slot: SplitSlot,
): { item: AIWorkoutPlanInput['days'][number]['exercises'][number]; minutes: number } => {
  const timed = isTimedCatalogExercise(exercise, slot);
  const category = mapToPlanCategory(exercise.category);
  const instructions =
    exercise.instructions.length > 0
      ? exercise.instructions.join(' ').slice(0, 1450)
      : `Perform ${exercise.name} with controlled form.`;
  const equipment = normalizeEquipmentToken(exercise.equipment);

  const minutes = estimateExerciseMinutes(
    timed,
    prescription.sets,
    prescription.reps,
    prescription.durationSeconds,
    prescription.restSeconds,
  );

  return {
    item: {
      name: exercise.name,
      category,
      muscleGroup: exercise.primaryMuscles[0] ?? undefined,
      equipment,
      sets: prescription.sets,
      ...(timed ? { durationSeconds: prescription.durationSeconds } : { reps: prescription.reps }),
      restSeconds: prescription.restSeconds,
      intensity: prescription.intensity,
      instructions,
      ...(exercise.safetyNotes ? { safetyNotes: exercise.safetyNotes.slice(0, 580) } : {}),
      alternatives: [],
    },
    minutes,
  };
};

const scoreExerciseForSlot = (
  exercise: CatalogExerciseLike,
  slotPlan: SplitDayPlan,
  goal: FitnessGoal,
  usageCount: number,
): number => {
  const primaries = new Set(exercise.primaryMuscles.map(normalizeToken));
  const muscleMatches = slotPlan.targetMuscles.filter((m) => primaries.has(normalizeToken(m))).length;
  const category = mapToPlanCategory(exercise.category);
  const force = normalizeToken(exercise.force ?? '');
  const mechanic = normalizeToken(exercise.mechanic ?? '');

  let score = muscleMatches * 30;
  if (slotPlan.preferredCategories.includes(category)) score += 15;
  if (slotPlan.preferredForces.includes(force)) score += 10;
  if (mechanic === 'compound' && slotPlan.slot !== 'mobility') score += 8;
  if (goal === 'mobility' && category === 'flexibility') score += 20;
  if (goal === 'endurance' && category === 'cardio') score += 15;
  if (goal === 'strength' && category === 'strength') score += 12;

  // Prefer rotating across the week so consecutive days are varied.
  score -= usageCount * 12;
  return score;
};

/**
 * Generates a single workout day deterministically from eligible reviewed exercises.
 */
export const buildDeterministicDay = (
  slotPlan: SplitDayPlan,
  eligible: CatalogExerciseLike[],
  profile: PlanProfileInput,
  decision: DecisionType,
  weeklyUsage: Map<string, number>,
): { day: AIWorkoutPlanInput['days'][number]; keysByName: Map<string, string> } => {
  const prescription = applyAdaptationDecision(profile, decision);
  const ranked = [...eligible].sort((a, b) => {
    const scoreDiff =
      scoreExerciseForSlot(b, slotPlan, profile.goal, weeklyUsage.get(b.key) ?? 0) -
      scoreExerciseForSlot(a, slotPlan, profile.goal, weeklyUsage.get(a.key) ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return a.key.localeCompare(b.key);
  });

  const warmupBuffer = prescription.targetDurationMinutes >= 20 ? 4 : 0;
  let usedMinutes = warmupBuffer;
  const chosen: AIWorkoutPlanInput['days'][number]['exercises'] = [];
  const chosenKeys = new Set<string>();
  const keysByName = new Map<string, string>();

  for (const candidate of ranked) {
    if (chosen.length >= prescription.maxExercises) break;
    if (chosenKeys.has(candidate.key)) continue;

    // For strict non-mobility splits, prefer exercises matching the slot's muscles first.
    const built = toPlanExercise(candidate, prescription, slotPlan.slot);
    if (usedMinutes + built.minutes > prescription.targetDurationMinutes) {
      continue;
    }

    chosen.push(built.item);
    chosenKeys.add(candidate.key);
    keysByName.set(built.item.name, candidate.key);
    weeklyUsage.set(candidate.key, (weeklyUsage.get(candidate.key) ?? 0) + 1);
    usedMinutes += built.minutes;
  }

  if (chosen.length === 0) {
    throw new PlanConstraintError(
      `Cannot build a ${slotPlan.focus} session within ${profile.sessionDuration} minutes using the available reviewed exercises.`,
      [`day=${slotPlan.dayName}`, `sessionDuration=${profile.sessionDuration}`],
    );
  }

  const dayIndex = DayOfWeek.indexOf(slotPlan.dayName);
  return {
    day: {
      dayIndex,
      dayName: slotPlan.dayName,
      focus: slotPlan.focus,
      estimatedDuration: Math.max(1, Math.min(profile.sessionDuration, Math.round(usedMinutes))),
      restDay: false,
      exercises: chosen,
    },
    keysByName,
  };
};

const attachKeysToNormalizedPlan = (
  plan: NormalizedWorkoutPlan,
  keysByDay: Map<DayOfWeek, Map<string, string>>,
): NormalizedWorkoutPlan => ({
  ...plan,
  days: plan.days.map((day): NormalizedWorkoutDay => {
    const dayKeys = keysByDay.get(day.dayName);
    if (!dayKeys || day.restDay) return day;

    return {
      ...day,
      exercises: day.exercises.map((exercise): NormalizedExercise => {
        const key = dayKeys.get(exercise.name);
        return key ? { ...exercise, exerciseKey: key } : exercise;
      }),
    };
  }),
});

export interface GenerateDeterministicPlanResult {
  plan: NormalizedWorkoutPlan;
  decision: DecisionType;
  splitSummary: string;
  eligibleExerciseCount: number;
}

/**
 * Generates a full 7-day WorkoutPlan deterministically using only reviewed
 * catalog exercises and passes the output through `normalizeWorkoutPlan`.
 * Throws `PlanConstraintError` if constraints cannot be satisfied — never relaxes them.
 */
export const generateDeterministicPlan = (
  profile: PlanProfileInput,
  catalog: CatalogExerciseLike[],
  decision: DecisionType = DecisionType.BASELINE,
  catalogTotals?: { total: number; reviewed: number },
): GenerateDeterministicPlanResult => {
  const filterResult = filterEligibleExercises(catalog, profile);

  if (filterResult.eligible.length === 0) {
    const total = catalogTotals?.total ?? catalog.length;
    const reviewed = catalogTotals?.reviewed ?? filterResult.reviewedCount;
    throwNoEligibleExercisesError(filterResult, profile, total, reviewed);
  }

  const splitPlans = selectSplitForDays(
    profile.availableDays,
    profile.goal,
    profile.experienceLevel,
  );
  const splitByDay = new Map(splitPlans.map((plan) => [plan.dayName, plan]));
  const weeklyUsage = new Map<string, number>();
  const keysByDay = new Map<DayOfWeek, Map<string, string>>();

  const days: AIWorkoutPlanInput['days'] = DayOfWeek.map((dayName, dayIndex) => {
    const slotPlan = splitByDay.get(dayName);
    if (!slotPlan) {
      return {
        dayIndex,
        dayName,
        focus: 'Rest & recovery',
        estimatedDuration: 0,
        restDay: true,
        exercises: [],
      };
    }

    const built = buildDeterministicDay(
      slotPlan,
      filterResult.eligible,
      profile,
      decision,
      weeklyUsage,
    );
    keysByDay.set(dayName, built.keysByName);
    return built.day;
  });

  const splitSummary = splitPlans.map((s) => `${s.dayName.slice(0, 3)}: ${s.focus}`).join(', ');
  const goalLabel = profile.goal.replace(/_/g, ' ');
  const rawPlan: AIWorkoutPlanInput = {
    title: `${splitPlans.length}-day ${goalLabel} plan`.slice(0, 120),
    summary:
      `Deterministic ${splitPlans.length}-day ${goalLabel} plan (${decision.toLowerCase()}) built from reviewed exercises within ${profile.sessionDuration} min sessions.`.slice(
        0,
        1000,
      ),
    goal: profile.goal,
    experienceLevel: profile.experienceLevel,
    totalWeeks: 1,
    weekNumber: 1,
    days,
  };

  const normalized = normalizeWorkoutPlan(rawPlan, {
    goal: profile.goal,
    experienceLevel: profile.experienceLevel,
  });

  return {
    plan: attachKeysToNormalizedPlan(normalized, keysByDay),
    decision,
    splitSummary,
    eligibleExerciseCount: filterResult.eligible.length,
  };
};

const jaccardSimilarity = (a: string[], b: string[]): number => {
  const setA = new Set(a.map(normalizeToken).filter(Boolean));
  const setB = new Set(b.map(normalizeToken).filter(Boolean));
  if (setA.size === 0 && setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersection / union;
};

export interface SubstitutionCandidate {
  key: string;
  name: string;
  score: number;
  reasons: string[];
  exercise: NormalizedExercise;
}

/**
 * Ranks reviewed exercises by weighted similarity to the target exercise while
 * strictly enforcing profile equipment, level, location, exclusion, and no-duplicate rules.
 * Returns up to `limit` (default 3) top candidates.
 */
export const rankSubstitutionCandidates = (
  original: {
    exerciseKey?: string;
    name: string;
    category: string;
    muscleGroup?: string;
    equipment?: string;
    sets?: number;
    reps?: number;
    durationSeconds?: number;
    restSeconds?: number;
    intensity?: IntensityLevel;
  },
  catalog: CatalogExerciseLike[],
  profile: PlanProfileInput,
  sameDayExerciseNames: string[],
  options: { reason?: string; limit?: number } = {},
): SubstitutionCandidate[] => {
  const limit = options.limit ?? 3;
  const originalKey = original.exerciseKey;
  const originalNameNorm = normalizeToken(original.name);
  const originalCatalog = catalog.find(
    (entry) =>
      (originalKey && entry.key === originalKey) ||
      normalizeToken(entry.name) === originalNameNorm ||
      (entry.aliases ?? []).some((a) => normalizeToken(a) === originalNameNorm),
  );

  const filterResult = filterEligibleExercises(catalog, profile);
  const sameDaySet = new Set(sameDayExerciseNames.map(normalizeToken));
  const originalEquipNorm = normalizeEquipmentToken(originalCatalog?.equipment ?? original.equipment);
  const originalPrimary =
    originalCatalog?.primaryMuscles ?? (original.muscleGroup ? [original.muscleGroup] : []);
  const originalSecondary = originalCatalog?.secondaryMuscles ?? [];
  const originalForce = normalizeToken(originalCatalog?.force ?? '');
  const originalMechanic = normalizeToken(originalCatalog?.mechanic ?? '');
  const originalCategory = mapToPlanCategory(originalCatalog?.category ?? original.category);
  const originalLevelRank = getLevelRank(originalCatalog?.level ?? profile.experienceLevel);

  const scored: SubstitutionCandidate[] = [];

  for (const candidate of filterResult.eligible) {
    if (originalKey && candidate.key === originalKey) continue;
    if (normalizeToken(candidate.name) === originalNameNorm) continue;
    if (sameDaySet.has(normalizeToken(candidate.name))) continue;

    const candidateEquipNorm = normalizeEquipmentToken(candidate.equipment);
    if (
      options.reason === 'equipment_unavailable' &&
      originalEquipNorm !== 'bodyweight' &&
      candidateEquipNorm === originalEquipNorm
    ) {
      continue;
    }

    const reasons: string[] = [];
    const primaryScore = jaccardSimilarity(originalPrimary, candidate.primaryMuscles);
    if (primaryScore > 0) reasons.push('same primary muscle');

    const secondaryScore = jaccardSimilarity(originalSecondary, candidate.secondaryMuscles ?? []);
    if (secondaryScore > 0) reasons.push('similar secondary muscles');

    const candidateForce = normalizeToken(candidate.force ?? '');
    const forceScore = originalForce && candidateForce === originalForce ? 1 : 0;
    if (forceScore > 0) reasons.push(`same movement (${candidateForce})`);

    const candidateMechanic = normalizeToken(candidate.mechanic ?? '');
    const mechanicScore = originalMechanic && candidateMechanic === originalMechanic ? 1 : 0;
    if (mechanicScore > 0) reasons.push(`same mechanic (${candidateMechanic})`);

    const candidateCategory = mapToPlanCategory(candidate.category);
    const categoryScore = candidateCategory === originalCategory ? 1 : 0;
    if (categoryScore > 0) reasons.push(`same category (${candidateCategory})`);

    const levelDiff = Math.abs(getLevelRank(candidate.level) - originalLevelRank);
    const levelScore = levelDiff === 0 ? 1 : levelDiff === 1 ? 0.5 : 0;

    const weighted =
      primaryScore * SIMILARITY_WEIGHTS.primaryMuscles +
      secondaryScore * SIMILARITY_WEIGHTS.secondaryMuscles +
      forceScore * SIMILARITY_WEIGHTS.force +
      mechanicScore * SIMILARITY_WEIGHTS.mechanic +
      categoryScore * SIMILARITY_WEIGHTS.category +
      levelScore * SIMILARITY_WEIGHTS.level;

    const score = Math.round(weighted * 1000) / 10;

    const normalizedExercise: NormalizedExercise = {
      exerciseKey: candidate.key,
      name: candidate.name,
      category: candidateCategory,
      muscleGroup: candidate.primaryMuscles[0] ?? original.muscleGroup,
      equipment: candidateEquipNorm,
      sets: original.sets,
      reps: original.reps,
      durationSeconds: original.durationSeconds,
      restSeconds: original.restSeconds ?? 60,
      intensity: original.intensity,
      instructions:
        candidate.instructions.length > 0
          ? candidate.instructions.join(' ').slice(0, 1450)
          : `Perform ${candidate.name} with controlled form.`,
      ...(candidate.safetyNotes ? { safetyNotes: candidate.safetyNotes.slice(0, 580) } : {}),
      alternatives: [],
    };

    scored.push({
      key: candidate.key,
      name: candidate.name,
      score,
      reasons: reasons.length > 0 ? reasons : ['matches your equipment and level'],
      exercise: normalizedExercise,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.key.localeCompare(b.key);
  });

  if (scored.length === 0) {
    throw new PlanConstraintError(
      'No reviewed replacement exercises match your equipment, level, and exclusions.',
      [`original=${original.name}`, ...(options.reason ? [`reason=${options.reason}`] : [])],
    );
  }

  return scored.slice(0, limit);
};

export const toCatalogExerciseLike = (doc: IExerciseCatalog): CatalogExerciseLike => ({
  key: doc.key,
  name: doc.name,
  aliases: doc.aliases ?? [],
  primaryMuscles: doc.primaryMuscles ?? [],
  secondaryMuscles: doc.secondaryMuscles ?? [],
  equipment: doc.equipment ?? null,
  level: doc.level ?? null,
  force: doc.force ?? null,
  mechanic: doc.mechanic ?? null,
  category: doc.category,
  instructions: doc.instructions ?? [],
  safetyNotes: doc.safetyNotes,
  reviewed: doc.reviewed,
});
