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

let mongoServer: MongoMemoryServer;

const registerUser = async (
  agent: ReturnType<typeof request.agent>,
  overrides: Partial<{ name: string; email: string; password: string }> = {}
) => {
  const payload = {
    name: overrides.name ?? 'Test User',
    email: overrides.email ?? 'user@example.com',
    password: overrides.password ?? 'Password123!',
    ageConfirmed: true,
    privacyNoticeAccepted: true,
    privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
  };

  const res = await agent.post('/api/auth/register').send(payload);
  return { res, payload };
};

const createPlanForUser = async (userId: string) => {
  return WorkoutPlan.create({
    userId: new mongoose.Types.ObjectId(userId),
    title: 'Test Strength Plan',
    summary: 'A 2-day test plan',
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
        focus: 'Upper Body',
        estimatedDuration: 45,
        restDay: false,
        exercises: [
          {
            name: 'Push-Up',
            category: 'strength',
            equipment: 'bodyweight',
            sets: 3,
            reps: 12,
            restSeconds: 60,
            instructions: 'Keep your core tight and lower your chest to the floor.',
          },
        ],
      },
      {
        dayIndex: 1,
        dayName: 'tuesday',
        focus: 'Rest & Recovery',
        estimatedDuration: 0,
        restDay: true,
        exercises: [],
      },
    ],
  });
};

describe('API integration tests', () => {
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

  describe('Auth endpoints', () => {
    it('registers a new user, sets an HttpOnly token cookie, and authenticates /me', async () => {
      const agent = request.agent(app);
      const { res } = await registerUser(agent, {
        name: 'Alice',
        email: 'alice@example.com',
        password: 'Password123!',
      });

      assert.equal(res.status, 201);
      assert.equal(res.body.success, true);
      assert.equal(res.body.user.name, 'Alice');
      assert.equal(res.body.user.email, 'alice@example.com');
      assert.ok(res.body.user.id);

      const cookies = res.headers['set-cookie'];
      assert.ok(Array.isArray(cookies) && cookies.some((c: string) => c.startsWith('token=')));

      const meRes = await agent.get('/api/auth/me');
      assert.equal(meRes.status, 200);
      assert.equal(meRes.body.success, true);
      assert.equal(meRes.body.user.email, 'alice@example.com');
    });

    it('rejects duplicate email registration with 409 and invalid input with 400', async () => {
      const agent = request.agent(app);
      await registerUser(agent, { email: 'dup@example.com' });

      const dupRes = await request(app).post('/api/auth/register').send({
        name: 'Second User',
        email: 'dup@example.com',
        password: 'Password123!',
        ageConfirmed: true,
        privacyNoticeAccepted: true,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      });
      assert.equal(dupRes.status, 409);
      assert.equal(dupRes.body.success, false);

      const badRes = await request(app).post('/api/auth/register').send({
        name: '',
        email: 'not-an-email',
        password: 'short',
      });
      assert.equal(badRes.status, 400);
      assert.equal(badRes.body.success, false);
    });

    it('logs in an existing user with valid credentials and rejects invalid credentials', async () => {
      await request(app).post('/api/auth/register').send({
        name: 'Bob',
        email: 'bob@example.com',
        password: 'Password123!',
        ageConfirmed: true,
        privacyNoticeAccepted: true,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      });

      const agent = request.agent(app);
      const loginRes = await agent.post('/api/auth/login').send({
        email: 'bob@example.com',
        password: 'Password123!',
      });

      assert.equal(loginRes.status, 200);
      assert.equal(loginRes.body.success, true);
      assert.equal(loginRes.body.user.email, 'bob@example.com');

      const meRes = await agent.get('/api/auth/me');
      assert.equal(meRes.status, 200);
      assert.equal(meRes.body.user.email, 'bob@example.com');

      const wrongPassRes = await request(app).post('/api/auth/login').send({
        email: 'bob@example.com',
        password: 'WrongPassword!',
      });
      assert.equal(wrongPassRes.status, 401);
      assert.equal(wrongPassRes.body.success, false);
    });

    it('rejects unauthenticated /api/auth/me with 401', async () => {
      const res = await request(app).get('/api/auth/me');
      assert.equal(res.status, 401);
      assert.equal(res.body.success, false);
    });
  });

  describe('Workout lifecycle and user isolation', () => {
    it('starts, updates, and completes a workout while refusing another user access', async () => {
      const agentA = request.agent(app);
      const agentB = request.agent(app);

      const { res: regA } = await registerUser(agentA, {
        name: 'User A',
        email: 'usera@example.com',
      });
      await registerUser(agentB, {
        name: 'User B',
        email: 'userb@example.com',
      });

      const plan = await createPlanForUser(regA.body.user.id);
      const planId = plan._id.toString();

      // Unauthenticated start is rejected
      const unauthRes = await request(app)
        .post('/api/workouts/start')
        .send({ planId, dayIndex: 0 });
      assert.equal(unauthRes.status, 401);

      // User B cannot start a workout from User A's plan
      const otherStartRes = await agentB
        .post('/api/workouts/start')
        .send({ planId, dayIndex: 0 });
      assert.equal(otherStartRes.status, 404);
      assert.equal(otherStartRes.body.code, 'plan_not_found');

      // Starting on a rest day is rejected
      const restStartRes = await agentA
        .post('/api/workouts/start')
        .send({ planId, dayIndex: 1 });
      assert.equal(restStartRes.status, 400);
      assert.equal(restStartRes.body.code, 'rest_day');

      // User A starts workout on day 0
      const startRes = await agentA
        .post('/api/workouts/start')
        .send({ planId, dayIndex: 0 });
      assert.equal(startRes.status, 201);
      assert.equal(startRes.body.success, true);
      assert.equal(startRes.body.workoutLog.status, 'in_progress');
      assert.equal(startRes.body.workoutLog.exercises.length, 1);

      const workoutId = startRes.body.workoutLog._id;
      const exerciseLog = startRes.body.workoutLog.exercises[0];

      // Duplicate active workout for same plan and day is rejected with 409
      const dupStartRes = await agentA
        .post('/api/workouts/start')
        .send({ planId, dayIndex: 0 });
      assert.equal(dupStartRes.status, 409);
      assert.equal(dupStartRes.body.code, 'active_workout_exists');

      // User B cannot read, update, or complete User A's workout
      const otherGetRes = await agentB.get(`/api/workouts/${workoutId}`);
      assert.equal(otherGetRes.status, 404);

      const otherUpdateRes = await agentB
        .put(`/api/workouts/${workoutId}`)
        .send({ actualDuration: 20, notes: 'Hacked' });
      assert.equal(otherUpdateRes.status, 404);

      const otherCompleteRes = await agentB.post(`/api/workouts/${workoutId}/complete`);
      assert.equal(otherCompleteRes.status, 404);

      // User A updates the in-progress workout
      const updateRes = await agentA.put(`/api/workouts/${workoutId}`).send({
        actualDuration: 30,
        notes: 'Felt strong',
        exercises: [
          {
            _id: exerciseLog._id,
            exerciseId: exerciseLog.exerciseId,
            exerciseName: exerciseLog.exerciseName,
            plannedSets: exerciseLog.plannedSets,
            plannedReps: exerciseLog.plannedReps,
            actualSets: 3,
            actualReps: 12,
            completed: true,
            skipped: false,
            notes: 'Clean form',
          },
        ],
      });
      assert.equal(updateRes.status, 200);
      assert.equal(updateRes.body.success, true);
      assert.equal(updateRes.body.workoutLog.actualDuration, 30);
      assert.equal(updateRes.body.workoutLog.notes, 'Felt strong');
      assert.equal(updateRes.body.workoutLog.exercises[0].completed, true);
      assert.equal(updateRes.body.workoutLog.exercises[0].actualSets, 3);

      // User A completes the workout
      const completeRes = await agentA.post(`/api/workouts/${workoutId}/complete`);
      assert.equal(completeRes.status, 200);
      assert.equal(completeRes.body.success, true);
      assert.equal(completeRes.body.workoutLog.status, 'completed');
      assert.ok(completeRes.body.workoutLog.completedAt);

      // Cannot update or re-complete a completed workout
      const updateAfterComplete = await agentA
        .put(`/api/workouts/${workoutId}`)
        .send({ notes: 'Late edit' });
      assert.equal(updateAfterComplete.status, 400);
      assert.equal(updateAfterComplete.body.code, 'invalid_workout_status');

      const completeAgain = await agentA.post(`/api/workouts/${workoutId}/complete`);
      assert.equal(completeAgain.status, 400);
      assert.equal(completeAgain.body.code, 'invalid_workout_status');
    });

    it('abandons an in-progress workout and refuses another user access', async () => {
      const agentA = request.agent(app);
      const agentB = request.agent(app);

      const { res: regA } = await registerUser(agentA, {
        name: 'User A',
        email: 'abandona@example.com',
      });
      await registerUser(agentB, {
        name: 'User B',
        email: 'abandonb@example.com',
      });

      const plan = await createPlanForUser(regA.body.user.id);
      const startRes = await agentA
        .post('/api/workouts/start')
        .send({ planId: plan._id.toString(), dayIndex: 0 });
      assert.equal(startRes.status, 201);

      const workoutId = startRes.body.workoutLog._id;

      // User B cannot abandon User A's workout
      const otherAbandonRes = await agentB.post(`/api/workouts/${workoutId}/abandon`);
      assert.equal(otherAbandonRes.status, 404);

      // User A abandons the workout
      const abandonRes = await agentA.post(`/api/workouts/${workoutId}/abandon`);
      assert.equal(abandonRes.status, 200);
      assert.equal(abandonRes.body.success, true);
      assert.equal(abandonRes.body.workoutLog.status, 'abandoned');

      // Cannot abandon an already-abandoned workout
      const abandonAgainRes = await agentA.post(`/api/workouts/${workoutId}/abandon`);
      assert.equal(abandonAgainRes.status, 400);
      assert.equal(abandonAgainRes.body.code, 'invalid_workout_status');
    });
  });
});
