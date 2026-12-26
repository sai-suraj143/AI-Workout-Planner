import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { CoachingServiceError, coachingService } from '../services/coaching/coaching.service';
import { nextTargetsQuerySchema } from '../validators/coachingValidators';

export const getNextTargets = async (req: Request, res: Response, next: NextFunction) => {
  const userId = req.user?._id.toString();
  if (!userId) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }

  try {
    const parsed = nextTargetsQuerySchema.parse(req.query);
    const result = await coachingService.getNextTargetsForDay(
      userId,
      parsed.planId,
      parsed.dayIndex,
    );
    return res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        message: 'Invalid query parameters',
        errors: error.issues,
      });
    }
    if (error instanceof CoachingServiceError) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        code: error.code,
      });
    }
    return next(error);
  }
};
