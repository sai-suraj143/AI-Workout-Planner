import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { exerciseService } from '../services/exercise.service';
import { listExercisesQuerySchema } from '../validators/exerciseValidators';

export const listExercises = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = listExercisesQuerySchema.parse(req.query);
    const result = await exerciseService.listExercises(parsed);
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
    return next(error);
  }
};
