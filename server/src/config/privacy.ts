export const PRIVACY_NOTICE_VERSION = '2026-12-27';
export const MODEL_TRAINING_CONSENT_VERSION = '2026-12-27';

export interface DataCollectionInfo {
  collection: string;
  holdsUserData: boolean;
  dataStored: string;
  deletedOnAccountRemoval: boolean;
}

export interface ThirdPartyProcessorInfo {
  name: string;
  purpose: string;
  dataShared: string;
  conditions: string;
}

export const DATA_COLLECTIONS: DataCollectionInfo[] = [
  {
    collection: 'users',
    holdsUserData: true,
    dataStored:
      'Name, email, bcrypt password hash, 18+ confirmation timestamp, privacy notice version and acceptance timestamp, optional model-training consent state and timestamps.',
    deletedOnAccountRemoval: true,
  },
  {
    collection: 'fitnessprofiles',
    holdsUserData: true,
    dataStored:
      'Fitness goal, experience level, training location, equipment, available days, session duration, preferred activities, excluded exercises, sport, optional notes, and injury screening responses.',
    deletedOnAccountRemoval: true,
  },
  {
    collection: 'workoutplans',
    holdsUserData: true,
    dataStored:
      'Generated weekly workout plans, exercises, prescriptions, and generation metadata (model/version/timestamps).',
    deletedOnAccountRemoval: true,
  },
  {
    collection: 'workoutlogs',
    holdsUserData: true,
    dataStored:
      'Session start/completion times, status, per-exercise and per-set reps/weight/duration/RPE, skip reasons, pain flags, and notes.',
    deletedOnAccountRemoval: true,
  },
  {
    collection: 'coachingrecommendations',
    holdsUserData: true,
    dataStored:
      'Shown progression recommendations, target loads/reps, rule version, timestamps, estimated 1RM, plateau flags, and linked session outcomes.',
    deletedOnAccountRemoval: true,
  },
  {
    collection: 'exercises',
    holdsUserData: false,
    dataStored:
      'Shared exercise catalog metadata imported from yuhonas/free-exercise-db (text only, no user data).',
    deletedOnAccountRemoval: false,
  },
];

export const THIRD_PARTIES: ThirdPartyProcessorInfo[] = [
  {
    name: 'MongoDB Atlas',
    purpose: 'Primary database storage',
    dataShared: 'All collections listed above.',
    conditions: 'Always active when connected to MONGODB_URI.',
  },
  {
    name: 'Google Gemini API (@google/genai)',
    purpose: 'Optional AI workout plan generation',
    dataShared:
      'Sanitized training parameters only (goal, level, equipment, days, duration, excluded exercises, redacted notes, and summary metrics). Name, email, and userId are never sent.',
    conditions: 'Only when ENABLE_GEMINI_PLAN_GENERATION=true.',
  },
  {
    name: 'Render',
    purpose: 'API hosting and reverse proxy',
    dataShared: 'HTTP request metadata (including client IP for rate limiting) and encrypted-in-transit payloads.',
    conditions: 'When deployed on Render.',
  },
  {
    name: 'Browser / Client Host',
    purpose: 'Frontend delivery and local onboarding draft cache',
    dataShared:
      'Authenticated session cookie (HttpOnly) and temporary unsaved onboarding draft stored in browser localStorage/sessionStorage until profile submission.',
    conditions: 'During active browser use.',
  },
];

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_REGEX = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const OBJECT_ID_REGEX = /\b[0-9a-fA-F]{24}\b/g;

/**
 * Redacts common personal identifiers (emails, phone numbers, 24-hex ObjectIds)
 * before writing text to logs or sending user free-text to external AI APIs.
 */
export const redactPersonalIdentifiers = (text: string): string =>
  text
    .replace(EMAIL_REGEX, '[redacted-email]')
    .replace(OBJECT_ID_REGEX, '[redacted-id]')
    .replace(PHONE_REGEX, '[redacted-phone]');
