import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient from '../api/client';
import type {
  PrivacyPolicyResponse,
  PrivacyStatusResponse,
} from '../types/privacy';
import type { User } from './authService';

export const fetchPrivacyPolicyAPI = async (): Promise<PrivacyPolicyResponse> => {
  const response = await apiClient.get<PrivacyPolicyResponse>('/privacy/policy');
  return response.data;
};

export const fetchPrivacyStatusAPI = async (): Promise<PrivacyStatusResponse> => {
  const response = await apiClient.get<PrivacyStatusResponse>('/privacy/status');
  return response.data;
};

export const acceptPrivacyNoticeAPI = async (version: string): Promise<User> => {
  const response = await apiClient.post<{ success: boolean; user: User }>(
    '/privacy/accept-notice',
    { accepted: true, version },
  );
  return response.data.user;
};

export const updateModelTrainingConsentAPI = async (granted: boolean): Promise<User> => {
  const response = await apiClient.patch<{ success: boolean; user: User }>(
    '/privacy/model-training-consent',
    { granted },
  );
  return response.data.user;
};

export const exportMyDataAPI = async (): Promise<Blob> => {
  const response = await apiClient.get<Blob>('/privacy/export', {
    responseType: 'blob',
  });
  return response.data;
};

export const deleteMyAccountAPI = async (): Promise<{
  success: boolean;
  message: string;
  deleted: Record<string, number>;
}> => {
  const response = await apiClient.delete<{
    success: boolean;
    message: string;
    deleted: Record<string, number>;
  }>('/privacy/account', {
    data: { confirm: true },
  });
  return response.data;
};

export const usePrivacyPolicy = () =>
  useQuery({
    queryKey: ['privacyPolicy'],
    queryFn: fetchPrivacyPolicyAPI,
    staleTime: 10 * 60 * 1000,
  });

export const usePrivacyStatus = () =>
  useQuery({
    queryKey: ['privacyStatus'],
    queryFn: fetchPrivacyStatusAPI,
  });

export const useAcceptPrivacyNotice = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: acceptPrivacyNoticeAPI,
    onSuccess: (user) => {
      queryClient.setQueryData(['user'], user);
      void queryClient.invalidateQueries({ queryKey: ['privacyStatus'] });
    },
  });
};

export const useUpdateModelTrainingConsent = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateModelTrainingConsentAPI,
    onSuccess: (user) => {
      queryClient.setQueryData(['user'], user);
      void queryClient.invalidateQueries({ queryKey: ['privacyStatus'] });
    },
  });
};

export const useDeleteAccount = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteMyAccountAPI,
    onSuccess: () => {
      queryClient.clear();
    },
  });
};
