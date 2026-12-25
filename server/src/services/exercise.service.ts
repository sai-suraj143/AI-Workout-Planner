import { Exercise, type IExerciseCatalog } from '../models/Exercise';
import type { ListExercisesQuery } from '../validators/exerciseValidators';

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface ListExercisesResult {
  exercises: IExerciseCatalog[];
  total: number;
  limit: number;
  offset: number;
}

export class ExerciseService {
  async listExercises(query: ListExercisesQuery): Promise<ListExercisesResult> {
    const filter: Record<string, unknown> = {};

    if (query.q) {
      const pattern = new RegExp(escapeRegex(query.q), 'i');
      filter.$or = [
        { name: pattern },
        { aliases: pattern },
        { key: pattern },
        { primaryMuscles: pattern },
      ];
    }

    if (query.equipment) {
      filter.equipment = new RegExp(`^${escapeRegex(query.equipment)}$`, 'i');
    }

    if (query.level) {
      filter.level = new RegExp(`^${escapeRegex(query.level)}$`, 'i');
    }

    if (query.category) {
      filter.category = new RegExp(`^${escapeRegex(query.category)}$`, 'i');
    }

    if (query.force) {
      filter.force = new RegExp(`^${escapeRegex(query.force)}$`, 'i');
    }

    if (query.mechanic) {
      filter.mechanic = new RegExp(`^${escapeRegex(query.mechanic)}$`, 'i');
    }

    if (query.muscle) {
      const musclePattern = new RegExp(`^${escapeRegex(query.muscle)}$`, 'i');
      const muscleCondition = {
        $or: [{ primaryMuscles: musclePattern }, { secondaryMuscles: musclePattern }],
      };
      if (filter.$or) {
        filter.$and = [{ $or: filter.$or as unknown[] }, muscleCondition];
        delete filter.$or;
      } else {
        Object.assign(filter, muscleCondition);
      }
    }

    if (query.reviewed !== undefined) {
      filter.reviewed = query.reviewed;
    }

    const [exercises, total] = await Promise.all([
      Exercise.find(filter)
        .sort({ name: 1 })
        .skip(query.offset)
        .limit(query.limit)
        .select('-__v')
        .lean<IExerciseCatalog[]>()
        .exec(),
      Exercise.countDocuments(filter),
    ]);

    return {
      exercises,
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }
}

export const exerciseService = new ExerciseService();
