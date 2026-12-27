import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import connectDB from '../config/database';
import { Exercise, type IExerciseCatalog } from '../models/Exercise';
import { toCatalogExerciseLike } from '../services/planGenerator';
import { buildStarterShortlist } from '../services/exerciseReview.service';

const parseArg = (flag: string): string | undefined => {
  const index = process.argv.indexOf(flag);
  if (index === -1 || index + 1 >= process.argv.length) return undefined;
  return process.argv[index + 1];
};

const main = async () => {
  const outputPath = path.resolve(
    process.cwd(),
    parseArg('--out') ?? 'data/exercise-review-shortlist.json',
  );
  const targetSize = Number(parseArg('--limit') ?? '100');
  if (!Number.isInteger(targetSize) || targetSize < 1 || targetSize > 500) {
    throw new Error('--limit must be an integer between 1 and 500');
  }

  await connectDB();
  try {
    const docs = await Exercise.find({}).lean<IExerciseCatalog[]>().exec();
    const catalog = docs.map(toCatalogExerciseLike);
    const { items, coverage } = buildStarterShortlist(catalog, targetSize);

    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.writeFile(
      outputPath,
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          note: 'Set approved=true only on exercises you have personally reviewed. Do not bulk-approve. Leave safetyNotes empty until you write them.',
          count: items.length,
          shortlistCoverageIfAllApproved: coverage,
          exercises: items,
        },
        null,
        2,
      ),
      'utf8',
    );

    console.log(`[review:export] Wrote ${items.length} exercises (all approved=false) to ${outputPath}`);
    console.log('[review:export] Coverage report (if all shortlisted exercises were approved):');
    for (const profile of coverage.profiles) {
      console.log(
        `  - ${profile.label}: eligible=${profile.eligibleTotal} push=${profile.byForce.push} pull=${profile.byForce.pull} static=${profile.byForce.static}`,
      );
      if (profile.gaps.length > 0) {
        console.log(`    gaps: ${profile.gaps.join('; ')}`);
      }
    }
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error('[review:export] Failed:', error);
  process.exit(1);
});
