import { Router } from 'express';
import {
  generateAdaptivePlan,
  generatePlan,
  getPlans,
  getPlanById,
  deletePlan,
  substituteExercise,
  regenerateDay,
} from '../controllers/planController';
import { requireAuth } from '../middleware/authMiddleware';
import {
  generatePlanLimiter,
  substituteExerciseLimiter,
  regenerateDayLimiter,
} from '../middleware/rateLimiters';

const router = Router();

// All routes require authentication
router.use(requireAuth);

// Generate a new workout plan
router.post('/generate', generatePlanLimiter, generatePlan);

// Generate an adaptive workout plan for the current user
router.post('/generate-adaptive', generatePlanLimiter, generateAdaptivePlan);

// Replace a single exercise in a single day, keeping the rest of the plan intact.
router.post('/:planId/days/:dayIndex/exercises/:exerciseIndex/substitute', substituteExerciseLimiter, substituteExercise);

// Regenerate a single target day while preserving all other days.
router.post('/:planId/days/:dayIndex/regenerate', regenerateDayLimiter, regenerateDay);

// Get all workout plans for the current user
router.get('/', getPlans);

// Get a specific workout plan by ID
router.get('/:id', getPlanById);

// Delete a workout plan by ID
router.delete('/:id', deletePlan);

export default router;