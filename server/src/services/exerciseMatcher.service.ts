import mongoose from 'mongoose';
import { Exercise } from '../models/Exercise';

export interface ExerciseCatalogEntryLike {
  key: string;
  name: string;
  aliases?: string[];
}

export type ExerciseLookupMap = Map<string, string | null>;

/**
 * Normalises an exercise name or alias for exact dictionary lookup
 * (case-insensitive, trimmed, hyphens/underscores/whitespace collapsed).
 */
export const normalizeExerciseCatalogName = (value: string): string =>
  value
    .toLowerCase()
    .trim()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ');

/**
 * Builds an exact lookup map from normalised names and aliases to `Exercise.key`.
 * Any normalised label shared by two or more distinct exercise keys is marked
 * `null` (ambiguous) so callers never guess.
 */
export const buildExerciseLookup = (entries: ExerciseCatalogEntryLike[]): ExerciseLookupMap => {
  const candidates = new Map<string, Set<string>>();

  for (const entry of entries) {
    if (!entry.key) continue;
    const labels = [entry.name, ...(entry.aliases ?? [])];
    for (const label of labels) {
      const normalized = normalizeExerciseCatalogName(label);
      if (!normalized) continue;
      let keys = candidates.get(normalized);
      if (!keys) {
        keys = new Set<string>();
        candidates.set(normalized, keys);
      }
      keys.add(entry.key);
    }
  }

  const lookup: ExerciseLookupMap = new Map();
  for (const [normalized, keys] of candidates.entries()) {
    lookup.set(normalized, keys.size === 1 ? Array.from(keys)[0] : null);
  }
  return lookup;
};

export interface ExerciseMatchResult {
  exerciseKey?: string;
  status: 'matched' | 'unmatched' | 'ambiguous';
}

export const matchExerciseName = (
  name: string,
  lookup: ExerciseLookupMap,
): ExerciseMatchResult => {
  const normalized = normalizeExerciseCatalogName(name);
  if (!normalized) {
    return { status: 'unmatched' };
  }

  if (!lookup.has(normalized)) {
    return { status: 'unmatched' };
  }

  const matchedKey = lookup.get(normalized);
  if (!matchedKey) {
    return { status: 'ambiguous' };
  }

  return { exerciseKey: matchedKey, status: 'matched' };
};

export const loadExerciseLookup = async (): Promise<ExerciseLookupMap> => {
  if (mongoose.connection.readyState !== 1) {
    return new Map();
  }

  const docs = await Exercise.find({}, { key: 1, name: 1, aliases: 1 })
    .lean<ExerciseCatalogEntryLike[]>()
    .exec();

  return buildExerciseLookup(docs);
};

/**
 * Matches an array of AI-generated exercise names against the catalog.
 * Uncertain (unmatched or ambiguous) names are logged and left empty (`undefined`).
 */
export const resolveExerciseKeysForNames = (
  names: string[],
  lookup: ExerciseLookupMap,
  context: string,
): Map<string, string | undefined> => {
  const resolved = new Map<string, string | undefined>();
  const loggedUncertain = new Set<string>();

  for (const name of names) {
    if (resolved.has(name)) continue;
    const match = matchExerciseName(name, lookup);
    if (match.status === 'matched' && match.exerciseKey) {
      resolved.set(name, match.exerciseKey);
    } else {
      resolved.set(name, undefined);
      if (!loggedUncertain.has(name)) {
        loggedUncertain.add(name);
        console.warn(
          `[exercises] uncertain exerciseKey (${match.status}) in ${context}: "${name}"`,
        );
      }
    }
  }

  return resolved;
};
