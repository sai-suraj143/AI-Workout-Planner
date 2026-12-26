import { z } from 'zod';

export const nextTargetsQuerySchema = z.object({
  planId: z.string().trim().min(1, 'planId is required'),
  dayIndex: z.coerce.number().int().min(0).max(6),
});

export type NextTargetsQuery = z.infer<typeof nextTargetsQuerySchema>;
