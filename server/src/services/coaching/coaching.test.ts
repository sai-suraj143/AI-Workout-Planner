import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  COACHING_RULE_VERSION,
  detectPlateau,
  estimateOneRepMax,
  recommendNextTarget,
  type CoachingSessionInput,
} from './index';

const daysAgo = (days: number): Date => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

const makeSession = (
  daysBefore: number,
  sets: CoachingSessionInput['sets'],
  overrides: Partial<Pick<CoachingSessionInput, 'painReported' | 'skipped' | 'skipReason'>> = {},
): CoachingSessionInput => ({
  workoutDate: daysAgo(daysBefore),
  sets,
  ...overrides,
});

describe('estimateOneRepMax', () => {
  it('calculates Epley 1RM for valid sets of 1 to 10 reps', () => {
    const oneRep = estimateOneRepMax(100, 1);
    assert.ok(oneRep);
    assert.equal(oneRep.valueKg, 103.33);
    assert.equal(oneRep.formula, 'epley');
    assert.equal(oneRep.isEstimate, true);

    const tenReps = estimateOneRepMax(60, 10);
    assert.ok(tenReps);
    assert.equal(tenReps.valueKg, 80);
  });

  it('returns null above 10 reps, below 1 rep, non-integer reps, or missing/zero weight', () => {
    assert.equal(estimateOneRepMax(60, 11), null);
    assert.equal(estimateOneRepMax(60, 0), null);
    assert.equal(estimateOneRepMax(60, 5.5), null);
    assert.equal(estimateOneRepMax(0, 5), null);
    assert.equal(estimateOneRepMax(undefined, 5), null);
    assert.equal(estimateOneRepMax(60, undefined), null);
  });
});

describe('detectPlateau', () => {
  it('returns false when fewer than 6 qualifying sessions exist', () => {
    const sessions = [0, 7, 14, 21, 28].map((d) =>
      makeSession(d, [{ setNumber: 1, weightKg: 60, actualReps: 8, completed: true }]),
    );
    const result = detectPlateau(sessions);
    assert.equal(result.isPlateau, false);
    assert.equal(result.sessionCount, 5);
  });

  it('returns false when 6 sessions span fewer than 21 days (3 weeks)', () => {
    const sessions = [0, 3, 6, 9, 12, 15].map((d) =>
      makeSession(d, [{ setNumber: 1, weightKg: 60, actualReps: 8, completed: true }]),
    );
    const result = detectPlateau(sessions);
    assert.equal(result.isPlateau, false);
    assert.equal(result.sessionCount, 6);
    assert.ok(result.spanDays < 21);
  });

  it('detects a plateau when gain is under 0.5% per week over >= 6 sessions and >= 3 weeks', () => {
    const sessions = [28, 23, 18, 12, 6, 1].map((d) =>
      makeSession(d, [{ setNumber: 1, weightKg: 100, actualReps: 5, completed: true }]),
    );
    const result = detectPlateau(sessions);
    assert.equal(result.isPlateau, true);
    assert.equal(result.weeklyGainPercent, 0);
    assert.match(result.reason, /Plateau detected/);
  });

  it('reports progressing when estimated strength rises at least 0.5% per week', () => {
    const weights = [100, 100, 102.5, 102.5, 105, 107.5];
    const days = [28, 23, 18, 12, 6, 1];
    const sessions = days.map((d, i) =>
      makeSession(d, [{ setNumber: 1, weightKg: weights[i], actualReps: 5, completed: true }]),
    );
    const result = detectPlateau(sessions);
    assert.equal(result.isPlateau, false);
    assert.ok(result.weeklyGainPercent !== null && result.weeklyGainPercent >= 0.5);
    assert.match(result.reason, /Progressing/);
  });
});

describe('recommendNextTarget', () => {
  it('returns no weight when there is no history', () => {
    const rec = recommendNextTarget(
      {
        exerciseKey: 'Barbell_Bench_Press',
        exerciseName: 'Bench Press',
        equipment: 'Barbell',
        plannedSets: 3,
        plannedReps: 8,
      },
      [],
    );
    assert.equal(rec.action, 'no_history');
    assert.equal(rec.ruleVersion, COACHING_RULE_VERSION);
    assert.equal(rec.target.targetWeightKg, undefined);
    assert.equal(rec.target.repRangeMin, 8);
    assert.equal(rec.target.repRangeMax, 10);
    assert.match(rec.reason, /No previous completed sessions/);
  });

  it('increases load when every planned set reaches top of rep range at RPE <= 8', () => {
    const rec = recommendNextTarget(
      {
        exerciseKey: 'Barbell_Bench_Press',
        exerciseName: 'Bench Press',
        equipment: 'Barbell',
        plannedSets: 3,
        plannedReps: 8,
      },
      [
        makeSession(2, [
          { setNumber: 1, weightKg: 60, actualReps: 10, rpe: 7.5, completed: true },
          { setNumber: 2, weightKg: 60, actualReps: 10, rpe: 8, completed: true },
          { setNumber: 3, weightKg: 60, actualReps: 10, rpe: 8, completed: true },
        ]),
      ],
    );
    assert.equal(rec.action, 'increase_load');
    assert.equal(rec.target.targetWeightKg, 62.5);
    assert.equal(rec.target.targetReps, 8);
    assert.equal(rec.estimatedOneRepMaxKg, 80);
    assert.equal(rec.isOneRepMaxEstimate, true);
  });

  it('holds when all sets hit top of range but RPE is missing', () => {
    const rec = recommendNextTarget(
      {
        exerciseName: 'Bench Press',
        equipment: 'Barbell',
        plannedSets: 3,
        plannedReps: 8,
      },
      [
        makeSession(2, [
          { setNumber: 1, weightKg: 60, actualReps: 10, rpe: 8, completed: true },
          { setNumber: 2, weightKg: 60, actualReps: 10, completed: true },
          { setNumber: 3, weightKg: 60, actualReps: 10, rpe: 7.5, completed: true },
        ]),
      ],
    );
    assert.equal(rec.action, 'hold');
    assert.equal(rec.target.targetWeightKg, 60);
    assert.match(rec.reason, /RPE.*not recorded/);
  });

  it('holds when all sets hit top of range but RPE is above 8', () => {
    const rec = recommendNextTarget(
      {
        exerciseName: 'Bench Press',
        equipment: 'Barbell',
        plannedSets: 3,
        plannedReps: 8,
      },
      [
        makeSession(2, [
          { setNumber: 1, weightKg: 60, actualReps: 10, rpe: 8, completed: true },
          { setNumber: 2, weightKg: 60, actualReps: 10, rpe: 9, completed: true },
          { setNumber: 3, weightKg: 60, actualReps: 10, rpe: 8.5, completed: true },
        ]),
      ],
    );
    assert.equal(rec.action, 'hold');
    assert.equal(rec.target.targetWeightKg, 60);
    assert.match(rec.reason, /above 8/);
  });

  it('requires 2 extra reps on large dumbbell steps (>10% of load) before stepping up', () => {
    // 10 kg dumbbell with 2 kg step => 20% (> 10%), so plannedReps=8 -> top=10 -> need 12 reps!
    const holdAtTen = recommendNextTarget(
      {
        exerciseName: 'Dumbbell Curl',
        equipment: 'Dumbbells',
        plannedSets: 2,
        plannedReps: 8,
      },
      [
        makeSession(2, [
          { setNumber: 1, weightKg: 10, actualReps: 10, rpe: 7.5, completed: true },
          { setNumber: 2, weightKg: 10, actualReps: 10, rpe: 8, completed: true },
        ]),
      ],
    );
    assert.equal(holdAtTen.action, 'hold');
    assert.equal(holdAtTen.target.targetWeightKg, 10);
    assert.equal(holdAtTen.target.requiredRepsForStepUp, 12);
    assert.match(holdAtTen.reason, /12 reps/);

    // Now hit 12 reps on every set at RPE <= 8 -> step up to 12 kg
    const stepUpAtTwelve = recommendNextTarget(
      {
        exerciseName: 'Dumbbell Curl',
        equipment: 'Dumbbells',
        plannedSets: 2,
        plannedReps: 8,
      },
      [
        makeSession(2, [
          { setNumber: 1, weightKg: 10, actualReps: 12, rpe: 8, completed: true },
          { setNumber: 2, weightKg: 10, actualReps: 12, rpe: 8, completed: true },
        ]),
      ],
    );
    assert.equal(stepUpAtTwelve.action, 'increase_load');
    assert.equal(stepUpAtTwelve.target.targetWeightKg, 12);
    assert.match(stepUpAtTwelve.reason, /extra 2 reps/);
  });

  it('holds when performance is in between bottom and top of range', () => {
    const rec = recommendNextTarget(
      {
        exerciseName: 'Squat',
        equipment: 'Barbell',
        plannedSets: 3,
        plannedReps: 8,
      },
      [
        makeSession(2, [
          { setNumber: 1, weightKg: 80, actualReps: 9, rpe: 8, completed: true },
          { setNumber: 2, weightKg: 80, actualReps: 8, rpe: 8, completed: true },
          { setNumber: 3, weightKg: 80, actualReps: 8, rpe: 8, completed: true },
        ]),
      ],
    );
    assert.equal(rec.action, 'hold');
    assert.equal(rec.target.targetWeightKg, 80);
    assert.equal(rec.target.targetReps, 10);
  });

  it('reduces load by 5 to 10% after 2 consecutive sessions below rep range bottom', () => {
    const rec = recommendNextTarget(
      {
        exerciseName: 'Bench Press',
        equipment: 'Barbell',
        plannedSets: 3,
        plannedReps: 8,
      },
      [
        makeSession(2, [
          { setNumber: 1, weightKg: 100, actualReps: 7, rpe: 9, completed: true },
          { setNumber: 2, weightKg: 100, actualReps: 6, rpe: 9.5, completed: true },
        ]),
        makeSession(5, [
          { setNumber: 1, weightKg: 100, actualReps: 7, rpe: 9, completed: true },
          { setNumber: 2, weightKg: 100, actualReps: 7, rpe: 9, completed: true },
        ]),
      ],
    );
    assert.equal(rec.action, 'reduce_load');
    assert.ok(
      rec.target.targetWeightKg !== undefined &&
        rec.target.targetWeightKg >= 90 &&
        rec.target.targetWeightKg <= 95,
    );
    assert.match(rec.reason, /2 sessions running/);
  });

  it('stops progression and advises seeing a professional when pain is reported', () => {
    const rec = recommendNextTarget(
      {
        exerciseName: 'Shoulder Press',
        equipment: 'Dumbbells',
        plannedSets: 3,
        plannedReps: 8,
      },
      [
        makeSession(
          1,
          [{ setNumber: 1, weightKg: 20, actualReps: 10, rpe: 7, completed: true }],
          { painReported: true },
        ),
      ],
    );
    assert.equal(rec.action, 'pain_stop');
    assert.equal(rec.target.targetWeightKg, undefined);
    assert.match(rec.reason, /stop/i);
    assert.match(rec.reason, /qualified professional/i);
  });

  it('returns timed_exercise with no weight for duration-based exercises, and still respects pain', () => {
    const normal = recommendNextTarget(
      {
        exerciseName: 'Plank',
        equipment: 'No equipment',
        plannedDurationSeconds: 60,
      },
      [
        makeSession(2, [
          { setNumber: 1, durationSeconds: 60, rpe: 7, completed: true },
        ]),
      ],
    );
    assert.equal(normal.action, 'timed_exercise');
    assert.equal(normal.target.targetWeightKg, undefined);
    assert.equal(normal.target.targetDurationSeconds, 60);

    const painful = recommendNextTarget(
      {
        exerciseName: 'Plank',
        equipment: 'No equipment',
        plannedDurationSeconds: 60,
      },
      [
        makeSession(
          1,
          [{ setNumber: 1, durationSeconds: 30, completed: true }],
          { skipReason: 'pain' },
        ),
      ],
    );
    assert.equal(painful.action, 'pain_stop');
    assert.equal(painful.target.targetWeightKg, undefined);
  });
});
