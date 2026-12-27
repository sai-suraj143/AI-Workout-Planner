import { Request, Response, NextFunction } from 'express';
import { registerSchema, loginSchema } from '../validators/authValidators';
import { AuthService, toSafeUserPayload } from '../services/authService';
import { ZodError } from 'zod';

const getTokenCookieOptions = () => {
  const isProduction = process.env.NODE_ENV === 'production';

  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  } as const;
};

export const register = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const {
      name,
      email,
      password,
      ageConfirmed,
      privacyNoticeVersion,
      modelTrainingConsent,
    } = parsed;

    const user = await AuthService.register(name, email, password, {
      ageConfirmed,
      privacyNoticeVersion,
      modelTrainingConsent,
    });

    const token = AuthService.generateToken(user._id.toString());
    res.cookie('token', token, getTokenCookieOptions());

    return res.status(201).json({
      success: true,
      user: toSafeUserPayload(user),
    });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        message: error.issues[0]?.message ?? 'Invalid input',
        errors: error.issues,
      });
    }
    if (error instanceof Error && error.message === 'User with this email already exists') {
      return res.status(409).json({ success: false, message: error.message });
    }
    return next(error);
  }
};

export const login = async (req: Request, res: Response, _next: NextFunction) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const { email, password } = parsed;

    const { user, token } = await AuthService.login(email, password);
    res.cookie('token', token, getTokenCookieOptions());

    return res.json({
      success: true,
      user: toSafeUserPayload(user),
    });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        message: error.issues[0]?.message ?? 'Invalid input',
        errors: error.issues,
      });
    }
    return res.status(401).json({ success: false, message: 'Invalid credentials' });
  }
};

export const logout = async (_req: Request, res: Response) => {
  res.clearCookie('token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  });
  return res.json({ success: true, message: 'Logged out' });
};

export const me = async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) {
    return res.status(401).json({ success: false, message: 'Not authenticated' });
  }
  return res.json({
    success: true,
    user: toSafeUserPayload(user),
  });
};
