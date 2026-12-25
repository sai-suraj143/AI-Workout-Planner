import { Router } from 'express';
import { listExercises } from '../controllers/exerciseController';
import { requireAuth } from '../middleware/authMiddleware';

const router = Router();

router.use(requireAuth);
router.get('/', listExercises);

export default router;
