import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-jwt-secret';
process.env.NODE_ENV = 'test';

import app from './app';
import { PRIVACY_NOTICE_VERSION } from './config/privacy';
import { User } from './models/User';
import { WorkoutPlan } from './models/WorkoutPlan';
import { WorkoutLog } from './models/WorkoutLog';
import { getSummary } from './services/analyticsService';

let mongoServer: MongoMemoryServer;
let ipCounter = 1;

const nextTestIp = () => `203.0.113.${ipCounter++}`;

const registerAndGetAgent = async (email: string) => {
  const agent = request.agent(app);
  const ip = nextTestIp();
  const res = await agent
    .post('/api/auth/register')
    .set('X-Forwarded-For', ip)
    .send({
      name: 'V2 Tester',
      email,
      password: 'Password123!',
      ageConfirmed: true,
      privacyNoticeAccepted: true,
      privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
    });
  assert.equal(res.status, 201);
  return { agent, userId: res.body.user.id as string, ip };
};

const createTwoExercisePlan = async (userId: string) => {
  return WorkoutPlan.create({
    userId: new mongoose.Types.ObjectId(userId),
    title: 'V2 Test Plan',
    summary: 'Two-exercise plan for v2 tests',
    goal: 'strength',
    experienceLevel: 'intermediate',
    totalWeeks: 1,
    weekNumber: 1,
    status: 'generated',
    aiMetadata: {
      model: 'test-model',
      promptVersion: 'v1',
    },
    days: [
      {
        dayIndex: 0,
        dayName: 'monday',
        focus: 'Upper & Core',
        estimatedDuration: 45,
        restDay: false,
        exercises: [
          {
            exerciseId: 'lib_bench_press',
            name: 'Bench Press',
            category: 'strength',
            equipment: 'barbell',
            sets: 3,
            reps: 8,
            restSeconds: 90,
            instructions: 'Press with control.',
          },
          {
            name: 'Plank',
            category: 'core',
            equipment: 'bodyweight',
            durationSeconds: 60,
            restSeconds: 45,
            instructions: 'Hold a straight line.',
          },
        ],
      },
    ],
  });
};

describe('WorkoutLog schemaVersion 2, validation, and analytics', () => {
  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await WorkoutLog.syncIndexes();
  });

  after(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      WorkoutPlan.deleteMany({}),
      WorkoutLog.deleteMany({}),
    ]);
  });

  it('pre-creates one set per planned set with targets and completed=false on start', async () => {
    const { agent, userId, ip } = await registerAndGetAgent('start-v2@example.com');
    const plan = await createTwoExercisePlan(userId);

    const res = await agent
      .post('/api/workouts/start')
      .set('X-Forwarded-For', ip)
      .send({ planId: plan._id.toString(), dayIndex: 0 });

    assert.equal(res.status, 201);
    const log = res.body.workoutLog;
    assert.equal(log.schemaVersion, 2);
    assert.equal(log.exercises.length, 2);

    const bench = log.exercises[0];
    assert.equal(bench.exerciseKey, 'lib_bench_press');
    assert.equal(bench.sets.length, 3);
    assert.deepEqual(
      bench.sets.map((s: { setNumber: number; targetReps?: number; completed: boolean }) => ({
        setNumber: s.setNumber,
        targetReps: s.targetReps,
        completed: s.completed,
      })),
      [
        { setNumber: 1, targetReps: 8, completed: false },
        { setNumber: 2, targetReps: 8, completed: false },
        { setNumber: 3, targetReps: 8, completed: false },
      ]
    );

    const plank = log.exercises[1];
    assert.equal(plank.sets.length, 0);
  });

  it('handles new v2 partial payloads, matches by _id, ignores names/planned values, and derives actualSets/actualReps', async () => {
    const { agent, userId, ip } = await registerAndGetAgent('new-payload@example.com');
    const plan = await createTwoExercisePlan(userId);

    const startRes = await agent
      .post('/api/workouts/start')
      .set('X-Forwarded-For', ip)
      .send({ planId: plan._id.toString(), dayIndex: 0 });
    assert.equal(startRes.status, 201);

    const workoutId = startRes.body.workoutLog._id;
    const benchId = startRes.body.workoutLog.exercises[0]._id;
    const plankId = startRes.body.workoutLog.exercises[1]._id;

    // Partial payload updating only bench press, trying to spoof name/planned/summary fields
    const updateRes = await agent
      .put(`/api/workouts/${workoutId}`)
      .set('X-Forwarded-For', ip)
      .send({
        exercises: [
          {
            _id: benchId,
            exerciseId: 'spoofed-id',
            exerciseKey: 'spoofed-key',
            exerciseName: 'Spoofed Exercise Name',
            plannedSets: 99,
            plannedReps: 99,
            actualSets: 99,
            actualReps: 99,
            completed: false,
            skipped: false,
            painReported: true,
            notes: 'Left shoulder felt tight',
            sets: [
              { setNumber: 1, actualReps: 8, weightKg: 60, rpe: 7.5, completed: true },
              { setNumber: 2, actualReps: 6, weightKg: 62.5, rpe: 9, completed: true },
              { setNumber: 3, actualReps: 0, weightKg: 62.5, completed: false },
            ],
          },
        ],
      });

    assert.equal(updateRes.status, 200);
    const updated = updateRes.body.workoutLog;

    // Never adds or removes exercises from a partial payload
    assert.equal(updated.exercises.length, 2);
    assert.equal(updated.exercises[1]._id, plankId);
    assert.equal(updated.exercises[1].exerciseName, 'Plank');

    const updatedBench = updated.exercises[0];
    // Ignores client names & planned values
    assert.equal(updatedBench.exerciseName, 'Bench Press');
    assert.equal(updatedBench.exerciseId, 'lib_bench_press');
    assert.equal(updatedBench.exerciseKey, 'lib_bench_press');
    assert.equal(updatedBench.plannedSets, 3);
    assert.equal(updatedBench.plannedReps, 8);

    // Derives actualSets and actualReps from completed sets
    assert.equal(updatedBench.actualSets, 2);
    assert.equal(updatedBench.actualReps, 6);
    assert.equal(updatedBench.painReported, true);
    assert.equal(updatedBench.notes, 'Left shoulder felt tight');
    assert.equal(updatedBench.sets.length, 3);
    assert.equal(updatedBench.sets[0].weightKg, 60);
    assert.equal(updatedBench.sets[0].rpe, 7.5);
    assert.ok(updatedBench.sets[0].loggedAt);
    assert.equal(updatedBench.sets[2].loggedAt, undefined);

    // Update second exercise with skipReason
    const skipRes = await agent
      .put(`/api/workouts/${workoutId}`)
      .set('X-Forwarded-For', ip)
      .send({
        exercises: [
          {
            _id: plankId,
            skipped: true,
            completed: false,
            skipReason: 'pain',
            painReported: true,
          },
        ],
      });

    assert.equal(skipRes.status, 200);
    assert.equal(skipRes.body.workoutLog.exercises[1].skipped, true);
    assert.equal(skipRes.body.workoutLog.exercises[1].skipReason, 'pain');
    assert.equal(skipRes.body.workoutLog.exercises[1].painReported, true);
    // First exercise remained intact
    assert.equal(skipRes.body.workoutLog.exercises[0].actualSets, 2);
  });

  it('keeps accepting legacy actualSets, actualReps, and actualDuration when sets is absent', async () => {
    const { agent, userId, ip } = await registerAndGetAgent('legacy-payload@example.com');
    const plan = await createTwoExercisePlan(userId);

    const startRes = await agent
      .post('/api/workouts/start')
      .set('X-Forwarded-For', ip)
      .send({ planId: plan._id.toString(), dayIndex: 0 });
    assert.equal(startRes.status, 201);

    const workoutId = startRes.body.workoutLog._id;
    const benchId = startRes.body.workoutLog.exercises[0]._id;
    const plankId = startRes.body.workoutLog.exercises[1]._id;

    const legacyRes = await agent
      .put(`/api/workouts/${workoutId}`)
      .set('X-Forwarded-For', ip)
      .send({
        exercises: [
          {
            _id: benchId,
            exerciseId: 'ignored',
            exerciseName: 'Ignored Legacy Name',
            plannedSets: 99,
            plannedReps: 99,
            actualSets: 3,
            actualReps: 10,
            completed: true,
            skipped: false,
          },
          {
            _id: plankId,
            actualDuration: 55,
            completed: true,
            skipped: false,
          },
        ],
      });

    assert.equal(legacyRes.status, 200);
    assert.equal(legacyRes.body.workoutLog.exercises[0].exerciseName, 'Bench Press');
    assert.equal(legacyRes.body.workoutLog.exercises[0].plannedSets, 3);
    assert.equal(legacyRes.body.workoutLog.exercises[0].actualSets, 3);
    assert.equal(legacyRes.body.workoutLog.exercises[0].actualReps, 10);
    assert.equal(legacyRes.body.workoutLog.exercises[1].actualDuration, 55);
  });

  it('reads and aggregates old v1 MongoDB documents alongside v2 documents', async () => {
    const { agent, userId, ip } = await registerAndGetAgent('old-docs@example.com');
    const userObjId = new mongoose.Types.ObjectId(userId);
    const plan = await createTwoExercisePlan(userId);
    const oldExerciseId = new mongoose.Types.ObjectId();

    // Insert an old v1 document directly in MongoDB (no schemaVersion, no sets, no exerciseKey)
    const inserted = await WorkoutLog.collection.insertOne({
      userId: userObjId,
      planId: plan._id,
      planDayId: `${plan._id.toString()}-day0`,
      dayIndex: 0,
      workoutDate: new Date(),
      dayName: 'monday',
      focus: 'Legacy Upper',
      plannedDuration: 45,
      actualDuration: 40,
      status: 'completed',
      exercises: [
        {
          _id: oldExerciseId,
          exerciseId: '',
          exerciseName: 'Legacy Push-Up',
          plannedSets: 3,
          plannedReps: 12,
          actualSets: 3,
          actualReps: 11,
          actualDuration: 0,
          completed: true,
          skipped: false,
        },
      ],
      startedAt: new Date(Date.now() - 40 * 60000),
      completedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Insert a v2 document with sets only (no derived actualSets/actualReps) to verify analytics fallback
    await WorkoutLog.collection.insertOne({
      schemaVersion: 2,
      userId: userObjId,
      planId: plan._id,
      planDayId: `${plan._id.toString()}-day0`,
      dayIndex: 0,
      workoutDate: new Date(),
      dayName: 'tuesday',
      focus: 'V2 Sets Only',
      plannedDuration: 30,
      actualDuration: 30,
      status: 'completed',
      exercises: [
        {
          _id: new mongoose.Types.ObjectId(),
          exerciseId: '',
          exerciseKey: 'lib_row',
          exerciseName: 'V2 Barbell Row',
          plannedSets: 3,
          plannedReps: 8,
          sets: [
            { setNumber: 1, targetReps: 8, actualReps: 8, weightKg: 50, completed: true },
            { setNumber: 2, targetReps: 8, actualReps: 7, weightKg: 50, completed: true },
            { setNumber: 3, targetReps: 8, actualReps: 0, weightKg: 50, completed: false },
          ],
          completed: true,
          skipped: false,
        },
      ],
      startedAt: new Date(Date.now() - 30 * 60000),
      completedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const getRes = await agent
      .get(`/api/workouts/${inserted.insertedId.toString()}`)
      .set('X-Forwarded-For', ip);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.workoutLog.exercises[0].exerciseName, 'Legacy Push-Up');

    const historyRes = await agent
      .get('/api/workouts')
      .set('X-Forwarded-For', ip);
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.body.workoutLogs.length, 2);

    const summary = await getSummary(userId, '30d', new Date(Date.now() - 30 * 86400000));
    assert.equal(summary.completedWorkouts, 2);

    const legacyPerf = summary.exercisePerformance.find((e) => e.exerciseName === 'Legacy Push-Up');
    assert.ok(legacyPerf);
    assert.equal(legacyPerf.actualSets, 3);
    assert.equal(legacyPerf.actualReps, 11);

    const v2Perf = summary.exercisePerformance.find((e) => e.exerciseName === 'V2 Barbell Row');
    assert.ok(v2Perf);
    assert.equal(v2Perf.actualSets, 2);
    assert.equal(v2Perf.actualReps, 7);
  });

  it('rejects out-of-bounds set fields, invalid skipReason, and duplicate setNumbers using error.issues', async () => {
    const { agent, userId, ip } = await registerAndGetAgent('bounds@example.com');
    const plan = await createTwoExercisePlan(userId);

    const startRes = await agent
      .post('/api/workouts/start')
      .set('X-Forwarded-For', ip)
      .send({ planId: plan._id.toString(), dayIndex: 0 });
    const workoutId = startRes.body.workoutLog._id;
    const benchId = startRes.body.workoutLog.exercises[0]._id;

    const invalidPayloads = [
      { exercises: [{ _id: benchId, sets: [{ setNumber: 0, completed: true }] }] },
      { exercises: [{ _id: benchId, sets: [{ setNumber: 21, completed: true }] }] },
      { exercises: [{ _id: benchId, sets: [{ setNumber: 1, actualReps: -1, completed: true }] }] },
      { exercises: [{ _id: benchId, sets: [{ setNumber: 1, actualReps: 101, completed: true }] }] },
      { exercises: [{ _id: benchId, sets: [{ setNumber: 1, weightKg: -1, completed: true }] }] },
      { exercises: [{ _id: benchId, sets: [{ setNumber: 1, weightKg: 501, completed: true }] }] },
      { exercises: [{ _id: benchId, sets: [{ setNumber: 1, durationSeconds: -1, completed: true }] }] },
      { exercises: [{ _id: benchId, sets: [{ setNumber: 1, durationSeconds: 7201, completed: true }] }] },
      { exercises: [{ _id: benchId, sets: [{ setNumber: 1, rpe: 0.5, completed: true }] }] },
      { exercises: [{ _id: benchId, sets: [{ setNumber: 1, rpe: 10.5, completed: true }] }] },
      { exercises: [{ _id: benchId, sets: [{ setNumber: 1, rpe: 7.3, completed: true }] }] },
      {
        exercises: [
          {
            _id: benchId,
            sets: [
              { setNumber: 1, completed: true },
              { setNumber: 1, completed: false },
            ],
          },
        ],
      },
      { exercises: [{ _id: benchId, skipReason: 'bored' }] },
    ];

    for (const payload of invalidPayloads) {
      const res = await agent
        .put(`/api/workouts/${workoutId}`)
        .set('X-Forwarded-For', ip)
        .send(payload);
      assert.equal(res.status, 400);
      assert.equal(res.body.success, false);
      assert.ok(Array.isArray(res.body.errors));
      assert.ok(res.body.errors.length > 0);
    }
  });

  it('rejects unknown exercise ids with 400 without adding or removing exercises', async () => {
    const { agent, userId, ip } = await registerAndGetAgent('unknown-ex@example.com');
    const plan = await createTwoExercisePlan(userId);

    const startRes = await agent
      .post('/api/workouts/start')
      .set('X-Forwarded-For', ip)
      .send({ planId: plan._id.toString(), dayIndex: 0 });
    const workoutId = startRes.body.workoutLog._id;
    const unknownId = new mongoose.Types.ObjectId().toString();

    const res = await agent
      .put(`/api/workouts/${workoutId}`)
      .set('X-Forwarded-For', ip)
      .send({
        exercises: [
          {
            _id: unknownId,
            completed: true,
            sets: [{ setNumber: 1, actualReps: 10, completed: true }],
          },
        ],
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.equal(res.body.code, 'unknown_exercise');

    const checkRes = await agent
      .get(`/api/workouts/${workoutId}`)
      .set('X-Forwarded-For', ip);
    assert.equal(checkRes.status, 200);
    assert.equal(checkRes.body.workoutLog.exercises.length, 2);
  });

  it('reload mid-workout keeps every set and keeps empty fields unset', async () => {
    const { agent, userId, ip } = await registerAndGetAgent('reload-mid@example.com');
    const plan = await createTwoExercisePlan(userId);
    const planId = plan._id.toString();

    const startRes = await agent
      .post('/api/workouts/start')
      .set('X-Forwarded-For', ip)
      .send({ planId, dayIndex: 0 });
    assert.equal(startRes.status, 201);

    const workoutId = startRes.body.workoutLog._id;
    const benchId = startRes.body.workoutLog.exercises[0]._id;

    // Save 2 completed sets + 1 uncompleted set with empty weight/reps
    const saveRes = await agent
      .put(`/api/workouts/${workoutId}`)
      .set('X-Forwarded-For', ip)
      .send({
        exercises: [
          {
            _id: benchId,
            sets: [
              { setNumber: 1, weightKg: 60, actualReps: 8, rpe: 7.5, completed: true },
              { setNumber: 2, weightKg: 62.5, actualReps: 7, rpe: 8.5, completed: true },
              { setNumber: 3, completed: false },
            ],
          },
        ],
      });
    assert.equal(saveRes.status, 200);

    // Simulate reload mid-workout via GET active + GET by id
    const activeReload = await agent
      .get(`/api/workouts/active/${planId}/0`)
      .set('X-Forwarded-For', ip);
    assert.equal(activeReload.status, 200);

    const byIdReload = await agent
      .get(`/api/workouts/${workoutId}`)
      .set('X-Forwarded-For', ip);
    assert.equal(byIdReload.status, 200);

    for (const reloaded of [activeReload.body.workoutLog, byIdReload.body.workoutLog]) {
      assert.equal(reloaded.status, 'in_progress');
      assert.equal(reloaded.exercises[0].sets.length, 3);
      assert.equal(reloaded.exercises[0].sets[0].weightKg, 60);
      assert.equal(reloaded.exercises[0].sets[0].actualReps, 8);
      assert.equal(reloaded.exercises[0].sets[0].rpe, 7.5);
      assert.equal(reloaded.exercises[0].sets[0].completed, true);
      assert.equal(reloaded.exercises[0].sets[1].weightKg, 62.5);
      assert.equal(reloaded.exercises[0].sets[1].actualReps, 7);
      assert.equal(reloaded.exercises[0].sets[1].completed, true);
      // Empty fields on set 3 remain absent, never coerced to 0
      assert.equal(reloaded.exercises[0].sets[2].weightKg, undefined);
      assert.equal(reloaded.exercises[0].sets[2].actualReps, undefined);
      assert.equal(reloaded.exercises[0].sets[2].completed, false);
    }
  });
});
