import { User, IUser } from '../models/User';
import { sign, verify } from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import {
  MODEL_TRAINING_CONSENT_VERSION,
  PRIVACY_NOTICE_VERSION,
} from '../config/privacy';

interface JwtPayload {
  userId: string;
}

export interface RegisterOptions {
  ageConfirmed: boolean;
  privacyNoticeVersion: string;
  modelTrainingConsent?: boolean;
}

export const toSafeUserPayload = (user: IUser) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  ageConfirmed: Boolean(user.ageConfirmed),
  ageConfirmedAt: user.ageConfirmedAt ?? null,
  privacyNotice: user.privacyNotice
    ? {
        version: user.privacyNotice.version,
        acceptedAt: user.privacyNotice.acceptedAt,
      }
    : null,
  modelTrainingConsent: user.modelTrainingConsent
    ? {
        granted: Boolean(user.modelTrainingConsent.granted),
        version: user.modelTrainingConsent.version,
        updatedAt: user.modelTrainingConsent.updatedAt,
        withdrawnAt: user.modelTrainingConsent.withdrawnAt ?? null,
      }
    : {
        granted: false,
        version: MODEL_TRAINING_CONSENT_VERSION,
        updatedAt: null,
        withdrawnAt: null,
      },
});

export class AuthService {
  /**
   * Register a new user
   */
  static async register(
    name: string,
    email: string,
    password: string,
    options: RegisterOptions = {
      ageConfirmed: true,
      privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      modelTrainingConsent: false,
    },
  ): Promise<IUser> {
    // Check if user already exists
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      throw new Error('User with this email already exists');
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const now = new Date();
    const consentGranted = Boolean(options.modelTrainingConsent);

    // Create user instance with hashed password and consent records
    const user = new User({
      name,
      email,
      passwordHash,
      ageConfirmed: options.ageConfirmed,
      ageConfirmedAt: now,
      privacyNotice: {
        version: options.privacyNoticeVersion,
        acceptedAt: now,
      },
      modelTrainingConsent: {
        granted: consentGranted,
        version: MODEL_TRAINING_CONSENT_VERSION,
        updatedAt: now,
        withdrawnAt: null,
      },
    });
    await user.save();
    return user;
  }

  /**
   * Login user and return user object and token
   */
  static async login(email: string, password: string): Promise<{ user: IUser; token: string }> {
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user) {
      throw new Error('Invalid credentials');
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      throw new Error('Invalid credentials');
    }

    const token = AuthService.generateToken(user._id.toString());
    return { user, token };
  }

  /**
   * Generate JWT token
   */
  static generateToken(userId: string): string {
    const secret = process.env.JWT_SECRET as string;
    if (!secret) {
      throw new Error('JWT_SECRET is not defined');
    }
    return sign({ userId }, secret, { expiresIn: '7d' });
  }

  /**
   * Verify JWT token and return userId
   */
  static verifyToken(token: string): string {
    const secret = process.env.JWT_SECRET as string;
    if (!secret) {
      throw new Error('JWT_SECRET is not defined');
    }
    try {
      const payload = verify(token, secret) as JwtPayload;
      return payload.userId;
    } catch {
      throw new Error('Invalid token');
    }
  }

  /**
   * Get user by ID
   */
  static async getUserById(userId: string): Promise<IUser | null> {
    return User.findById(userId).select('-passwordHash');
  }
}
