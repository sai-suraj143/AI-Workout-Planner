export interface PrivacyNoticeRecord {
  version: string;
  acceptedAt: string;
}

export interface ModelTrainingConsentRecord {
  granted: boolean;
  version: string;
  updatedAt: string | null;
  withdrawnAt: string | null;
}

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

export interface PrivacyPolicyResponse {
  success: boolean;
  privacyNoticeVersion: string;
  modelTrainingConsentVersion: string;
  collections: DataCollectionInfo[];
  thirdParties: ThirdPartyProcessorInfo[];
}

export interface PrivacyStatusResponse extends PrivacyPolicyResponse {
  requiresPrivacyNoticeAcceptance: boolean;
  user: {
    id: string;
    name: string;
    email: string;
    ageConfirmed: boolean;
    ageConfirmedAt: string | null;
    privacyNotice: PrivacyNoticeRecord | null;
    modelTrainingConsent: ModelTrainingConsentRecord;
  };
}
