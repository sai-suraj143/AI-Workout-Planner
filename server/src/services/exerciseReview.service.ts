import { z } from 'zod';
import { Exercise } from '../models/Exercise';
import {
  EQUIPMENT_KEY_OVERRIDES,
  ONBOARDING_EQUIPMENT_VALUES,
} from './exerciseImport.service';
import {
  filterEligibleExercises,
  type CatalogExerciseLike,
  type PlanProfileInput,
} from './planGenerator';

export const EXCLUDED_SHORTLIST_CATEGORIES = new Set([
  'plyometrics',
  'olympic weightlifting',
  'strongman',
]);

const ONBOARDING_EQUIPMENT_SET = new Set<string>(ONBOARDING_EQUIPMENT_VALUES);

const PARTNER_REGEX = /\b(partner|spotter)\b/i;

export interface ReviewShortlistItem {
  key: string;
  approved: false;
  name: string;
  equipment: string | null;
  level: string | null;
  force: string | null;
  mechanic: string | null;
  category: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  safetyNotes: string | null;
  aliases: string[];
  flags: string[];
}

export interface ProfileCoverageReport {
  profileId: string;
  label: string;
  eligibleTotal: number;
  byForce: Record<string, number>;
  byPrimaryMuscle: Record<string, number>;
  gaps: string[];
}

export interface CoverageReport {
  totalExercises: number;
  reviewedExercises: number;
  profiles: ProfileCoverageReport[];
}

export const STANDARD_COVERAGE_PROFILES: Array<{
  profileId: string;
  label: string;
  profile: PlanProfileInput;
}> = [
  {
    profileId: 'beginner_home_bodyweight',
    label: 'Beginner home (No equipment)',
    profile: {
      goal: 'general_fitness',
      experienceLevel: 'beginner',
      trainingLocation: 'home',
      equipment: ['No equipment'],
      availableDays: ['monday', 'wednesday', 'friday'],
      sessionDuration: 30,
      excludedExercises: [],
    },
  },
  {
    profileId: 'beginner_home_dumbbells',
    label: 'Beginner home (Dumbbells)',
    profile: {
      goal: 'general_fitness',
      experienceLevel: 'beginner',
      trainingLocation: 'home',
      equipment: ['No equipment', 'Dumbbells'],
      availableDays: ['monday', 'wednesday', 'friday'],
      sessionDuration: 30,
      excludedExercises: [],
    },
  },
  {
    profileId: 'intermediate_home_dumbbells_bar_bench',
    label: 'Intermediate home (Dumbbells + Pull-up bar + Bench)',
    profile: {
      goal: 'strength',
      experienceLevel: 'intermediate',
      trainingLocation: 'home',
      equipment: ['No equipment', 'Dumbbells', 'Pull-up bar', 'Bench'],
      availableDays: ['monday', 'tuesday', 'thursday', 'friday'],
      sessionDuration: 45,
      excludedExercises: [],
    },
  },
  {
    profileId: 'intermediate_gym_full',
    label: 'Intermediate gym (all onboarding equipment)',
    profile: {
      goal: 'strength',
      experienceLevel: 'intermediate',
      trainingLocation: 'gym',
      equipment: [...ONBOARDING_EQUIPMENT_VALUES],
      availableDays: ['monday', 'tuesday', 'thursday', 'friday'],
      sessionDuration: 45,
      excludedExercises: [],
    },
  },
  {
    profileId: 'advanced_gym_full',
    label: 'Advanced gym (all onboarding equipment)',
    profile: {
      goal: 'strength',
      experienceLevel: 'advanced',
      trainingLocation: 'gym',
      equipment: [...ONBOARDING_EQUIPMENT_VALUES],
      availableDays: ['monday', 'tuesday', 'thursday', 'friday'],
      sessionDuration: 60,
      excludedExercises: [],
    },
  },
];

const CORE_MUSCLES = [
  'chest',
  'lats',
  'middle back',
  'shoulders',
  'quadriceps',
  'hamstrings',
  'glutes',
  'abdominals',
  'biceps',
  'triceps',
  'calves',
  'lower back',
] as const;

const computeFlags = (item: CatalogExerciseLike): string[] => {
  const flags: string[] = [];

  if (!item.safetyNotes || item.safetyNotes.trim() === '') {
    flags.push('missing_safety_notes');
  }
  if (item.key in EQUIPMENT_KEY_OVERRIDES) {
    flags.push('equipment_override_applied');
  }
  if (!item.equipment || !ONBOARDING_EQUIPMENT_SET.has(item.equipment)) {
    flags.push('unmapped_equipment');
  }
  const text = `${item.name} ${item.instructions.join(' ')}`;
  if (PARTNER_REGEX.test(text)) {
    flags.push('mentions_partner');
  }

  return flags;
};

/**
 * Computes a strict coverage report for standard profiles across primary muscles
 * and movement forces without relaxing any filter.
 */
export const buildCoverageReport = (
  catalog: CatalogExerciseLike[],
  options: { treatAllAsReviewed?: boolean } = {},
): CoverageReport => {
  const workingCatalog = options.treatAllAsReviewed
    ? catalog.map((e) => ({ ...e, reviewed: true }))
    : catalog;
  const reviewedExercises = catalog.filter((e) => e.reviewed === true).length;

  const profiles: ProfileCoverageReport[] = STANDARD_COVERAGE_PROFILES.map(
    ({ profileId, label, profile }) => {
      const { eligible } = filterEligibleExercises(workingCatalog, profile);
      const byForce: Record<string, number> = { push: 0, pull: 0, static: 0, other: 0 };
      const byPrimaryMuscle: Record<string, number> = {};
      for (const muscle of CORE_MUSCLES) {
        byPrimaryMuscle[muscle] = 0;
      }

      for (const exercise of eligible) {
        const force = (exercise.force ?? '').toLowerCase().trim();
        if (force === 'push' || force === 'pull' || force === 'static') {
          byForce[force] += 1;
        } else {
          byForce.other += 1;
        }

        for (const m of exercise.primaryMuscles) {
          const key = m.toLowerCase().trim();
          byPrimaryMuscle[key] = (byPrimaryMuscle[key] ?? 0) + 1;
        }
      }

      const gaps: string[] = [];
      if (byForce.pull < 2) {
        gaps.push(`Low pulling coverage: ${byForce.pull} pull exercise(s)`);
      }
      if (byForce.push < 2) {
        gaps.push(`Low pushing coverage: ${byForce.push} push exercise(s)`);
      }
      for (const muscle of CORE_MUSCLES) {
        if ((byPrimaryMuscle[muscle] ?? 0) === 0) {
          gaps.push(`No exercises for primary muscle: ${muscle}`);
        }
      }

      return {
        profileId,
        label,
        eligibleTotal: eligible.length,
        byForce,
        byPrimaryMuscle,
        gaps,
      };
    },
  );

  return {
    totalExercises: catalog.length,
    reviewedExercises,
    profiles,
  };
};

/**
 * Exports a balanced starter shortlist (~100 exercises) across onboarding
 * equipment, primary muscles, levels, and movement patterns. Every entry is
 * exported with `approved: false` and `safetyNotes: null` (never generated).
 * Excludes plyometrics, olympic weightlifting, and strongman.
 */
export const buildStarterShortlist = (
  catalog: CatalogExerciseLike[],
  targetSize = 100,
): { items: ReviewShortlistItem[]; coverage: CoverageReport } => {
  const candidates = catalog
    .filter((item) => {
      if (item.reviewed === true) return false;
      const category = item.category.trim().toLowerCase();
      if (EXCLUDED_SHORTLIST_CATEGORIES.has(category)) return false;
      if (!item.equipment || !ONBOARDING_EQUIPMENT_SET.has(item.equipment)) return false;
      if (item.equipment === 'Other') return false;
      return true;
    })
    .sort((a, b) => a.key.localeCompare(b.key));

  // Prefer solo exercises over partner-requiring entries when filling buckets.
  const rankedCandidates = [...candidates].sort((a, b) => {
    const aPartner = PARTNER_REGEX.test(`${a.name} ${a.instructions.join(' ')}`) ? 1 : 0;
    const bPartner = PARTNER_REGEX.test(`${b.name} ${b.instructions.join(' ')}`) ? 1 : 0;
    if (aPartner !== bPartner) return aPartner - bPartner;
    const aCompound = (a.mechanic ?? '').toLowerCase() === 'compound' ? 0 : 1;
    const bCompound = (b.mechanic ?? '').toLowerCase() === 'compound' ? 0 : 1;
    if (aCompound !== bCompound) return aCompound - bCompound;
    return a.key.localeCompare(b.key);
  });

  const targetEquipmentOrder = [
    'No equipment',
    'Dumbbells',
    'Resistance bands',
    'Pull-up bar',
    'Bench',
    'Barbell',
    'Machines',
  ];

  // Track counts to keep the shortlist balanced across equipment, muscle, force, and level.
  const selected: CatalogExerciseLike[] = [];
  const selectedKeys = new Set<string>();
  const muscleCounts = new Map<string, number>();
  const forceCounts = new Map<string, number>();
  const levelCounts = new Map<string, number>();
  const equipCounts = new Map<string, number>();

  const equipmentQuotas: Record<string, number> = {
    'No equipment': 22,
    Dumbbells: 20,
    Barbell: 16,
    Machines: 12,
    'Resistance bands': 10,
    'Pull-up bar': 10,
    Bench: 10,
  };

  const scoreCandidate = (item: CatalogExerciseLike): number => {
    const primary = (item.primaryMuscles[0] ?? 'other').toLowerCase().trim();
    const force = (item.force ?? 'other').toLowerCase().trim();
    const level = (item.level ?? 'beginner').toLowerCase().trim();
    const equip = item.equipment ?? 'other';

    let score = 0;
    score += 10 - Math.min(10, muscleCounts.get(primary) ?? 0) * 2;
    score += 6 - Math.min(6, forceCounts.get(force) ?? 0) * 0.5;
    score += 4 - Math.min(4, levelCounts.get(level) ?? 0) * 0.1;
    score += (equipmentQuotas[equip] ?? 10) > (equipCounts.get(equip) ?? 0) ? 5 : -10;
    if (PARTNER_REGEX.test(`${item.name} ${item.instructions.join(' ')}`)) score -= 12;
    if ((item.mechanic ?? '').toLowerCase() === 'compound') score += 3;
    return score;
  };

  const addItem = (item: CatalogExerciseLike) => {
    selected.push(item);
    selectedKeys.add(item.key);
    const primary = (item.primaryMuscles[0] ?? 'other').toLowerCase().trim();
    const force = (item.force ?? 'other').toLowerCase().trim();
    const level = (item.level ?? 'beginner').toLowerCase().trim();
    const equip = item.equipment ?? 'other';
    muscleCounts.set(primary, (muscleCounts.get(primary) ?? 0) + 1);
    forceCounts.set(force, (forceCounts.get(force) ?? 0) + 1);
    levelCounts.set(level, (levelCounts.get(level) ?? 0) + 1);
    equipCounts.set(equip, (equipCounts.get(equip) ?? 0) + 1);
  };

  // Pass 1: Round-robin across equipment types honoring quotas.
  let progress = true;
  while (selected.length < targetSize && progress) {
    progress = false;
    for (const eq of targetEquipmentOrder) {
      if (selected.length >= targetSize) break;
      if ((equipCounts.get(eq) ?? 0) >= (equipmentQuotas[eq] ?? 10)) continue;

      const pool = rankedCandidates.filter(
        (c) => c.equipment === eq && !selectedKeys.has(c.key),
      );
      if (pool.length === 0) continue;

      pool.sort((a, b) => scoreCandidate(b) - scoreCandidate(a) || a.key.localeCompare(b.key));
      addItem(pool[0]);
      progress = true;
    }
  }

  // Pass 2: Fill any remaining slots (if an equipment bucket had fewer entries than quota).
  while (selected.length < targetSize) {
    const pool = rankedCandidates.filter((c) => !selectedKeys.has(c.key));
    if (pool.length === 0) break;
    pool.sort((a, b) => scoreCandidate(b) - scoreCandidate(a) || a.key.localeCompare(b.key));
    addItem(pool[0]);
  }

  const items: ReviewShortlistItem[] = selected.map((item) => ({
    key: item.key,
    approved: false,
    name: item.name,
    equipment: item.equipment,
    level: item.level,
    force: item.force,
    mechanic: item.mechanic,
    category: item.category,
    primaryMuscles: [...item.primaryMuscles],
    secondaryMuscles: [...(item.secondaryMuscles ?? [])],
    instructions: [...item.instructions],
    // Dataset has no safety notes; leave empty and flag instead of generating them.
    safetyNotes: item.safetyNotes?.trim() ? item.safetyNotes.trim() : null,
    aliases: [...(item.aliases ?? [])],
    flags: computeFlags(item),
  }));

  const coverage = buildCoverageReport(selected, { treatAllAsReviewed: true });
  return { items, coverage };
};

export const reviewApprovalEntrySchema = z.object({
  key: z.string().trim().min(1),
  approved: z.boolean(),
  name: z.string().trim().min(1).optional(),
  equipment: z.string().trim().min(1).nullable().optional(),
  level: z.string().trim().min(1).nullable().optional(),
  force: z.string().trim().min(1).nullable().optional(),
  mechanic: z.string().trim().min(1).nullable().optional(),
  category: z.string().trim().min(1).optional(),
  primaryMuscles: z.array(z.string().trim().min(1)).optional(),
  secondaryMuscles: z.array(z.string().trim().min(1)).optional(),
  instructions: z.array(z.string().trim().min(1)).optional(),
  safetyNotes: z.string().trim().nullable().optional(),
  aliases: z.array(z.string().trim().min(1)).optional(),
});

export type ReviewApprovalEntry = z.infer<typeof reviewApprovalEntrySchema>;

export interface ApplyApprovalsResult {
  totalEntries: number;
  approved: number;
  skippedNotApproved: number;
  notFound: string[];
  updatedKeys: string[];
}

const EDITABLE_METADATA_FIELDS = [
  'name',
  'equipment',
  'level',
  'force',
  'mechanic',
  'category',
  'primaryMuscles',
  'secondaryMuscles',
  'instructions',
] as const;

/**
 * Applies only entries with `approved === true` by `key`.
 * Records any manually changed metadata fields in `manualOverrides` so future
 * imports never reset `reviewed` or manual corrections.
 */
export const applyReviewApprovals = async (
  rawEntries: unknown[],
): Promise<ApplyApprovalsResult> => {
  let approved = 0;
  let skippedNotApproved = 0;
  const notFound: string[] = [];
  const updatedKeys: string[] = [];

  for (const raw of rawEntries) {
    const entry = reviewApprovalEntrySchema.parse(raw);
    if (entry.approved !== true) {
      skippedNotApproved += 1;
      continue;
    }

    const existing = await Exercise.findOne({ key: entry.key }).exec();
    if (!existing) {
      notFound.push(entry.key);
      continue;
    }

    const manualOverrides = new Set<string>(existing.manualOverrides ?? []);
    const setFields: Record<string, unknown> = { reviewed: true };

    for (const field of EDITABLE_METADATA_FIELDS) {
      if (entry[field] === undefined) continue;
      const incoming = entry[field];
      const current = (existing as unknown as Record<string, unknown>)[field];
      if (JSON.stringify(incoming) !== JSON.stringify(current)) {
        setFields[field] = incoming;
        manualOverrides.add(field);
      }
    }

    if (entry.aliases !== undefined) {
      setFields.aliases = entry.aliases;
    }
    if (entry.safetyNotes !== undefined) {
      if (entry.safetyNotes === null || entry.safetyNotes.trim() === '') {
        setFields.safetyNotes = undefined;
      } else {
        setFields.safetyNotes = entry.safetyNotes;
      }
    }

    setFields.manualOverrides = Array.from(manualOverrides);

    await Exercise.updateOne({ key: entry.key }, { $set: setFields }).exec();
    approved += 1;
    updatedKeys.push(entry.key);
  }

  return {
    totalEntries: rawEntries.length,
    approved,
    skippedNotApproved,
    notFound,
    updatedKeys,
  };
};
