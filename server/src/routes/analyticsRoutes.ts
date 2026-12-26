import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/authMiddleware';
import {
  AnalyticsServiceError,
  getSummary,
  isValidTimeZone,
  mapRangeToCutoff,
} from '../services/analyticsService';

const router = Router();

router.use(requireAuth);

/**
 * GET /api/analytics?range=7d|30d|90d&tz=Asia/Kolkata
 *
 * Requires authentication. All queries are scoped to req.user._id.
 * Range must be a positive number followed by d/w/m (e.g. 7d, 30d, 90d).
 * Optional tz must be a valid IANA time zone (defaults to UTC).
 */
const rangeQuerySchema = z.object({
  range: z
    .string()
    .regex(/^[1-9]\d*[dDwWmM]$/, 'Range must be a positive number followed by d/w/m (e.g. 7d, 30d, 90d).'),
  tz: z
    .string()
    .trim()
    .optional()
    .refine((value) => value === undefined || isValidTimeZone(value), {
      message: 'tz must be a valid IANA time zone',
    }),
});

router.get('/', async (req: Request, res: Response, _next: NextFunction) => {
  try {
    const parsed = rangeQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: 'Invalid query parameters',
        errors: parsed.error.issues,
      });
    }

    const userId = req.user?._id.toString();
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const { range } = parsed.data;
    const timeZone = parsed.data.tz ?? 'UTC';
    const cutoff = mapRangeToCutoff(range, timeZone);
    const summary = await getSummary(userId, range, cutoff, timeZone);

    return res.json({
      success: true,
      analytics: summary,
    });
  } catch (error) {
    if (error instanceof AnalyticsServiceError) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        code: error.code,
      });
    }
    console.error('Analytics endpoint error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal Server Error',
    });
  }
});

export default router;
