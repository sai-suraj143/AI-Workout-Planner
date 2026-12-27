import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import connectDB from '../config/database';
import { applyReviewApprovals } from '../services/exerciseReview.service';

const parseArg = (flag: string): string | undefined => {
  const index = process.argv.indexOf(flag);
  if (index === -1 || index + 1 >= process.argv.length) return undefined;
  return process.argv[index + 1];
};

const main = async () => {
  const inputPath = path.resolve(
    process.cwd(),
    parseArg('--file') ?? 'data/exercise-review-shortlist.json',
  );
  const raw = await fs.readFile(inputPath, 'utf8');
  const parsed: unknown = JSON.parse(raw);

  const entries = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && 'exercises' in parsed && Array.isArray((parsed as { exercises: unknown[] }).exercises)
      ? (parsed as { exercises: unknown[] }).exercises
      : null;

  if (!entries) {
    throw new Error(`Expected JSON array or { exercises: [...] } in ${inputPath}`);
  }

  await connectDB();
  try {
    const result = await applyReviewApprovals(entries);
    console.log(
      `[review:apply] total=${result.totalEntries} approved=${result.approved} skipped_unapproved=${result.skippedNotApproved} not_found=${result.notFound.length}`,
    );
    if (result.notFound.length > 0) {
      console.log(`[review:apply] Missing keys: ${result.notFound.join(', ')}`);
    }
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error('[review:apply] Failed:', error);
  process.exit(1);
});
