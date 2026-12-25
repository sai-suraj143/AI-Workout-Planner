import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import apiClient from '../api/client';
import type { WorkoutLog, WorkoutLogUpdatePayload } from '../types/workoutLog';
import { mergeWorkoutUpdates } from '../utils/workoutSetHelpers';
import { useAuth } from './authService';

interface WorkoutEnvelope {
  success: boolean;
  workoutLog: WorkoutLog;
}

interface ActiveWorkoutEnvelope {
  success: boolean;
  workoutLog: WorkoutLog | null;
}

interface WorkoutHistoryEnvelope {
  success: boolean;
  workoutLogs: WorkoutLog[];
}

const extractErrorMessage = (error: unknown, fallback: string): string => {
  if (isAxiosError(error)) {
    const data = error.response?.data as { message?: unknown } | undefined;
    if (typeof data?.message === 'string' && data.message.trim().length > 0) {
      return data.message;
    }
    if (error.message) {
      return error.message;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
};

/**
 * Start a workout session from a specific plan/day
 */
export const useStartWorkout = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ planId, dayIndex }: { planId: string; dayIndex: number }) => {
      try {
        const response = await apiClient.post<WorkoutEnvelope>('/workouts/start', {
          planId,
          dayIndex,
        });
        return response.data.workoutLog;
      } catch (error) {
        throw new Error(extractErrorMessage(error, 'Failed to start workout'));
      }
    },
    onSuccess: (data) => {
      queryClient.setQueryData(['activeWorkout', data.planId, data.dayIndex], data);
      void queryClient.invalidateQueries({
        queryKey: ['activeWorkout', data.planId, data.dayIndex],
      });
      void queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
    },
  });
};

/** Find an active workout for a plan day without creating a new log. */
export const useActiveWorkout = (planId: string, dayIndex: number) => {
  const { user } = useAuth();

  return useQuery<WorkoutLog | null>({
    queryKey: ['activeWorkout', planId, dayIndex],
    queryFn: async () => {
      if (!user) throw new Error('Not authenticated');

      try {
        const response = await apiClient.get<ActiveWorkoutEnvelope>(
          `/workouts/active/${planId}/${dayIndex}`,
        );
        return response.data.workoutLog ?? null;
      } catch (error) {
        throw new Error(extractErrorMessage(error, 'Failed to find active workout'));
      }
    },
    enabled: !!user && !!planId && dayIndex >= 0 && dayIndex <= 6,
  });
};

/**
 * Get a workout log by ID
 */
export const useWorkout = (id: string) => {
  const { user } = useAuth();

  return useQuery<WorkoutLog>({
    queryKey: ['workout', id],
    queryFn: async () => {
      if (!user) throw new Error('Not authenticated');

      try {
        const response = await apiClient.get<WorkoutEnvelope>(`/workouts/${id}`);
        return response.data.workoutLog;
      } catch (error) {
        if (isAxiosError(error) && error.response?.status === 404) {
          throw new Error('Workout not found');
        }
        throw new Error(extractErrorMessage(error, 'Failed to fetch workout'));
      }
    },
    enabled: !!user && !!id,
  });
};

/**
 * Update an in-progress workout with optimistic cache updates and serialized
 * per-workout PUT requests via `apiClient`.
 */
const updateQueues = new Map<string, Promise<unknown>>();
const pendingQueueCounts = new Map<string, number>();

export const useUpdateWorkout = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      updates,
      keepalive,
    }: {
      id: string;
      updates: WorkoutLogUpdatePayload;
      keepalive?: boolean;
    }) => {
      const send = async (): Promise<WorkoutLog> => {
        try {
          const response = await apiClient.put<WorkoutEnvelope>(
            `/workouts/${id}`,
            updates,
            keepalive
              ? {
                  adapter: 'fetch',
                  fetchOptions: { keepalive: true },
                }
              : undefined,
          );
          return response.data.workoutLog;
        } catch (error) {
          throw new Error(extractErrorMessage(error, 'Failed to update workout'));
        }
      };

      pendingQueueCounts.set(id, (pendingQueueCounts.get(id) ?? 0) + 1);
      const previous = updateQueues.get(id) ?? Promise.resolve();
      const next = previous.then(send, send).finally(() => {
        const remaining = (pendingQueueCounts.get(id) ?? 1) - 1;
        if (remaining <= 0) {
          pendingQueueCounts.delete(id);
        } else {
          pendingQueueCounts.set(id, remaining);
        }
      });
      // Swallow failures in the queue chain so one failed save cannot block later saves.
      updateQueues.set(
        id,
        next.then(
          () => undefined,
          () => undefined,
        ),
      );
      return next;
    },
    onMutate: async ({ id, updates }) => {
      await queryClient.cancelQueries({ queryKey: ['workout', id] });

      const previousWorkout = queryClient.getQueryData<WorkoutLog>(['workout', id]);
      queryClient.setQueryData<WorkoutLog>(['workout', id], (old) =>
        old ? mergeWorkoutUpdates(old, updates) : old,
      );

      const activeKeys = queryClient
        .getQueryCache()
        .findAll({ queryKey: ['activeWorkout'] })
        .filter((q) => (q.state.data as WorkoutLog | null)?._id === id)
        .map((q) => q.queryKey as readonly ['activeWorkout', string, number]);
      const previousActive = activeKeys.map((key) => queryClient.getQueryData<WorkoutLog | null>(key));
      for (const key of activeKeys) {
        queryClient.setQueryData<WorkoutLog | null>(key, (old) =>
          old ? mergeWorkoutUpdates(old, updates) : old,
        );
      }

      return { previousWorkout, activeKeys, previousActive };
    },
    onError: (_error, { id }, context) => {
      if (!context) return;
      queryClient.setQueryData(['workout', id], context.previousWorkout);
      context.activeKeys.forEach((key, i) =>
        queryClient.setQueryData(key, context.previousActive[i]),
      );
    },
    onSuccess: (updatedWorkout, { id }) => {
      if ((pendingQueueCounts.get(id) ?? 0) === 0) {
        queryClient.setQueryData(['workout', id], updatedWorkout);
        queryClient.setQueryData(
          ['activeWorkout', updatedWorkout.planId, updatedWorkout.dayIndex],
          updatedWorkout,
        );
      }
      void queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
    },
  });
};

/**
 * Mark workout as completed
 */
export const useCompleteWorkout = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      try {
        const response = await apiClient.post<WorkoutEnvelope>(`/workouts/${id}/complete`);
        return response.data.workoutLog;
      } catch (error) {
        throw new Error(extractErrorMessage(error, 'Failed to complete workout'));
      }
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(['workout', variables], data);
      queryClient.setQueryData(['activeWorkout', data.planId, data.dayIndex], null);
      void queryClient.invalidateQueries({ queryKey: ['workout', variables] });
      void queryClient.invalidateQueries({
        queryKey: ['activeWorkout', data.planId, data.dayIndex],
      });
      void queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
    },
  });
};

/**
 * Mark workout as abandoned
 */
export const useAbandonWorkout = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      try {
        const response = await apiClient.post<WorkoutEnvelope>(`/workouts/${id}/abandon`);
        return response.data.workoutLog;
      } catch (error) {
        throw new Error(extractErrorMessage(error, 'Failed to abandon workout'));
      }
    },
    onSuccess: (data, variables) => {
      queryClient.setQueryData(['workout', variables], data);
      queryClient.setQueryData(['activeWorkout', data.planId, data.dayIndex], null);
      void queryClient.invalidateQueries({ queryKey: ['workout', variables] });
      void queryClient.invalidateQueries({
        queryKey: ['activeWorkout', data.planId, data.dayIndex],
      });
      void queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
    },
  });
};

/**
 * Get workout history for the current user
 */
export const useWorkoutHistory = (limit: number = 20, offset: number = 0) => {
  const { user } = useAuth();

  return useQuery<WorkoutLog[]>({
    queryKey: ['workoutHistory', limit, offset],
    queryFn: async () => {
      if (!user) throw new Error('Not authenticated');

      try {
        const response = await apiClient.get<WorkoutHistoryEnvelope>(
          `/workouts?limit=${limit}&offset=${offset}`,
        );
        return response.data.workoutLogs;
      } catch (error) {
        throw new Error(extractErrorMessage(error, 'Failed to fetch workout history'));
      }
    },
    enabled: !!user,
  });
};
