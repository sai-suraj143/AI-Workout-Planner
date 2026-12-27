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
import { CoachingRecommendation } from './models/CoachingRecommendation';
import { COACHING_RULE_VERSION } from './services/coaching';

let mongoServer: MongoMemoryServer;
let ipCounter = 180;
const nextIp = () => `192.0.2.${ipCounter++}`;

const registerAgent = async (email: string) => {
  const agent = request.agent(app);
  const ip = nextIp();
  const res = await agent
    .post('/api/auth/register')
    .set('X-Forwarded-For', ip)
    .send({
      name: 'Coach User',
      email,
      password: 'Password123!',
      ageConfirmed: true,
      privacyNoticeAccepted: true,
      privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
    });
  assert.equal(res.status, 201);
  return { agent, userId: res.body.user.id as string, ip };
};

const createPlan = async (userId: string) =>
  WorkoutPlan.create({
    userId: new mongoose.Types.ObjectId(userId),
    title: 'Coaching Plan',
    summary: 'Plan for coaching API test',
    goal: 'strength',
    experienceLevel: 'intermediate',
    totalWeeks: 1,
    weekNumber: 1,
    status: 'generated',
    aiMetadata: { model: 'test-model', promptVersion: 'v1' },
    days: [
      {
        dayIndex: 0,
        dayName: 'monday',
        focus: 'Upper',
        estimatedDuration: 45,
        restDay: false,
        exercises: [
          {
            exerciseKey: 'Barbell_Bench_Press',
            name: 'Bench Press',
            category: 'strength',
            equipment: 'Barbell',
            sets: 3,
            reps: 8,
            restSeconds: 90,
            instructions: 'Press smoothly.',
          },
          {
            exerciseKey: 'Plank',
            name: 'Plank',
            category: 'core',
            equipment: 'No equipment',
            durationSeconds: 60,
            restSeconds: 45,
            instructions: 'Hold straight.',
          },
        ],
      },
    ],
  });

describe('Coaching API and recommendation outcome linking', () => {
  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([WorkoutLog.syncIndexes(), CoachingRecommendation.syncIndexes()]);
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
      CoachingRecommendation.deleteMany({}),
    ]);
  });

  it('returns next targets, persists recommendations, enforces user scoping, and links workout outcomes', async () => {
    const { agent: agentA, userId: userA, ip: ipA } = await registerAgent('coacha@example.com');
    const { agent: agentB, ip: ipB } = await registerAgent('coachb@example.com');
    const plan = await createPlan(userA);
    const planId = plan._id.toString();

    // Unauthenticated rejected
    const unauth = await request(app).get(`/api/coaching/next-targets?planId=${planId}&dayIndex=0`);
    assert.equal(unauth.status, 401);

    // Another user cannot read targets for user A's plan
    const otherUser = await agentB
      .get(`/api/coaching/next-targets?planId=${planId}&dayIndex=0`)
      .set('X-Forwarded-For', ipB);
    assert.equal(otherUser.status, 404);

    // Invalid query rejected with 400
    const badQuery = await agentA
      .get(`/api/coaching/next-targets?planId=${planId}&dayIndex=9`)
      .set('X-Forwarded-For', ipA);
    assert.equal(badQuery.status, 400);

    // First fetch: no history -> no weight suggested, persisted in DB
    const firstTargets = await agentA
      .get(`/api/coaching/next-targets?planId=${planId}&dayIndex=0`)
      .set('X-Forwarded-For', ipA);
    assert.equal(firstTargets.status, 200);
    assert.equal(firstTargets.body.ruleVersion, COACHING_RULE_VERSION);
    assert.equal(firstTargets.body.recommendations.length, 2);

    const benchRec = firstTargets.body.recommendations[0];
    assert.equal(benchRec.action, 'no_history');
    assert.equal(benchRec.exerciseKey, 'Barbell_Bench_Press');
    assert.equal(benchRec.target.targetWeightKg, undefined);

    const plankRec = firstTargets.body.recommendations[1];
    assert.equal(plankRec.action, 'timed_exercise');
    assert.equal(plankRec.target.targetDurationSeconds, 60);

    assert.equal(await CoachingRecommendation.countDocuments({ userId: userA }), 2);

    // User A starts, logs 3x10 @ 60 kg RPE 7.5, and completes workout
    const startRes = await agentA
      .post('/api/workouts/start')
      .set('X-Forwarded-For', ipA)
      .send({ planId, dayIndex: 0 });
    assert.equal(startRes.status, 201);
    const workoutId = startRes.body.workoutLog._id;
    const benchExId = startRes.body.workoutLog.exercises[0]._id;
    const plankExId = startRes.body.workoutLog.exercises[1]._id;

    const updateRes = await agentA
      .put(`/api/workouts/${workoutId}`)
      .set('X-Forwarded-For', ipA)
      .send({
        exercises: [
          {
            _id: benchExId,
            completed: true,
            sets: [
              { setNumber: 1, weightKg: 60, actualReps: 10, rpe: 7.5, completed: true },
              { setNumber: 2, weightKg: 60, actualReps: 10, rpe: 7.5, completed: true },
              { setNumber: 3, weightKg: 60, actualReps: 10, rpe: 8, completed: true },
            ],
          },
          {
            _id: plankExId,
            completed: true,
            sets: [{ setNumber: 1, durationSeconds: 60, completed: true }],
          },
        ],
      });
    assert.equal(updateRes.status, 200);

    const completeRes = await agentA
      .post(`/api/workouts/${workoutId}/complete`)
      .set('X-Forwarded-For', ipA);
    assert.equal(completeRes.status, 200);

    // Verify stored recommendations are linked to the completed workout outcome
    const linkedBench = await CoachingRecommendation.findById(benchRec.recommendationId).lean();
    assert.ok(linkedBench);
    assert.equal(linkedBench.outcomeWorkoutLogId?.toString(), workoutId);
    assert.equal(linkedBench.outcome?.status, 'completed');
    assert.equal(linkedBench.outcome?.actualWeightKg, 60);
    assert.equal(linkedBench.outcome?.actualSets, 3);
    assert.equal(linkedBench.outcome?.actualReps, 10);

    // Next fetch recommends increasing load to 62.5 kg
    const secondTargets = await agentA
      .get(`/api/coaching/next-targets?planId=${planId}&dayIndex=0`)
      .set('X-Forwarded-For', ipA);
    assert.equal(secondTargets.status, 200);
    assert.equal(secondTargets.body.recommendations[0].action, 'increase_load');
    assert.equal(secondTargets.body.recommendations[0].target.targetWeightKg, 62.5);
    assert.equal(await CoachingRecommendation.countDocuments({ userId: userA }), 4);
  });
});
