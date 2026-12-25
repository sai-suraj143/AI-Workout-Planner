import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  countCompletedSets,
  findPreviousExerciseLog,
  getSetSuggestion,
  mergeWorkoutUpdates,
  parseOptionalDecimal,
  parseOptionalInteger,
} from './workoutSetHelpers.ts';
import type { WorkoutLog } from '../types/workoutLog.ts';

describe('workoutSetHelpers', () => {
  it('allows empty fields without turning empty into 0', () => {
    assert.equal(parseOptionalDecimal(''), undefined);
    assert.equal(parseOptionalDecimal('   '), undefined);
    assert.equal(parseOptionalInteger(''), undefined);
    assert.equal(parseOptionalDecimal('0'), 0);
    assert.equal(parseOptionalInteger('0'), 0);
    assert.equal(parseOptionalDecimal('62.5'), 62.5);
    assert.equal(parseOptionalDecimal('62,5'), 62.5);
  });

  it('counts a set only when marked done', () => {
    assert.equal(
      countCompletedSets([
        { setNumber: 1, weightKg: 60, actualReps: 8, completed: false },
        { setNumber: 2, weightKg: 60, actualReps: 8, completed: false },
      ]),
      0,
    );
    assert.equal(
      countCompletedSets([
        { setNumber: 1, weightKg: 60, actualReps: 8, completed: true },
        { setNumber: 2, weightKg: 60, actualReps: 8, completed: false },
      ]),
      1,
    );
  });

  it('pre-fills suggestions from the most recent completed session for the same exercise', () => {
    const history: WorkoutLog[] = [
      {
        _id: 'w-in-progress',
        userId: 'u1',
        planId: 'p1',
        planDayId: 'd1',
        dayIndex: 0,
        workoutDate: '2026-12-25T10:00:00Z',
        dayName: 'monday',
        focus: 'Upper',
        plannedDuration: 45,
        actualDuration: 0,
        status: 'in_progress',
        startedAt: '2026-12-25T10:00:00Z',
        createdAt: '2026-12-25T10:00:00Z',
        updatedAt: '2026-12-25T10:00:00Z',
        exercises: [
          {
            _id: 'e-cur',
            exerciseId: 'ex-bench',
            exerciseKey: 'lib_bench',
            exerciseName: 'Bench Press',
            completed: false,
            skipped: false,
            sets: [{ setNumber: 1, weightKg: 999, actualReps: 99, completed: true }],
          },
        ],
      },
      {
        _id: 'w-prev',
        userId: 'u1',
        planId: 'p1',
        planDayId: 'd1',
        dayIndex: 0,
        workoutDate: '2026-12-20T10:00:00Z',
        dayName: 'monday',
        focus: 'Upper',
        plannedDuration: 45,
        actualDuration: 42,
        status: 'completed',
        startedAt: '2026-12-20T10:00:00Z',
        completedAt: '2026-12-20T10:42:00Z',
        createdAt: '2026-12-20T10:00:00Z',
        updatedAt: '2026-12-20T10:42:00Z',
        exercises: [
          {
            _id: 'e-prev',
            exerciseId: 'ex-bench',
            exerciseKey: 'lib_bench',
            exerciseName: 'Bench Press',
            completed: true,
            skipped: false,
            sets: [
              { setNumber: 1, weightKg: 60, actualReps: 8, rpe: 8, completed: true },
              { setNumber: 2, weightKg: 62.5, actualReps: 7, rpe: 8.5, completed: true },
            ],
          },
        ],
      },
    ];

    const prev = findPreviousExerciseLog(history, 'w-in-progress', {
      _id: 'e-cur',
      exerciseId: '',
      exerciseKey: 'lib_bench',
      exerciseName: 'Bench Press',
      completed: false,
      skipped: false,
    });

    assert.ok(prev);
    assert.deepEqual(getSetSuggestion(prev, 1), { weightKg: 60, actualReps: 8, rpe: 8 });
    assert.deepEqual(getSetSuggestion(prev, 2), { weightKg: 62.5, actualReps: 7, rpe: 8.5 });
  });

  it('optimistically merges partial exercise patches without dropping other exercises', () => {
    const base: WorkoutLog = {
      _id: 'w1',
      userId: 'u1',
      planId: 'p1',
      planDayId: 'd1',
      dayIndex: 0,
      workoutDate: '2026-12-25T10:00:00Z',
      dayName: 'monday',
      focus: 'Upper',
      plannedDuration: 45,
      actualDuration: 0,
      status: 'in_progress',
      startedAt: '2026-12-25T10:00:00Z',
      createdAt: '2026-12-25T10:00:00Z',
      updatedAt: '2026-12-25T10:00:00Z',
      exercises: [
        {
          _id: 'ex1',
          exerciseId: '1',
          exerciseName: 'Bench Press',
          plannedSets: 2,
          plannedReps: 8,
          actualSets: 0,
          actualReps: 0,
          completed: false,
          skipped: false,
          sets: [
            { setNumber: 1, targetReps: 8, completed: false },
            { setNumber: 2, targetReps: 8, completed: false },
          ],
        },
        {
          _id: 'ex2',
          exerciseId: '2',
          exerciseName: 'Plank',
          plannedDuration: 60,
          completed: false,
          skipped: false,
          sets: [],
        },
      ],
    };

    const merged = mergeWorkoutUpdates(base, {
      exercises: [
        {
          _id: 'ex1',
          sets: [
            { setNumber: 1, targetReps: 8, weightKg: 60, actualReps: 8, completed: true },
            { setNumber: 2, targetReps: 8, weightKg: 60, actualReps: 6, completed: false },
          ],
        },
      ],
    });

    assert.equal(merged.exercises.length, 2);
    assert.equal(merged.exercises[1].exerciseName, 'Plank');
    assert.equal(merged.exercises[0].actualSets, 1);
    assert.equal(merged.exercises[0].actualReps, 8);
  });
});
