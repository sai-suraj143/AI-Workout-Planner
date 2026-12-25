import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PlanServiceError, WorkoutPlanService } from './services/workoutPlan.service';
import { ProfileService } from './services/profileService';
import { WorkoutLog } from './models/WorkoutLog';
import { WorkoutPlan } from './models/WorkoutPlan';

const makePlan = () =>
  ({
    _id: '66a000000000000000000010',
    userId: '66a000000000000000000099',
    days: [
      {
        dayIndex: 0,
        dayName: 'monday',
        focus: 'Upper body',
        estimatedDuration: 45,
        restDay: false,
        exercises: [
          {
            name: 'Push-up',
            category: 'strength',
            equipment: 'bodyweight',
            sets: 3,
            reps: 10,
            instructions: 'Push from the floor.',
            restSeconds: 60,
          },
        ],
      },
    ],
  }) as any;

const runSubstituteWithEquipment = async (
  profileEquipment: string[],
  replacement: { name: string; equipment: string },
) => {
  const originalPlan = makePlan();
  const oldFindOne = WorkoutPlan.findOne;
  const oldFindOneAndUpdate = (WorkoutPlan as any).findOneAndUpdate;
  const oldLogFind = (WorkoutLog as any).find;
  const oldGetProfile = ProfileService.getProfileByUserId;

  try {
    (WorkoutPlan as any).findOne = async () => originalPlan;
    (WorkoutPlan as any).findOneAndUpdate = async () => ({
      ...originalPlan,
      days: [
        {
          ...originalPlan.days[0],
          exercises: [
            {
              name: replacement.name,
              category: 'strength',
              equipment: replacement.equipment,
              sets: 3,
              reps: 10,
              instructions: 'Perform safely.',
              restSeconds: 60,
              alternatives: [],
            },
          ],
        },
      ],
    });
    (WorkoutLog as any).find = async () => [];
    ProfileService.getProfileByUserId = async () =>
      ({
        goal: 'strength',
        experienceLevel: 'intermediate',
        trainingLocation: 'home',
        equipment: profileEquipment,
        availableDays: ['monday'],
        sessionDuration: 45,
        preferredActivities: [],
        excludedExercises: [],
        sport: 'none',
        sportName: '',
        additionalNotes: '',
      }) as any;

    const service = new WorkoutPlanService(async () => ({
      data: {
        exercise: {
          name: replacement.name,
          category: 'strength',
          equipment: replacement.equipment,
          sets: 3,
          reps: 10,
          instructions: 'Perform safely.',
          restSeconds: 60,
          alternatives: [],
        },
      },
      model: 'gemini-2.5-flash',
      durationMs: 50,
    }));

    return await service.substituteExerciseForUser(
      '66a000000000000000000099',
      '66a000000000000000000010',
      0,
      0,
      { reason: 'equipment_unavailable' },
    );
  } finally {
    (WorkoutPlan as any).findOne = oldFindOne;
    (WorkoutPlan as any).findOneAndUpdate = oldFindOneAndUpdate;
    (WorkoutLog as any).find = oldLogFind;
    ProfileService.getProfileByUserId = oldGetProfile;
  }
};

describe('enforceExerciseConstraints for home equipment', () => {
  it('allows dumbbells, kettlebells, and pull_up_bar at home when present in profile.equipment', async () => {
    const profileEquipment = ['bodyweight', 'dumbbells', 'kettlebells', 'pull_up_bar'];

    const dbResult = await runSubstituteWithEquipment(profileEquipment, {
      name: 'Dumbbell Floor Press',
      equipment: 'dumbbells',
    });
    assert.equal(dbResult.exercise.name, 'Dumbbell Floor Press');

    const kbResult = await runSubstituteWithEquipment(profileEquipment, {
      name: 'Kettlebell Goblet Squat',
      equipment: 'kettlebells',
    });
    assert.equal(kbResult.exercise.name, 'Kettlebell Goblet Squat');

    const barResult = await runSubstituteWithEquipment(profileEquipment, {
      name: 'Doorway Pull-Up',
      equipment: 'pull_up_bar',
    });
    assert.equal(barResult.exercise.name, 'Doorway Pull-Up');
  });

  it('still rejects home equipment missing from profile.equipment and rejects barbell at home', async () => {
    await assert.rejects(
      () =>
        runSubstituteWithEquipment(['bodyweight'], {
          name: 'Dumbbell Floor Press',
          equipment: 'dumbbells',
        }),
      (err) => err instanceof PlanServiceError && err.code === 'equipment_unavailable',
    );

    await assert.rejects(
      () =>
        runSubstituteWithEquipment(['bodyweight', 'barbell'], {
          name: 'Barbell Bench Press',
          equipment: 'barbell',
        }),
      (err) => err instanceof PlanServiceError && err.code === 'training_location_mismatch',
    );
  });
});
