import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

// Explicitly ensure no Gemini API key or flag is set for these tests.
delete process.env.GEMINI_API_KEY;
delete process.env.GEMINI_MODEL;
delete process.env.ENABLE_GEMINI_PLAN_GENERATION;
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.NODE_ENV = 'test';

import app from './app';
import { PRIVACY_NOTICE_VERSION } from './config/privacy';
import { User } from './models/User';
import { Exercise } from './models/Exercise';
import { FitnessProfile } from './models/FitnessProfile';
import { WorkoutPlan, type DayOfWeek, type ExperienceLevel, type FitnessGoal } from './models/WorkoutPlan';
import { WorkoutLog } from './models/WorkoutLog';
import { DecisionType } from './services/adaptation/adaptation.types';
import {
  PlanConstraintError,
  generateDeterministicPlan,
  rankSubstitutionCandidates,
  selectSplitForDays,
  type CatalogExerciseLike,
} from './services/planGenerator';
import {
  DETERMINISTIC_MODEL_NAME,
  isGeminiPlanGenerationEnabled,
} from './services/workoutPlan.service';

const catalogFixture: CatalogExerciseLike[] = [
  {
    key: 'Pushups',
    name: 'Push-Up',
    aliases: ['Pushups'],
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    equipment: 'No equipment',
    level: 'beginner',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Lower chest to floor and press up.'],
    reviewed: true,
  },
  {
    key: 'Dumbbell_Bench_Press',
    name: 'Dumbbell Bench Press',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    equipment: 'Dumbbells',
    level: 'beginner',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Press dumbbells from chest.'],
    reviewed: true,
  },
  {
    key: 'Dumbbell_Incline_Press',
    name: 'Dumbbell Incline Press',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    equipment: 'Dumbbells',
    level: 'intermediate',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Press dumbbells on an incline bench.'],
    reviewed: true,
  },
  {
    key: 'Barbell_Bench_Press',
    name: 'Barbell Bench Press',
    aliases: ['Bench Press'],
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    equipment: 'Barbell',
    level: 'intermediate',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Lower barbell to mid-chest and press up.'],
    reviewed: true,
  },
  {
    key: 'Bodyweight_Squat',
    name: 'Bodyweight Squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes', 'hamstrings'],
    equipment: 'No equipment',
    level: 'beginner',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Sit back and stand tall.'],
    reviewed: true,
  },
  {
    key: 'Dumbbell_Goblet_Squat',
    name: 'Dumbbell Goblet Squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes'],
    equipment: 'Dumbbells',
    level: 'beginner',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Hold dumbbell at chest and squat.'],
    reviewed: true,
  },
  {
    key: 'Inverted_Row',
    name: 'Inverted Row',
    primaryMuscles: ['lats', 'middle back'],
    secondaryMuscles: ['biceps'],
    equipment: 'No equipment',
    level: 'beginner',
    force: 'pull',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Pull chest to bar.'],
    reviewed: true,
  },
  {
    key: 'Dumbbell_Row',
    name: 'Dumbbell Row',
    primaryMuscles: ['lats', 'middle back'],
    secondaryMuscles: ['biceps'],
    equipment: 'Dumbbells',
    level: 'beginner',
    force: 'pull',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Row dumbbell to hip.'],
    reviewed: true,
  },
  {
    key: 'Plank',
    name: 'Plank',
    primaryMuscles: ['abdominals'],
    secondaryMuscles: ['shoulders'],
    equipment: 'No equipment',
    level: 'beginner',
    force: 'static',
    mechanic: 'isolation',
    category: 'core',
    instructions: ['Hold straight body line.'],
    reviewed: true,
  },
  {
    key: 'Hamstring_Stretch',
    name: 'Standing Hamstring Stretch',
    primaryMuscles: ['hamstrings'],
    secondaryMuscles: ['calves'],
    equipment: 'No equipment',
    level: 'beginner',
    force: 'static',
    mechanic: 'isolation',
    category: 'stretching',
    instructions: ['Hinge forward gently.'],
    reviewed: true,
  },
  {
    key: 'Jumping_Jacks',
    name: 'Jumping Jacks',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['calves', 'shoulders'],
    equipment: 'No equipment',
    level: 'beginner',
    force: 'push',
    mechanic: 'compound',
    category: 'cardio',
    instructions: ['Jump feet out and arms overhead.'],
    reviewed: true,
  },
  {
    key: 'Pullup',
    name: 'Pull-Up',
    primaryMuscles: ['lats'],
    secondaryMuscles: ['biceps'],
    equipment: 'Pull-up bar',
    level: 'intermediate',
    force: 'pull',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Pull chin over bar.'],
    reviewed: true,
  },
  {
    key: 'Band_Pushup',
    name: 'Band Resisted Push-Up',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['triceps'],
    equipment: 'Resistance bands',
    level: 'intermediate',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Perform push-up with band across back.'],
    reviewed: true,
  },
  // Unreviewed exercise — MUST NEVER be selected or offered
  {
    key: 'Unreviewed_Chest_Press',
    name: 'Unreviewed Super Press',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['triceps'],
    equipment: 'No equipment',
    level: 'beginner',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Should never appear.'],
    reviewed: false,
  },
  // Expert exercise — MUST NEVER be selected for beginner/intermediate
  {
    key: 'Expert_Planche_Pushup',
    name: 'Planche Push-Up',
    primaryMuscles: ['chest', 'shoulders'],
    secondaryMuscles: ['triceps'],
    equipment: 'No equipment',
    level: 'expert',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Advanced gymnastics press.'],
    reviewed: true,
  },
];

describe('Deterministic plan generator and similarity substitution (no API key)', () => {
  it('keeps Gemini feature flag disabled by default', () => {
    assert.equal(isGeminiPlanGenerationEnabled(), false);
  });

  it('selects appropriate splits for 1 through 7 available days', () => {
    const allDays: DayOfWeek[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
    assert.deepEqual(
      selectSplitForDays(allDays.slice(0, 1), 'general_fitness', 'beginner').map((d) => d.slot),
      ['full_body'],
    );
    assert.deepEqual(
      selectSplitForDays(allDays.slice(0, 2), 'strength', 'intermediate').map((d) => d.slot),
      ['upper', 'lower'],
    );
    assert.deepEqual(
      selectSplitForDays(allDays.slice(0, 3), 'strength', 'intermediate').map((d) => d.slot),
      ['push', 'pull', 'legs'],
    );
    assert.deepEqual(
      selectSplitForDays(allDays.slice(0, 3), 'general_fitness', 'beginner').map((d) => d.slot),
      ['full_body', 'full_body', 'full_body'],
    );
    assert.deepEqual(
      selectSplitForDays(allDays.slice(0, 4), 'strength', 'intermediate').map((d) => d.slot),
      ['upper', 'lower', 'upper', 'lower'],
    );
    assert.deepEqual(
      selectSplitForDays(allDays.slice(0, 5), 'strength', 'advanced').map((d) => d.slot),
      ['upper', 'lower', 'push', 'pull', 'legs'],
    );
    assert.deepEqual(
      selectSplitForDays(allDays.slice(0, 6), 'strength', 'advanced').map((d) => d.slot),
      ['push', 'pull', 'legs', 'push', 'pull', 'legs'],
    );
    assert.deepEqual(
      selectSplitForDays(allDays, 'general_fitness', 'intermediate').map((d) => d.slot),
      ['push', 'pull', 'legs', 'mobility', 'upper', 'lower', 'mobility'],
    );
  });

  it('generates valid normalized plans across many profile combinations with no API key', () => {
    const combinations: Array<{
      goal: FitnessGoal;
      experienceLevel: ExperienceLevel;
      trainingLocation: 'home' | 'gym' | 'both';
      equipment: string[];
      availableDays: DayOfWeek[];
      sessionDuration: number;
      excludedExercises: string[];
    }> = [
      { goal: 'general_fitness', experienceLevel: 'beginner', trainingLocation: 'home', equipment: ['No equipment'], availableDays: ['monday', 'wednesday', 'friday'], sessionDuration: 30, excludedExercises: [] },
      { goal: 'strength', experienceLevel: 'intermediate', trainingLocation: 'gym', equipment: ['Barbell', 'Dumbbells'], availableDays: ['monday', 'tuesday', 'thursday', 'friday'], sessionDuration: 60, excludedExercises: [] },
      { goal: 'strength', experienceLevel: 'beginner', trainingLocation: 'home', equipment: ['Dumbbells'], availableDays: ['monday', 'thursday'], sessionDuration: 45, excludedExercises: ['Push-Up'] },
      { goal: 'endurance', experienceLevel: 'beginner', trainingLocation: 'home', equipment: ['No equipment', 'Resistance bands'], availableDays: ['monday', 'wednesday', 'friday'], sessionDuration: 25, excludedExercises: [] },
      { goal: 'weight_management', experienceLevel: 'intermediate', trainingLocation: 'both', equipment: ['Dumbbells', 'Pull-up bar'], availableDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'], sessionDuration: 40, excludedExercises: [] },
      { goal: 'mobility', experienceLevel: 'beginner', trainingLocation: 'home', equipment: ['No equipment'], availableDays: ['tuesday', 'thursday', 'saturday'], sessionDuration: 20, excludedExercises: [] },
      { goal: 'sports_performance', experienceLevel: 'advanced', trainingLocation: 'gym', equipment: ['Barbell', 'Dumbbells', 'Pull-up bar'], availableDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], sessionDuration: 50, excludedExercises: ['Barbell Bench Press'] },
      { goal: 'general_fitness', experienceLevel: 'intermediate', trainingLocation: 'home', equipment: ['Barbell', 'Dumbbells'], availableDays: ['monday', 'wednesday'], sessionDuration: 35, excludedExercises: [] },
    ];

    for (const profile of combinations) {
      const result = generateDeterministicPlan(profile, catalogFixture, DecisionType.BASELINE);
      assert.equal(result.plan.goal, profile.goal);
      assert.equal(result.plan.experienceLevel, profile.experienceLevel);
      assert.equal(result.plan.days.length, 7);

      const trainingDays = result.plan.days.filter((d) => !d.restDay);
      assert.equal(trainingDays.length, profile.availableDays.length);

      for (const day of trainingDays) {
        assert.ok(day.exercises.length >= 1, `Expected exercises on ${day.dayName}`);
        assert.ok(day.estimatedDuration <= profile.sessionDuration, `Duration exceeded on ${day.dayName}`);

        for (const ex of day.exercises) {
          assert.notEqual(ex.exerciseKey, 'Unreviewed_Chest_Press');
          if (profile.experienceLevel !== 'advanced') {
            assert.notEqual(ex.exerciseKey, 'Expert_Planche_Pushup');
          }
          for (const excl of profile.excludedExercises) {
            assert.ok(!ex.name.toLowerCase().includes(excl.toLowerCase()));
          }
        }
      }
    }
  });

  it('applies BASELINE, PROGRESS, MAINTAIN, REDUCE, and MODIFY decisions deterministically', () => {
    const profile = {
      goal: 'strength' as const,
      experienceLevel: 'intermediate' as const,
      trainingLocation: 'gym',
      equipment: ['Barbell', 'Dumbbells'],
      availableDays: ['monday', 'wednesday', 'friday'] as DayOfWeek[],
      sessionDuration: 60,
      excludedExercises: [],
    };

    const baseline = generateDeterministicPlan(profile, catalogFixture, DecisionType.BASELINE);
    const progress = generateDeterministicPlan(profile, catalogFixture, DecisionType.PROGRESS);
    const maintain = generateDeterministicPlan(profile, catalogFixture, DecisionType.MAINTAIN);
    const reduce = generateDeterministicPlan(profile, catalogFixture, DecisionType.REDUCE);
    const modify = generateDeterministicPlan(profile, catalogFixture, DecisionType.MODIFY);

    const firstSets = (p: typeof baseline) => p.plan.days[0].exercises[0].sets ?? 0;
    const firstReps = (p: typeof baseline) => p.plan.days[0].exercises[0].reps ?? 0;

    assert.equal(firstSets(maintain), firstSets(baseline));
    assert.ok(firstSets(progress) > firstSets(baseline));
    assert.ok(firstReps(progress) > firstReps(baseline));
    assert.ok(firstSets(reduce) < firstSets(baseline));
    assert.ok(firstSets(modify) <= 3);
  });

  it('refuses to relax constraints when no reviewed exercises match or duration is too short', () => {
    const unreviewedOnly = catalogFixture.filter((e) => !e.reviewed);
    assert.throws(
      () =>
        generateDeterministicPlan(
          {
            goal: 'strength',
            experienceLevel: 'beginner',
            trainingLocation: 'home',
            equipment: ['No equipment'],
            availableDays: ['monday'],
            sessionDuration: 30,
            excludedExercises: [],
          },
          unreviewedOnly,
        ),
      (err) => err instanceof PlanConstraintError && err.code === 'nothing_reviewed',
    );

    // Exclude everything usable -> must fail instead of falling back to excluded exercises
    assert.throws(
      () =>
        generateDeterministicPlan(
          {
            goal: 'strength',
            experienceLevel: 'beginner',
            trainingLocation: 'home',
            equipment: ['No equipment'],
            availableDays: ['monday'],
            sessionDuration: 30,
            excludedExercises: catalogFixture.map((e) => e.name),
          },
          catalogFixture,
        ),
      (err) => err instanceof PlanConstraintError && err.code === 'no_match_for_profile',
    );

    // Impossibly short duration (1 minute) -> must fail loudly
    assert.throws(
      () =>
        generateDeterministicPlan(
          {
            goal: 'strength',
            experienceLevel: 'beginner',
            trainingLocation: 'home',
            equipment: ['No equipment'],
            availableDays: ['monday'],
            sessionDuration: 1,
            excludedExercises: [],
          },
          catalogFixture,
        ),
      (err) => err instanceof PlanConstraintError && err.code === 'constraints_unmet',
    );
  });

  it('ranks top 3 similar reviewed candidates excluding unreviewed, same-day, and unavailable equipment', () => {
    const candidates = rankSubstitutionCandidates(
      {
        exerciseKey: 'Barbell_Bench_Press',
        name: 'Barbell Bench Press',
        category: 'strength',
        equipment: 'barbell',
        sets: 4,
        reps: 8,
        restSeconds: 90,
      },
      catalogFixture,
      {
        goal: 'strength',
        experienceLevel: 'intermediate',
        trainingLocation: 'gym',
        equipment: ['Barbell', 'Dumbbells', 'Resistance bands'],
        availableDays: ['monday'],
        sessionDuration: 45,
        excludedExercises: [],
      },
      ['Push-Up'],
      { reason: 'equipment_unavailable', limit: 3 },
    );

    assert.equal(candidates.length, 3);
    assert.ok(candidates.every((c) => c.key !== 'Barbell_Bench_Press'));
    assert.ok(candidates.every((c) => c.key !== 'Unreviewed_Chest_Press'));
    assert.ok(candidates.every((c) => c.key !== 'Pushups')); // already on same day
    assert.ok(candidates[0].score >= candidates[1].score);
    assert.ok(candidates[1].score >= candidates[2].score);
    assert.equal(candidates[0].exercise.equipment, 'dumbbells');
  });
});

describe('Deterministic plan & substitution API endpoints (no API key)', () => {
  let mongoServer: MongoMemoryServer;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Exercise.syncIndexes();
  });

  after(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Exercise.deleteMany({}),
      FitnessProfile.deleteMany({}),
      WorkoutPlan.deleteMany({}),
      WorkoutLog.deleteMany({}),
    ]);
    await Exercise.insertMany(catalogFixture);
  });

  it('generates a plan, returns top 3 substitution candidates, and regenerates a day with no API key', async () => {
    const agent = request.agent(app);
    const ip = '198.51.100.240';

    const reg = await agent
      .post('/api/auth/register')
      .set('X-Forwarded-For', ip)
      .send({
        name: 'Det User',
        email: 'det@example.com',
        password: 'Password123!',
        ageConfirmed: true,
        privacyNoticeAccepted: true,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      });
    assert.equal(reg.status, 201);

    await FitnessProfile.create({
      userId: new mongoose.Types.ObjectId(reg.body.user.id),
      goal: 'strength',
      experienceLevel: 'intermediate',
      trainingLocation: 'gym',
      equipment: ['Barbell', 'Dumbbells', 'Resistance bands'],
      availableDays: ['monday', 'wednesday', 'friday'],
      sessionDuration: 45,
      preferredActivities: [],
      excludedExercises: [],
      sport: 'none',
    });

    const genRes = await agent
      .post('/api/plans/generate')
      .set('X-Forwarded-For', ip)
      .send({});
    assert.equal(genRes.status, 201);
    assert.equal(genRes.body.plan.aiMetadata.model, DETERMINISTIC_MODEL_NAME);
    assert.equal(genRes.body.plan.days.length, 7);

    const planId = genRes.body.plan._id;
    const originalExName = genRes.body.plan.days[0].exercises[0].name;

    const subRes = await agent
      .post(`/api/plans/${planId}/days/0/exercises/0/substitute`)
      .set('X-Forwarded-For', ip)
      .send({ reason: 'dont_prefer' });
    assert.equal(subRes.status, 200);
    assert.ok(Array.isArray(subRes.body.candidates));
    assert.ok(subRes.body.candidates.length >= 1 && subRes.body.candidates.length <= 3);
    assert.notEqual(subRes.body.exercise.name, originalExName);
    assert.equal(subRes.body.plan.aiMetadata.model, DETERMINISTIC_MODEL_NAME);

    const regenRes = await agent
      .post(`/api/plans/${planId}/days/0/regenerate`)
      .set('X-Forwarded-For', ip)
      .send({});
    assert.equal(regenRes.status, 200);
    assert.equal(regenRes.body.plan.aiMetadata.model, DETERMINISTIC_MODEL_NAME);
    assert.equal(regenRes.body.day.dayName, 'monday');
  });
});
