import { z } from 'zod';

const optionalTrimmedString = (maxLength = 100) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(maxLength).optional(),
  );

const optionalReviewed = z.preprocess((value) => {
  if (value === undefined || value === '') return undefined;
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return value;
}, z.boolean().optional());

export const listExercisesQuerySchema = z.object({
  q: optionalTrimmedString(120),
  equipment: optionalTrimmedString(80),
  level: optionalTrimmedString(40),
  category: optionalTrimmedString(40),
  muscle: optionalTrimmedString(60),
  force: optionalTrimmedString(40),
  mechanic: optionalTrimmedString(40),
  reviewed: optionalReviewed,
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListExercisesQuery = z.infer<typeof listExercisesQuerySchema>;
