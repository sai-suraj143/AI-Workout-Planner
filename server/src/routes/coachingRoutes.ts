import { Router } from 'express';
import { getNextTargets } from '../controllers/coachingController';
import { requireAuth } from '../middleware/authMiddleware';

const router = Router();

router.use(requireAuth);
router.get('/next-targets', getNextTargets);

export default router;
