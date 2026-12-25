import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { Request, Response } from 'express';
import { AuthService } from '../services/authService';

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

const json429Handler = (message: string) => (_req: Request, res: Response) => {
  res.status(429).json({ success: false, message });
};

/**
 * Authenticated requests to `/api/workouts` are excluded from the global
 * IP-based 100-per-15-min limiter so debounced autosave cannot exhaust it, and
 * are governed instead by the per-user workout log limiter.
 */
export const isAuthenticatedWorkoutRequest = (req: Request): boolean => {
  if (req.path !== '/api/workouts' && !req.path.startsWith('/api/workouts/')) {
    return false;
  }

  const token = req.cookies?.token;
  if (!token || typeof token !== 'string') {
    return false;
  }

  try {
    AuthService.verifyToken(token);
    return true;
  } catch {
    return false;
  }
};

export const createGlobalLimiter = (max = 100) =>
  rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: isAuthenticatedWorkoutRequest,
    handler: json429Handler('Too many requests. Please try again later.'),
  });

export const createWorkoutLogLimiter = (max = 600) =>
  rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req: Request) =>
      req.user?._id?.toString() ?? ipKeyGenerator(req.ip ?? ''),
    handler: json429Handler('Too many workout log requests. Please slow down and try again.'),
  });

export const createLoginLimiter = (max = 15) =>
  rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: json429Handler('Too many login attempts. Please try again later.'),
  });

export const createRegisterLimiter = (max = 10) =>
  rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: json429Handler('Too many registration attempts. Please try again later.'),
  });

export const createGeneratePlanLimiter = (max = 10) =>
  rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: json429Handler('Too many workout plan generations. Please wait before trying again.'),
  });

export const createSubstituteExerciseLimiter = (max = 20) =>
  rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: json429Handler('Too many exercise substitutions. Please wait before trying again.'),
  });

export const createRegenerateDayLimiter = (max = 10) =>
  rateLimit({
    windowMs: FIFTEEN_MINUTES_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: json429Handler('Too many day regenerations. Please wait before trying again.'),
  });

export const globalLimiter = createGlobalLimiter();
export const workoutLogLimiter = createWorkoutLogLimiter();
export const loginLimiter = createLoginLimiter();
export const registerLimiter = createRegisterLimiter();
export const generatePlanLimiter = createGeneratePlanLimiter();
export const substituteExerciseLimiter = createSubstituteExerciseLimiter();
export const regenerateDayLimiter = createRegenerateDayLimiter();
