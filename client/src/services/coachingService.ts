import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import apiClient from '../api/client';
import { useAuth } from './authService';
import type { CoachingRecommendation, NextTargetsResponse } from '../types/coaching';

const extractMessage = (error: unknown, fallback: string): string => {
  if (isAxiosError(error)) {
    const data = error.response?.data as { message?: unknown } | undefined;
    if (typeof data?.message === 'string' && data.message.trim().length > 0) {
      return data.message;
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
};

export const useNextTargets = (planId: string | undefined, dayIndex: number | null) => {
  const { user } = useAuth();

  return useQuery<CoachingRecommendation[]>({
    queryKey: ['coachingNextTargets', planId, dayIndex],
    queryFn: async () => {
      if (!user || !planId || dayIndex === null) return [];
      try {
        const response = await apiClient.get<NextTargetsResponse>(
          `/coaching/next-targets`,
          { params: { planId, dayIndex } },
        );
        return response.data.recommendations;
      } catch (error) {
        throw new Error(extractMessage(error, 'Failed to load coaching suggestions'));
      }
    },
    enabled: Boolean(user && planId && dayIndex !== null && Number.isInteger(dayIndex) && dayIndex >= 0 && dayIndex <= 6),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
};

export const findCoachingRecommendation = (
  recommendations: CoachingRecommendation[] | undefined,
  exercise: { exerciseKey?: string; exerciseId?: string; exerciseName?: string; name?: string },
): CoachingRecommendation | undefined => {
  if (!recommendations || recommendations.length === 0) return undefined;

  const key = exercise.exerciseKey || exercise.exerciseId || '';
  if (key) {
    const byKey = recommendations.find((rec) => rec.exerciseKey === key);
    if (byKey) return byKey;
  }

  const label = (exercise.exerciseName ?? exercise.name ?? '').trim().toLowerCase();
  if (!label) return undefined;
  return recommendations.find((rec) => rec.exerciseName.trim().toLowerCase() === label);
};

export const formatCoachingTargetLabel = (rec: CoachingRecommendation): string => {
  const { target } = rec;
  if (rec.action === 'pain_stop') {
    return 'Stop movement (pain reported)';
  }
  if (rec.action === 'timed_exercise' && target.targetDurationSeconds !== undefined) {
    return `Target: ${target.targetDurationSeconds}s`;
  }
  const parts: string[] = [];
  if (target.targetWeightKg !== undefined) {
    parts.push(`${target.targetWeightKg} kg`);
  } else if (rec.action === 'no_history') {
    parts.push('No weight yet');
  }
  if (target.repRangeMin !== undefined && target.repRangeMax !== undefined) {
    parts.push(`${target.repRangeMin}–${target.repRangeMax} reps`);
  } else if (target.targetReps !== undefined) {
    parts.push(`${target.targetReps} reps`);
  }
  return parts.length > 0 ? `Next: ${parts.join(' · ')}` : 'Next target';
};
