import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { User } from './models/User';
import { FitnessProfile } from './models/FitnessProfile';
import { WorkoutPlan } from './models/WorkoutPlan';
import { WorkoutLog } from './models/WorkoutLog';
import { CoachingRecommendation } from './models/CoachingRecommendation';
import { exportConsentedTrainingData, pseudonymizeId } from './services/mlExport.service';
import { MlShadowClient } from './services/mlShadow.service';
import { CoachingService } from './services/coaching/coaching.service';

const TEST_SALT = 'unit-test-ml-export-salt-0123456789';
const TEST_TOKEN = 'unit-test-ml-service-token-9876543210';

describe('ML consented export and shadow-mode integration', () => {
  let mongoServer: MongoMemoryServer;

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
    process.env.ML_EXPORT_SALT = TEST_SALT;
  });

  it('exports only consented, non-withdrawn users with pseudonymous ids and no PII/notes', async () => {
    const consented = await User.create({
      name: 'Alice Secret',
      email: 'alice@example.com',
      passwordHash: 'hash1',
      ageConfirmed: true,
      ageConfirmedAt: new Date(),
      privacyNotice: { version: '2026-12-27', acceptedAt: new Date() },
      modelTrainingConsent: {
        granted: true,
        version: '2026-12-27',
        updatedAt: new Date(),
        withdrawnAt: null,
      },
    });
    const withdrawn = await User.create({
      name: 'Bob Withdrawn',
      email: 'bob@example.com',
      passwordHash: 'hash2',
      modelTrainingConsent: {
        granted: false,
        version: '2026-12-27',
        updatedAt: new Date(),
        withdrawnAt: new Date(),
      },
    });
    await User.create({
      name: 'Carol DefaultOff',
      email: 'carol@example.com',
      passwordHash: 'hash3',
    });

    await FitnessProfile.create({
      userId: consented._id,
      goal: 'strength',
      experienceLevel: 'intermediate',
      trainingLocation: 'gym',
      equipment: ['Barbell'],
      availableDays: ['monday', 'wednesday', 'friday'],
      sessionDuration: 45,
      preferredActivities: [],
      excludedExercises: [],
      sport: 'none',
      additionalNotes: 'Call me at 555-0199 or alice@example.com',
      injuryScreening: {
        hasCurrentInjury: false,
        areas: ['none'],
        redFlagSymptoms: false,
        notes: 'Private injury note for Alice',
      },
    });

    const plan = await WorkoutPlan.create({
      userId: consented._id,
      status: 'generated',
      title: 'Test Plan',
      summary: 'Strength plan summary',
      goal: 'strength',
      experienceLevel: 'intermediate',
      totalWeeks: 1,
      weekNumber: 1,
      days: [
        {
          dayIndex: 0,
          dayName: 'monday',
          focus: 'Upper',
          estimatedDuration: 45,
          restDay: false,
          exercises: [
            {
              exerciseKey: 'barbell_bench_press',
              name: 'Barbell Bench Press',
              category: 'strength',
              equipment: 'barbell',
              sets: 3,
              reps: 6,
              restSeconds: 90,
              instructions: 'Lower bar with control and press up.',
            },
          ],
        },
      ],
      aiMetadata: {
        model: 'deterministic-v1',
        promptVersion: 'deterministic-v1',
        generatedAt: new Date(),
        generationType: 'manual_plan',
      },
    });

    await WorkoutLog.create({
      userId: consented._id,
      planId: plan._id,
      planDayId: 'day-0',
      dayIndex: 0,
      workoutDate: new Date('2026-10-01T08:00:00Z'),
      startedAt: new Date('2026-10-01T08:00:00Z'),
      completedAt: new Date('2026-10-01T08:45:00Z'),
      dayName: 'monday',
      focus: 'Upper',
      plannedDuration: 45,
      actualDuration: 45,
      status: 'completed',
      notes: 'Alice private session note',
      exercises: [
        {
          exerciseKey: 'barbell_bench_press',
          exerciseName: 'Barbell Bench Press',
          plannedSets: 3,
          plannedReps: 6,
          completed: true,
          skipped: false,
          notes: 'Alice private exercise note',
          sets: [
            { setNumber: 1, actualReps: 6, weightKg: 80, rpe: 7.5, completed: true },
          ],
        },
      ],
    });

    // Add a log for withdrawn user that must NOT be exported.
    await WorkoutLog.create({
      userId: withdrawn._id,
      planId: plan._id,
      planDayId: 'day-0',
      dayIndex: 0,
      workoutDate: new Date('2026-10-02T08:00:00Z'),
      startedAt: new Date('2026-10-02T08:00:00Z'),
      dayName: 'monday',
      focus: 'Upper',
      plannedDuration: 45,
      actualDuration: 45,
      status: 'completed',
      exercises: [],
    });

    const exported = await exportConsentedTrainingData({ salt: TEST_SALT });
    const serialized = JSON.stringify(exported);

    assert.equal(exported.userCount, 1);
    assert.equal(exported.workoutLogCount, 1);
    assert.equal(
      exported.users[0].pseudoUserId,
      pseudonymizeId('user', consented._id.toString(), TEST_SALT),
    );
    assert.ok(!serialized.includes(consented._id.toString()));
    assert.ok(!serialized.includes('alice@example.com'));
    assert.ok(!serialized.includes('Alice Secret'));
    assert.ok(!serialized.includes('555-0199'));
    assert.ok(!serialized.includes('Private injury note'));
    assert.ok(!serialized.includes('Alice private session note'));
    assert.ok(!serialized.includes('bob@example.com'));
    assert.ok(!serialized.includes('carol@example.com'));
  });

  it('sends bearer auth, enforces short timeout, and falls back cleanly on errors', async () => {
    let seenAuth = '';
    const clientOk = new MlShadowClient({
      getConfig: () => ({
        enabled: true,
        serviceUrl: 'http://127.0.0.1:8001',
        serviceToken: TEST_TOKEN,
        salt: TEST_SALT,
        timeoutMs: 250,
      }),
      fetchImpl: (async (_url, init) => {
        seenAuth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
        return new Response(
          JSON.stringify({
            model_version: 'v-shadow-1',
            shadow_mode: true,
            predicted_at: '2026-12-27T08:00:00Z',
            strength_predictions: [
              { exercise_key: 'barbell_bench_press', predicted_e1rm_kg: 97.5, baseline_last_e1rm_kg: 96.0 },
            ],
            adherence_prediction: { completion_probability: 0.84, baseline_prior_rate: 0.8 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof fetch,
    });

    const okRes = await clientOk.predictShadow({
      pseudo_user_id: 'a'.repeat(32),
      prediction_date: '2026-12-27T08:00:00Z',
      strength_requests: [],
      adherence_features: {},
    });
    assert.equal(okRes.ok, true);
    assert.equal(seenAuth, `Bearer ${TEST_TOKEN}`);

    // Timeout fallback
    const clientTimeout = new MlShadowClient({
      getConfig: () => ({
        enabled: true,
        serviceUrl: 'http://127.0.0.1:8001',
        serviceToken: TEST_TOKEN,
        salt: TEST_SALT,
        timeoutMs: 50,
      }),
      fetchImpl: ((_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('Timed out');
            err.name = 'TimeoutError';
            reject(err);
          });
        })) as typeof fetch,
    });
    const timeoutRes = await clientTimeout.predictShadow({
      pseudo_user_id: 'a'.repeat(32),
      prediction_date: '2026-12-27T08:00:00Z',
      strength_requests: [],
      adherence_features: {},
    });
    assert.equal(timeoutRes.ok, false);
    assert.equal(timeoutRes.fallbackReason, 'timeout');

    // HTTP error fallback
    const clientError = new MlShadowClient({
      getConfig: () => ({
        enabled: true,
        serviceUrl: 'http://127.0.0.1:8001',
        serviceToken: TEST_TOKEN,
        salt: TEST_SALT,
        timeoutMs: 200,
      }),
      fetchImpl: (async () => new Response('fail', { status: 503 })) as typeof fetch,
    });
    const errRes = await clientError.predictShadow({
      pseudo_user_id: 'a'.repeat(32),
      prediction_date: '2026-12-27T08:00:00Z',
      strength_requests: [],
      adherence_features: {},
    });
    assert.equal(errRes.ok, false);
    assert.equal(errRes.fallbackReason, 'http_error');
    assert.equal(errRes.statusCode, 503);
  });

  it('keeps coaching API response strictly rule-based in shadow mode without exposing ML predictions', async () => {
    const user = await User.create({
      name: 'Shadow User',
      email: 'shadow@example.com',
      passwordHash: 'hash',
    });
    const plan = await WorkoutPlan.create({
      userId: user._id,
      status: 'generated',
      title: 'Shadow Plan',
      summary: 'Shadow test plan summary',
      goal: 'strength',
      experienceLevel: 'intermediate',
      totalWeeks: 1,
      weekNumber: 1,
      days: [
        {
          dayIndex: 0,
          dayName: 'monday',
          focus: 'Push',
          estimatedDuration: 45,
          restDay: false,
          exercises: [
            {
              exerciseKey: 'barbell_bench_press',
              name: 'Barbell Bench Press',
              category: 'strength',
              equipment: 'barbell',
              sets: 3,
              reps: 6,
              restSeconds: 90,
              instructions: 'Lower bar with control and press up.',
            },
          ],
        },
      ],
      aiMetadata: {
        model: 'deterministic-v1',
        promptVersion: 'deterministic-v1',
        generatedAt: new Date(),
        generationType: 'manual_plan',
      },
    });
    await WorkoutLog.create({
      userId: user._id,
      planId: plan._id,
      planDayId: 'day-0',
      dayIndex: 0,
      workoutDate: new Date('2026-11-01T08:00:00Z'),
      startedAt: new Date('2026-11-01T08:00:00Z'),
      completedAt: new Date('2026-11-01T08:45:00Z'),
      dayName: 'monday',
      focus: 'Push',
      plannedDuration: 45,
      actualDuration: 45,
      status: 'completed',
      exercises: [
        {
          exerciseKey: 'barbell_bench_press',
          exerciseName: 'Barbell Bench Press',
          plannedSets: 3,
          plannedReps: 6,
          completed: true,
          skipped: false,
          sets: [
            { setNumber: 1, actualReps: 8, weightKg: 80, rpe: 7, completed: true },
            { setNumber: 2, actualReps: 8, weightKg: 80, rpe: 7.5, completed: true },
            { setNumber: 3, actualReps: 8, weightKg: 80, rpe: 8, completed: true },
          ],
        },
      ],
    });

    const shadowClient = new MlShadowClient({
      getConfig: () => ({
        enabled: true,
        serviceUrl: 'http://127.0.0.1:8001',
        serviceToken: TEST_TOKEN,
        salt: TEST_SALT,
        timeoutMs: 300,
      }),
      fetchImpl: (async (_url, init) => {
        const body = JSON.parse(String(init?.body ?? '{}'));
        assert.ok(!JSON.stringify(body).includes(user._id.toString()));
        assert.ok(!JSON.stringify(body).includes('shadow@example.com'));
        return new Response(
          JSON.stringify({
            model_version: 'v-shadow-99',
            shadow_mode: true,
            predicted_at: '2026-12-27T08:00:00Z',
            strength_predictions: [
              { exercise_key: 'barbell_bench_press', predicted_e1rm_kg: 105.0, baseline_last_e1rm_kg: 101.33 },
            ],
            adherence_prediction: { completion_probability: 0.91, baseline_prior_rate: 1.0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as typeof fetch,
    });

    const service = new CoachingService(shadowClient);
    const result = await service.getNextTargetsForDay(user._id.toString(), plan._id.toString(), 0);

    // User-facing output is strictly rule-based and contains NO shadow fields.
    assert.equal(result.recommendations.length, 1);
    assert.equal(result.recommendations[0].action, 'increase_load');
    const serializedResponse = JSON.stringify(result);
    assert.ok(!serializedResponse.includes('shadowPrediction'));
    assert.ok(!serializedResponse.includes('v-shadow-99'));
    assert.ok(!serializedResponse.includes('105'));
    assert.ok(!serializedResponse.includes('adherenceProbability'));

    // Internal record stores the shadow comparison for offline evaluation only.
    const saved = await CoachingRecommendation.findById(result.recommendations[0].recommendationId).lean();
    assert.equal(saved?.shadowPrediction?.modelVersion, 'v-shadow-99');
    assert.equal(saved?.shadowPrediction?.predictedOneRepMaxKg, 105.0);
    assert.equal(saved?.shadowPrediction?.adherenceProbability, 0.91);
  });
});
