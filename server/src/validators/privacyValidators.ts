import { z } from 'zod';
import { PRIVACY_NOTICE_VERSION } from '../config/privacy';

export const acceptPrivacyNoticeSchema = z.object({
  accepted: z.literal(true, {
    message: 'You must accept the privacy notice',
  }),
  version: z
    .string()
    .trim()
    .refine((v) => v === PRIVACY_NOTICE_VERSION, {
      message: `Please accept the current privacy notice version (${PRIVACY_NOTICE_VERSION})`,
    }),
});

export const modelTrainingConsentSchema = z.object({
  granted: z.boolean(),
});

export const deleteAccountSchema = z.object({
  confirm: z.literal(true, {
    message: 'Please confirm account deletion',
  }),
});
