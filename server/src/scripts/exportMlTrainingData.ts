import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import connectDB from '../config/database';
import {
  assertValidExportSalt,
  exportConsentedTrainingData,
} from '../services/mlExport.service';

const parseArg = (flag: string): string | undefined => {
  const index = process.argv.indexOf(flag);
  if (index === -1 || index + 1 >= process.argv.length) return undefined;
  return process.argv[index + 1];
};

const main = async () => {
  const salt = process.env.ML_EXPORT_SALT ?? '';
  assertValidExportSalt(salt);

  const outputPath = path.resolve(
    process.cwd(),
    parseArg('--out') ?? '../ml/data/consented_export.json',
  );

  await connectDB();
  try {
    const dataset = await exportConsentedTrainingData({ salt });
    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.writeFile(outputPath, JSON.stringify(dataset, null, 2), 'utf8');
    console.log(
      `[ml:export] Exported ${dataset.userCount} consented users, ${dataset.workoutLogCount} workout logs, and ${dataset.recommendationCount} recommendations to ${outputPath}`,
    );
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error('[ml:export] Failed:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
