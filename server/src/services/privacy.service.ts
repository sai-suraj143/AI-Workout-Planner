import { Types } from 'mongoose';
import { User } from '../models/User';
import { FitnessProfile } from '../models/FitnessProfile';
import { WorkoutPlan } from '../models/WorkoutPlan';
import { WorkoutLog } from '../models/WorkoutLog';
import { CoachingRecommendation } from '../models/CoachingRecommendation';
import {
  DATA_COLLECTIONS,
  MODEL_TRAINING_CONSENT_VERSION,
  PRIVACY_NOTICE_VERSION,
  THIRD_PARTIES,
} from '../config/privacy';
import { toSafeUserPayload } from './authService';

export class PrivacyServiceError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, message: string, code: string) {
    super(message);
    this.name = 'PrivacyServiceError';
    this.status = status;
    this.code = code;
  }
}

export class PrivacyService {
  static getPolicyMetadata() {
    return {
      privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      modelTrainingConsentVersion: MODEL_TRAINING_CONSENT_VERSION,
      collections: DATA_COLLECTIONS,
      thirdParties: THIRD_PARTIES,
    };
  }

  static async getUserPrivacyStatus(userId: string) {
    const user = await User.findById(userId).select('-passwordHash').exec();
    if (!user) {
      throw new PrivacyServiceError(404, 'User not found', 'user_not_found');
    }

    return {
      ...PrivacyService.getPolicyMetadata(),
      user: toSafeUserPayload(user),
      requiresPrivacyNoticeAcceptance:
        user.privacyNotice?.version !== PRIVACY_NOTICE_VERSION,
    };
  }

  static async acceptPrivacyNotice(userId: string, version: string) {
    const now = new Date();
    const user = await User.findByIdAndUpdate(
      userId,
      {
        $set: {
          privacyNotice: { version, acceptedAt: now },
        },
      },
      { returnDocument: 'after' },
    )
      .select('-passwordHash')
      .exec();

    if (!user) {
      throw new PrivacyServiceError(404, 'User not found', 'user_not_found');
    }

    return toSafeUserPayload(user);
  }

  static async setModelTrainingConsent(userId: string, granted: boolean) {
    const now = new Date();
    const user = await User.findByIdAndUpdate(
      userId,
      {
        $set: {
          modelTrainingConsent: {
            granted,
            version: MODEL_TRAINING_CONSENT_VERSION,
            updatedAt: now,
            withdrawnAt: granted ? null : now,
          },
        },
      },
      { returnDocument: 'after' },
    )
      .select('-passwordHash')
      .exec();

    if (!user) {
      throw new PrivacyServiceError(404, 'User not found', 'user_not_found');
    }

    return toSafeUserPayload(user);
  }

  /**
   * Exports every piece of data associated with the authenticated user as JSON.
   * Excludes passwordHash and never reads another user's records.
   */
  static async exportUserData(userId: string) {
    const userObjectId = new Types.ObjectId(userId);
    const [user, fitnessProfile, workoutPlans, workoutLogs, coachingRecommendations] =
      await Promise.all([
        User.findById(userObjectId).select('-passwordHash').lean().exec(),
        FitnessProfile.findOne({ userId: userObjectId }).lean().exec(),
        WorkoutPlan.find({ userId: userObjectId }).sort({ createdAt: -1 }).lean().exec(),
        WorkoutLog.find({ userId: userObjectId }).sort({ createdAt: -1 }).lean().exec(),
        CoachingRecommendation.find({ userId: userObjectId }).sort({ shownAt: -1 }).lean().exec(),
      ]);

    if (!user) {
      throw new PrivacyServiceError(404, 'User not found', 'user_not_found');
    }

    return {
      exportedAt: new Date().toISOString(),
      privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      modelTrainingConsentVersion: MODEL_TRAINING_CONSENT_VERSION,
      collections: DATA_COLLECTIONS.filter((c) => c.holdsUserData).map((c) => c.collection),
      thirdParties: THIRD_PARTIES,
      data: {
        user,
        fitnessProfile,
        workoutPlans,
        workoutLogs,
        coachingRecommendations,
      },
    };
  }

  /**
   * Permanently removes the authenticated user and all associated documents
   * from every user-data collection.
   */
  static async deleteAccountAndData(userId: string) {
    const userObjectId = new Types.ObjectId(userId);

    const [
      profileResult,
      plansResult,
      logsResult,
      recsResult,
      userResult,
    ] = await Promise.all([
      FitnessProfile.deleteMany({ userId: userObjectId }).exec(),
      WorkoutPlan.deleteMany({ userId: userObjectId }).exec(),
      WorkoutLog.deleteMany({ userId: userObjectId }).exec(),
      CoachingRecommendation.deleteMany({ userId: userObjectId }).exec(),
      User.deleteOne({ _id: userObjectId }).exec(),
    ]);

    if ((userResult.deletedCount ?? 0) === 0) {
      throw new PrivacyServiceError(404, 'User not found', 'user_not_found');
    }

    return {
      deleted: {
        user: userResult.deletedCount ?? 0,
        fitnessProfiles: profileResult.deletedCount ?? 0,
        workoutPlans: plansResult.deletedCount ?? 0,
        workoutLogs: logsResult.deletedCount ?? 0,
        coachingRecommendations: recsResult.deletedCount ?? 0,
      },
    };
  }
}
