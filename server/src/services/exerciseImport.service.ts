import { Exercise } from '../models/Exercise';

export interface FreeExerciseDbEntry {
  id?: unknown;
  name?: unknown;
  force?: unknown;
  level?: unknown;
  mechanic?: unknown;
  equipment?: unknown;
  primaryMuscles?: unknown;
  secondaryMuscles?: unknown;
  instructions?: unknown;
  category?: unknown;
  images?: unknown; // Explicitly ignored — text metadata only
}

export const ONBOARDING_EQUIPMENT_VALUES = [
  'No equipment',
  'Dumbbells',
  'Resistance bands',
  'Pull-up bar',
  'Bench',
  'Barbell',
  'Machines',
  'Other',
] as const;

export type OnboardingEquipment = (typeof ONBOARDING_EQUIPMENT_VALUES)[number];

const EQUIPMENT_MAP: Record<string, OnboardingEquipment> = {
  'body only': 'No equipment',
  none: 'No equipment',
  'no equipment': 'No equipment',
  bodyweight: 'No equipment',
  dumbbell: 'Dumbbells',
  dumbbells: 'Dumbbells',
  bands: 'Resistance bands',
  band: 'Resistance bands',
  'resistance band': 'Resistance bands',
  'resistance bands': 'Resistance bands',
  resistance_bands: 'Resistance bands',
  'pull-up bar': 'Pull-up bar',
  'pull up bar': 'Pull-up bar',
  pull_up_bar: 'Pull-up bar',
  bench: 'Bench',
  barbell: 'Barbell',
  machine: 'Machines',
  machines: 'Machines',
  other: 'Other',
};

/**
 * Verified overrides for `yuhonas/free-exercise-db` entries tagged `"body only"`
 * whose actual instructions require external equipment.
 */
export const EQUIPMENT_KEY_OVERRIDES: Record<string, OnboardingEquipment> = {
  // Pull-up / hanging bar required
  'Chin-Up': 'Pull-up bar',
  Gorilla_Chin_Crunch: 'Pull-up bar',
  Hanging_Leg_Raise: 'Pull-up bar',
  Hanging_Pike: 'Pull-up bar',
  Pullups: 'Pull-up bar',
  'Scapular_Pull-Up': 'Pull-up bar',
  'V-Bar_Pullup': 'Pull-up bar',
  'Wide-Grip_Rear_Pull-Up': 'Pull-up bar',
  Wind_Sprints: 'Pull-up bar',

  // Bench (or decline bench / box / elevated platform) required
  Bench_Dips: 'Bench',
  Bench_Jump: 'Bench',
  Decline_Crunch: 'Bench',
  Decline_Oblique_Crunch: 'Bench',
  'Decline_Push-Up': 'Bench',
  Decline_Reverse_Crunch: 'Bench',
  'Flat_Bench_Leg_Pull-In': 'Bench',
  Flat_Bench_Lying_Leg_Raise: 'Bench',
  Hyperextensions_With_No_Hyperextension_Bench: 'Bench',
  'Incline_Push-Up': 'Bench',
  'Incline_Push-Up_Close-Grip': 'Bench',
  'Incline_Push-Up_Medium': 'Bench',
  'Incline_Push-Up_Reverse_Grip': 'Bench',
  'Incline_Push-Up_Wide': 'Bench',
  'Push-Ups_With_Feet_Elevated': 'Bench',
  'Seated_Flat_Bench_Leg_Pull-In': 'Bench',
  Seated_Leg_Tucks: 'Bench',
  'Step-up_with_Knee_Raise': 'Bench',

  // Dumbbells required
  'Close-Grip_Push-Up_off_of_a_Dumbbell': 'Dumbbells',

  // Machine / rack / towel required
  Natural_Glute_Ham_Raise: 'Machines',
  Body_Tricep_Press: 'Other',
  Standing_Towel_Triceps_Extension: 'Other',
};

export const LEVEL_MAP: Record<string, string> = {
  beginner: 'beginner',
  intermediate: 'intermediate',
  advanced: 'advanced',
  expert: 'expert',
};

export interface EquipmentMappingResult {
  equipment: string | null;
  unmappedRaw?: string;
  overrideApplied?: boolean;
}

/**
 * Maps a `yuhonas/free-exercise-db` equipment value to the onboarding equipment
 * vocabulary, applying verified key-level overrides for mistagged `"body only"`
 * exercises. Unmapped values are preserved verbatim and flagged.
 */
export const mapEquipmentToOnboarding = (
  raw: unknown,
  exerciseKey?: string,
): EquipmentMappingResult => {
  if (exerciseKey && exerciseKey in EQUIPMENT_KEY_OVERRIDES) {
    return { equipment: EQUIPMENT_KEY_OVERRIDES[exerciseKey], overrideApplied: true };
  }

  // Unmapped or missing equipment must NEVER be treated as bodyweight.
  if (raw === null || raw === undefined) {
    return { equipment: null, unmappedRaw: '(empty)' };
  }

  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { equipment: null, unmappedRaw: '(empty)' };
  }

  const mapped = EQUIPMENT_MAP[trimmed.toLowerCase()];
  if (mapped) {
    return { equipment: mapped };
  }

  return { equipment: trimmed, unmappedRaw: trimmed };
};

const toStringArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
};

const toNullableString = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const normalizeLevel = (value: unknown): string | null => {
  const raw = toNullableString(value);
  if (!raw) return null;
  return LEVEL_MAP[raw.toLowerCase()] ?? raw.toLowerCase();
};

export interface TransformedExerciseMetadata {
  key: string;
  name: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  equipment: string | null;
  level: string | null;
  force: string | null;
  mechanic: string | null;
  category: string;
  instructions: string[];
}

export const transformFreeExerciseDbEntry = (
  entry: FreeExerciseDbEntry,
): {
  doc: TransformedExerciseMetadata;
  unmappedEquipment?: string;
  equipmentOverrideApplied?: boolean;
} | null => {
  if (!entry || typeof entry !== 'object') return null;

  const key = toNullableString(entry.id);
  const name = toNullableString(entry.name);
  if (!key || !name) return null;

  const { equipment, unmappedRaw, overrideApplied } = mapEquipmentToOnboarding(
    entry.equipment,
    key,
  );

  // `entry.images` is intentionally omitted: text metadata only.
  return {
    doc: {
      key,
      name,
      primaryMuscles: toStringArray(entry.primaryMuscles),
      secondaryMuscles: toStringArray(entry.secondaryMuscles),
      equipment,
      level: normalizeLevel(entry.level),
      force: toNullableString(entry.force)?.toLowerCase() ?? null,
      mechanic: toNullableString(entry.mechanic)?.toLowerCase() ?? null,
      category: toNullableString(entry.category)?.toLowerCase() ?? 'strength',
      instructions: toStringArray(entry.instructions),
    },
    ...(unmappedRaw ? { unmappedEquipment: unmappedRaw } : {}),
    ...(overrideApplied ? { equipmentOverrideApplied: true } : {}),
  };
};

export interface ImportExercisesResult {
  totalInput: number;
  imported: number;
  upserted: number;
  modified: number;
  matched: number;
  skipped: number;
  equipmentOverridesApplied: number;
  preservedManualDocs: number;
  unmappedEquipment: Array<{ name: string; count: number }>;
}

const PROTECTED_FIELDS = new Set(['key', 'aliases', 'reviewed', 'safetyNotes', 'manualOverrides']);

/**
 * Repeatable (idempotent) bulk upsert of `yuhonas/free-exercise-db` text metadata.
 * Preserves existing `reviewed`, `aliases`, `safetyNotes`, and any field listed
 * in `manualOverrides` on subsequent runs so manual corrections are never reset.
 */
export const importFreeExerciseDbEntries = async (
  entries: FreeExerciseDbEntry[],
): Promise<ImportExercisesResult> => {
  const unmappedCounts = new Map<string, number>();
  const transformedItems: TransformedExerciseMetadata[] = [];
  let skipped = 0;
  let equipmentOverridesApplied = 0;

  for (const entry of entries) {
    const transformed = transformFreeExerciseDbEntry(entry);
    if (!transformed) {
      skipped += 1;
      continue;
    }

    if (transformed.unmappedEquipment) {
      unmappedCounts.set(
        transformed.unmappedEquipment,
        (unmappedCounts.get(transformed.unmappedEquipment) ?? 0) + 1,
      );
    }
    if (transformed.equipmentOverrideApplied) {
      equipmentOverridesApplied += 1;
    }

    transformedItems.push(transformed.doc);
  }

  const keys = transformedItems.map((item) => item.key);
  const existingDocs =
    keys.length > 0
      ? await Exercise.find(
          { key: { $in: keys } },
          { key: 1, manualOverrides: 1 },
        )
          .lean<Array<{ key: string; manualOverrides?: string[] }>>()
          .exec()
      : [];

  const overridesByKey = new Map<string, Set<string>>();
  for (const doc of existingDocs) {
    if (Array.isArray(doc.manualOverrides) && doc.manualOverrides.length > 0) {
      overridesByKey.set(doc.key, new Set(doc.manualOverrides));
    }
  }

  const ops: Parameters<typeof Exercise.bulkWrite>[0] = [];
  let preservedManualDocs = 0;

  for (const doc of transformedItems) {
    const { key, ...metadata } = doc;
    const locked = overridesByKey.get(key);

    if (locked && locked.size > 0) {
      preservedManualDocs += 1;
    }

    const fieldsToUpdate: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(metadata)) {
      if (PROTECTED_FIELDS.has(field)) continue;
      if (locked?.has(field)) continue;
      fieldsToUpdate[field] = value;
    }

    const update: Record<string, unknown> = {
      $setOnInsert: {
        key,
        aliases: [],
        reviewed: false,
        manualOverrides: [],
      },
    };

    if (Object.keys(fieldsToUpdate).length > 0) {
      update.$set = fieldsToUpdate;
    }

    ops.push({
      updateOne: {
        filter: { key },
        update,
        upsert: true,
      },
    });
  }

  let upserted = 0;
  let modified = 0;
  let matched = 0;

  if (ops.length > 0) {
    const bulkResult = await Exercise.bulkWrite(ops, { ordered: false });
    upserted = bulkResult.upsertedCount ?? 0;
    modified = bulkResult.modifiedCount ?? 0;
    matched = bulkResult.matchedCount ?? 0;
  }

  const unmappedEquipment = Array.from(unmappedCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    totalInput: entries.length,
    imported: ops.length,
    upserted,
    modified,
    matched,
    skipped,
    equipmentOverridesApplied,
    preservedManualDocs,
    unmappedEquipment,
  };
};
