import { z } from 'zod';
import { PRIVACY_NOTICE_VERSION } from '../config/privacy';

export const registerSchema = z.object({
  name: z.string().min(1, 'Name is required').trim(),
  email: z.string().email('Invalid email address').trim().toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  ageConfirmed: z.literal(true, {
    message: 'You must confirm you are 18 or older',
  }),
  privacyNoticeAccepted: z.literal(true, {
    message: 'You must accept the privacy notice',
  }),
  privacyNoticeVersion: z
    .string()
    .trim()
    .refine((v) => v === PRIVACY_NOTICE_VERSION, {
      message: `Please accept the current privacy notice version (${PRIVACY_NOTICE_VERSION})`,
    }),
  modelTrainingConsent: z.boolean().optional().default(false),
});

export const loginSchema = z.object({
  email: z.string().email('Invalid email address').trim().toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const logoutSchema = z.object({});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type LogoutInput = z.infer<typeof logoutSchema>;
