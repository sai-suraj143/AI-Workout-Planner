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
  dumbbell: 'Dumbbells',
  dumbbells: 'Dumbbells',
  bands: 'Resistance bands',
  band: 'Resistance bands',
  'resistance bands': 'Resistance bands',
  'pull-up bar': 'Pull-up bar',
  'pull up bar': 'Pull-up bar',
  pull_up_bar: 'Pull-up bar',
  bench: 'Bench',
  barbell: 'Barbell',
  machine: 'Machines',
  machines: 'Machines',
  other: 'Other',
};

export interface EquipmentMappingResult {
  equipment: string | null;
  unmappedRaw?: string;
}

/**
 * Maps a `yuhonas/free-exercise-db` equipment value to the onboarding equipment
 * vocabulary. Unmapped values are preserved verbatim and flagged so callers can
 * report them without guessing.
 */
export const mapEquipmentToOnboarding = (raw: unknown): EquipmentMappingResult => {
  if (raw === null || raw === undefined) {
    return { equipment: 'No equipment' };
  }

  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { equipment: 'No equipment' };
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
): { doc: TransformedExerciseMetadata; unmappedEquipment?: string } | null => {
  if (!entry || typeof entry !== 'object') return null;

  const key = toNullableString(entry.id);
  const name = toNullableString(entry.name);
  if (!key || !name) return null;

  const { equipment, unmappedRaw } = mapEquipmentToOnboarding(entry.equipment);

  // `entry.images` is intentionally omitted: text metadata only.
  return {
    doc: {
      key,
      name,
      primaryMuscles: toStringArray(entry.primaryMuscles),
      secondaryMuscles: toStringArray(entry.secondaryMuscles),
      equipment,
      level: toNullableString(entry.level),
      force: toNullableString(entry.force),
      mechanic: toNullableString(entry.mechanic),
      category: toNullableString(entry.category) ?? 'strength',
      instructions: toStringArray(entry.instructions),
    },
    ...(unmappedRaw ? { unmappedEquipment: unmappedRaw } : {}),
  };
};

export interface ImportExercisesResult {
  totalInput: number;
  imported: number;
  upserted: number;
  modified: number;
  matched: number;
  skipped: number;
  unmappedEquipment: Array<{ name: string; count: number }>;
}

/**
 * Repeatable (idempotent) bulk upsert of `yuhonas/free-exercise-db` text metadata.
 * Preserves existing `reviewed`, `aliases`, and `safetyNotes` on subsequent runs.
 */
export const importFreeExerciseDbEntries = async (
  entries: FreeExerciseDbEntry[],
): Promise<ImportExercisesResult> => {
  const unmappedCounts = new Map<string, number>();
  const ops: Parameters<typeof Exercise.bulkWrite>[0] = [];
  let skipped = 0;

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

    const { key, ...metadata } = transformed.doc;
    ops.push({
      updateOne: {
        filter: { key },
        update: {
          $set: metadata,
          $setOnInsert: {
            key,
            aliases: [],
            reviewed: false,
          },
        },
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
    unmappedEquipment,
  };
};
