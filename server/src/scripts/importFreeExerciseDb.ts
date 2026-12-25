import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import connectDB from '../config/database';
import {
  importFreeExerciseDbEntries,
  type FreeExerciseDbEntry,
} from '../services/exerciseImport.service';

const DEFAULT_DATASET_URL =
  'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json';

const parseArg = (flag: string): string | undefined => {
  const index = process.argv.indexOf(flag);
  if (index === -1 || index + 1 >= process.argv.length) return undefined;
  return process.argv[index + 1];
};

const loadEntries = async (): Promise<FreeExerciseDbEntry[]> => {
  const filePath = parseArg('--file');
  if (filePath) {
    const resolved = path.resolve(process.cwd(), filePath);
    const raw = await fs.readFile(resolved, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error(`Expected JSON array in ${resolved}`);
    }
    return parsed as FreeExerciseDbEntry[];
  }

  const url = parseArg('--url') ?? DEFAULT_DATASET_URL;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${response.status}`);
  }
  const parsed: unknown = await response.json();
  if (!Array.isArray(parsed)) {
    throw new Error(`Expected JSON array from ${url}`);
  }
  return parsed as FreeExerciseDbEntry[];
};

const main = async () => {
  await connectDB();
  try {
    const entries = await loadEntries();
    const result = await importFreeExerciseDbEntries(entries);

    console.log(
      `[import:exercises] total=${result.totalInput} imported=${result.imported} upserted=${result.upserted} modified=${result.modified} matched=${result.matched} skipped=${result.skipped}`,
    );

    if (result.unmappedEquipment.length > 0) {
      console.log('[import:exercises] Unmapped equipment values:');
      for (const item of result.unmappedEquipment) {
        console.log(`  - ${item.name} (${item.count})`);
      }
    } else {
      console.log('[import:exercises] No unmapped equipment values.');
    }
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error('[import:exercises] Failed:', error);
  process.exit(1);
});
