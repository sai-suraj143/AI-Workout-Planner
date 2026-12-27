import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-jwt-secret';
process.env.NODE_ENV = 'test';

import app from './app';
import {
  DATA_COLLECTIONS,
  PRIVACY_NOTICE_VERSION,
  THIRD_PARTIES,
  redactPersonalIdentifiers,
} from './config/privacy';
import { User } from './models/User';
import { FitnessProfile } from './models/FitnessProfile';
import { WorkoutPlan } from './models/WorkoutPlan';
import { WorkoutLog } from './models/WorkoutLog';
import { CoachingRecommendation } from './models/CoachingRecommendation';
import { buildWorkoutPlanPrompt } from './services/prompts/workoutPlan.prompt';

let mongoServer: MongoMemoryServer;
let ipCounter = 50;
const nextIp = () => `198.51.100.${ipCounter++}`;

describe('Privacy notice, consent, 18+, injury screening, export, deletion, and PII redaction', () => {
  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  });

  after(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      FitnessProfile.deleteMany({}),
      WorkoutPlan.deleteMany({}),
      WorkoutLog.deleteMany({}),
      CoachingRecommendation.deleteMany({}),
    ]);
  });

  it('exposes public privacy policy with all collections and third parties', async () => {
    const res = await request(app).get('/api/privacy/policy');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.privacyNoticeVersion, PRIVACY_NOTICE_VERSION);
    assert.deepEqual(
      res.body.collections.map((c: { collection: string }) => c.collection),
      DATA_COLLECTIONS.map((c) => c.collection),
    );
    assert.equal(res.body.thirdParties.length, THIRD_PARTIES.length);
  });

  it('requires 18+ confirmation and current privacy notice version at registration', async () => {
    const ip = nextIp();

    const noAge = await request(app)
      .post('/api/auth/register')
      .set('X-Forwarded-For', ip)
      .send({
        name: 'Minor',
        email: 'minor@example.com',
        password: 'Password123!',
        ageConfirmed: false,
        privacyNoticeAccepted: true,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      });
    assert.equal(noAge.status, 400);
    assert.match(noAge.body.message, /18/);

    const staleVersion = await request(app)
      .post('/api/auth/register')
      .set('X-Forwarded-For', ip)
      .send({
        name: 'Stale',
        email: 'stale@example.com',
        password: 'Password123!',
        ageConfirmed: true,
        privacyNoticeAccepted: true,
        privacyNoticeVersion: '2020-01-01',
      });
    assert.equal(staleVersion.status, 400);
    assert.match(staleVersion.body.message, /privacy notice version/i);

    const ok = await request(app)
      .post('/api/auth/register')
      .set('X-Forwarded-For', ip)
      .send({
        name: 'Adult',
        email: 'adult@example.com',
        password: 'Password123!',
        ageConfirmed: true,
        privacyNoticeAccepted: true,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.user.ageConfirmed, true);
    assert.equal(ok.body.user.privacyNotice.version, PRIVACY_NOTICE_VERSION);
    // Separate optional model-training consent defaults to off
    assert.equal(ok.body.user.modelTrainingConsent.granted, false);
  });

  it('supports granting and withdrawing optional model-training consent', async () => {
    const agent = request.agent(app);
    const ip = nextIp();
    await agent
      .post('/api/auth/register')
      .set('X-Forwarded-For', ip)
      .send({
        name: 'Consent User',
        email: 'consent@example.com',
        password: 'Password123!',
        ageConfirmed: true,
        privacyNoticeAccepted: true,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      });

    const grant = await agent
      .patch('/api/privacy/model-training-consent')
      .set('X-Forwarded-For', ip)
      .send({ granted: true });
    assert.equal(grant.status, 200);
    assert.equal(grant.body.user.modelTrainingConsent.granted, true);
    assert.equal(grant.body.user.modelTrainingConsent.withdrawnAt, null);

    const withdraw = await agent
      .patch('/api/privacy/model-training-consent')
      .set('X-Forwarded-For', ip)
      .send({ granted: false });
    assert.equal(withdraw.status, 200);
    assert.equal(withdraw.body.user.modelTrainingConsent.granted, false);
    assert.ok(withdraw.body.user.modelTrainingConsent.withdrawnAt);
  });

  it('saves injury screening on profile, exports JSON without passwordHash, and deletes all user data', async () => {
    const agentA = request.agent(app);
    const agentB = request.agent(app);
    const ipA = nextIp();
    const ipB = nextIp();

    const regA = await agentA
      .post('/api/auth/register')
      .set('X-Forwarded-For', ipA)
      .send({
        name: 'Alice Export',
        email: 'alice-export@example.com',
        password: 'Password123!',
        ageConfirmed: true,
        privacyNoticeAccepted: true,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      });
    const regB = await agentB
      .post('/api/auth/register')
      .set('X-Forwarded-For', ipB)
      .send({
        name: 'Bob Keep',
        email: 'bob-keep@example.com',
        password: 'Password123!',
        ageConfirmed: true,
        privacyNoticeAccepted: true,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      });
    const userA = new mongoose.Types.ObjectId(regA.body.user.id);
    const userB = new mongoose.Types.ObjectId(regB.body.user.id);

    // Save profile with injury screening
    const profileRes = await agentA
      .put('/api/profile')
      .set('X-Forwarded-For', ipA)
      .send({
        goal: 'general_fitness',
        experienceLevel: 'beginner',
        trainingLocation: 'home',
        equipment: ['No equipment'],
        availableDays: ['monday', 'wednesday'],
        sessionDuration: 30,
        preferredActivities: [],
        excludedExercises: [],
        sport: 'none',
        injuryScreening: {
          hasCurrentInjury: true,
          areas: ['knee', 'lower_back'],
          redFlagSymptoms: false,
          notes: 'Mild knee soreness',
        },
      });
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.body.profile.injuryScreening.hasCurrentInjury, true);
    assert.deepEqual(profileRes.body.profile.injuryScreening.areas, ['knee', 'lower_back']);

    const planA = await WorkoutPlan.create({
      userId: userA,
      title: 'Alice Plan',
      summary: 'Test',
      goal: 'general_fitness',
      experienceLevel: 'beginner',
      totalWeeks: 1,
      weekNumber: 1,
      status: 'generated',
      aiMetadata: { model: 'deterministic-v1', promptVersion: 'deterministic-v1' },
      days: [],
    });
    await WorkoutLog.create({
      userId: userA,
      planId: planA._id,
      planDayId: `${planA._id.toString()}-day0`,
      dayIndex: 0,
      workoutDate: new Date(),
      dayName: 'monday',
      focus: 'Full body',
      plannedDuration: 30,
      actualDuration: 30,
      status: 'completed',
      exercises: [],
      startedAt: new Date(),
    });
    await CoachingRecommendation.create({
      userId: userA,
      planId: planA._id,
      dayIndex: 0,
      exerciseName: 'Push-Up',
      action: 'no_history',
      target: { repRangeMin: 10, repRangeMax: 12 },
      reason: 'No history yet.',
      ruleVersion: 'coaching-v1',
    });

    // Seed Bob's plan so we confirm account deletion never touches another user
    await WorkoutPlan.create({
      userId: userB,
      title: 'Bob Plan',
      summary: 'Test',
      goal: 'general_fitness',
      experienceLevel: 'beginner',
      totalWeeks: 1,
      weekNumber: 1,
      status: 'generated',
      aiMetadata: { model: 'deterministic-v1', promptVersion: 'deterministic-v1' },
      days: [],
    });

    // Export JSON
    const exportRes = await agentA
      .get('/api/privacy/export')
      .set('X-Forwarded-For', ipA);
    assert.equal(exportRes.status, 200);
    assert.match(exportRes.headers['content-type'], /application\/json/);
    assert.match(exportRes.headers['content-disposition'], /attachment/);

    const exported = JSON.parse(exportRes.text);
    assert.equal(exported.data.user.email, 'alice-export@example.com');
    assert.equal('passwordHash' in exported.data.user, false);
    assert.equal(exported.data.fitnessProfile.injuryScreening.hasCurrentInjury, true);
    assert.equal(exported.data.workoutPlans.length, 1);
    assert.equal(exported.data.workoutPlans[0].title, 'Alice Plan');
    assert.equal(exported.data.workoutLogs.length, 1);
    assert.equal(exported.data.coachingRecommendations.length, 1);

    // Delete requires confirm: true
    const noConfirm = await agentA
      .delete('/api/privacy/account')
      .set('X-Forwarded-For', ipA)
      .send({});
    assert.equal(noConfirm.status, 400);

    const delRes = await agentA
      .delete('/api/privacy/account')
      .set('X-Forwarded-For', ipA)
      .send({ confirm: true });
    assert.equal(delRes.status, 200);
    assert.deepEqual(delRes.body.deleted, {
      user: 1,
      fitnessProfiles: 1,
      workoutPlans: 1,
      workoutLogs: 1,
      coachingRecommendations: 1,
    });

    // Alice completely removed; Bob untouched
    assert.equal(await User.countDocuments({ _id: userA }), 0);
    assert.equal(await FitnessProfile.countDocuments({ userId: userA }), 0);
    assert.equal(await WorkoutPlan.countDocuments({ userId: userA }), 0);
    assert.equal(await WorkoutLog.countDocuments({ userId: userA }), 0);
    assert.equal(await CoachingRecommendation.countDocuments({ userId: userA }), 0);
    assert.equal(await User.countDocuments({ _id: userB }), 1);
    assert.equal(await WorkoutPlan.countDocuments({ userId: userB }), 1);
  });

  it('redacts personal identifiers from logs and Gemini prompts', () => {
    const raw = 'Contact alice@example.com or +1 (555) 123-4567 ref 66a000000000000000000099';
    const scrubbed = redactPersonalIdentifiers(raw);
    assert.ok(!scrubbed.includes('alice@example.com'));
    assert.ok(!scrubbed.includes('555'));
    assert.ok(!scrubbed.includes('66a000000000000000000099'));
    assert.ok(scrubbed.includes('[redacted-email]'));
    assert.ok(scrubbed.includes('[redacted-phone]'));
    assert.ok(scrubbed.includes('[redacted-id]'));

    const prompt = buildWorkoutPlanPrompt({
      goal: 'general_fitness',
      experienceLevel: 'beginner',
      trainingLocation: 'home',
      equipment: ['No equipment'],
      availableDays: ['monday', 'wednesday'],
      sessionDuration: 30,
      preferredActivities: [],
      excludedExercises: [],
      sport: 'none',
      additionalNotes: 'My email is alice@example.com and phone is +91 98765 43210.',
    });
    assert.ok(!prompt.includes('alice@example.com'));
    assert.ok(!prompt.includes('98765'));
    assert.ok(prompt.includes('[redacted-email]'));
    assert.ok(prompt.includes('[redacted-phone]'));
  });
});
