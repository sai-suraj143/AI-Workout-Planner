import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { PrivacyService, PrivacyServiceError } from '../services/privacy.service';
import {
  acceptPrivacyNoticeSchema,
  deleteAccountSchema,
  modelTrainingConsentSchema,
} from '../validators/privacyValidators';

const userIdOf = (req: Request): string | null => req.user?._id.toString() ?? null;

export const getPrivacyPolicy = (_req: Request, res: Response) => {
  return res.json({
    success: true,
    ...PrivacyService.getPolicyMetadata(),
  });
};

export const getPrivacyStatus = async (req: Request, res: Response, next: NextFunction) => {
  const userId = userIdOf(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }

  try {
    const status = await PrivacyService.getUserPrivacyStatus(userId);
    return res.json({ success: true, ...status });
  } catch (error) {
    if (error instanceof PrivacyServiceError) {
      return res.status(error.status).json({ success: false, message: error.message, code: error.code });
    }
    return next(error);
  }
};

export const acceptPrivacyNotice = async (req: Request, res: Response, next: NextFunction) => {
  const userId = userIdOf(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }

  try {
    const parsed = acceptPrivacyNoticeSchema.parse(req.body);
    const user = await PrivacyService.acceptPrivacyNotice(userId, parsed.version);
    return res.json({ success: true, user });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        message: error.issues[0]?.message ?? 'Invalid input',
        errors: error.issues,
      });
    }
    if (error instanceof PrivacyServiceError) {
      return res.status(error.status).json({ success: false, message: error.message, code: error.code });
    }
    return next(error);
  }
};

export const updateModelTrainingConsent = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const userId = userIdOf(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }

  try {
    const parsed = modelTrainingConsentSchema.parse(req.body);
    const user = await PrivacyService.setModelTrainingConsent(userId, parsed.granted);
    return res.json({ success: true, user });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        message: error.issues[0]?.message ?? 'Invalid input',
        errors: error.issues,
      });
    }
    if (error instanceof PrivacyServiceError) {
      return res.status(error.status).json({ success: false, message: error.message, code: error.code });
    }
    return next(error);
  }
};

export const exportMyData = async (req: Request, res: Response, next: NextFunction) => {
  const userId = userIdOf(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }

  try {
    const payload = await PrivacyService.exportUserData(userId);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="adaptivefit-data-export.json"');
    return res.status(200).send(JSON.stringify(payload, null, 2));
  } catch (error) {
    if (error instanceof PrivacyServiceError) {
      return res.status(error.status).json({ success: false, message: error.message, code: error.code });
    }
    return next(error);
  }
};

export const deleteMyAccount = async (req: Request, res: Response, next: NextFunction) => {
  const userId = userIdOf(req);
  if (!userId) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }

  try {
    deleteAccountSchema.parse(req.body);
    const result = await PrivacyService.deleteAccountAndData(userId);

    res.clearCookie('token', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    });

    return res.json({
      success: true,
      message: 'Your account and all associated data have been deleted.',
      ...result,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        message: error.issues[0]?.message ?? 'Invalid input',
        errors: error.issues,
      });
    }
    if (error instanceof PrivacyServiceError) {
      return res.status(error.status).json({ success: false, message: error.message, code: error.code });
    }
    return next(error);
  }
};
