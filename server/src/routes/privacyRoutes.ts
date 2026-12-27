import { Router } from 'express';
import {
  acceptPrivacyNotice,
  deleteMyAccount,
  exportMyData,
  getPrivacyPolicy,
  getPrivacyStatus,
  updateModelTrainingConsent,
} from '../controllers/privacyController';
import { requireAuth } from '../middleware/authMiddleware';

const router = Router();

router.get('/policy', getPrivacyPolicy);

router.use(requireAuth);
router.get('/status', getPrivacyStatus);
router.post('/accept-notice', acceptPrivacyNotice);
router.patch('/model-training-consent', updateModelTrainingConsent);
router.get('/export', exportMyData);
router.delete('/account', deleteMyAccount);

export default router;
