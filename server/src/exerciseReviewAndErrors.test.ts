import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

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
import { WorkoutPlan } from './models/WorkoutPlan';
import {
  EQUIPMENT_KEY_OVERRIDES,
  importFreeExerciseDbEntries,
  mapEquipmentToOnboarding,
  type FreeExerciseDbEntry,
} from './services/exerciseImport.service';
import {
  applyReviewApprovals,
  buildCoverageReport,
  buildStarterShortlist,
} from './services/exerciseReview.service';
import {
  generateDeterministicPlan,
  normalizeEquipmentToken,
  type CatalogExerciseLike,
} from './services/planGenerator';
import { DecisionType } from './services/adaptation/adaptation.types';

let mongoServer: MongoMemoryServer;
let ipCounter = 10;
const nextIp = () => `198.51.100.${ipCounter++}`;

const reviewCatalogFixture: CatalogExerciseLike[] = [
  {
    key: 'Pushups',
    name: 'Push-Up',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['triceps'],
    equipment: 'No equipment',
    level: 'beginner',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Lower chest to floor.'],
    reviewed: true,
  },
  {
    key: 'Bodyweight_Squat',
    name: 'Bodyweight Squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes'],
    equipment: 'No equipment',
    level: 'beginner',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Sit hips back and down.'],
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
    key: 'Dumbbell_Row',
    name: 'Dumbbell Row',
    primaryMuscles: ['lats'],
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
    key: 'Dumbbell_Press',
    name: 'Dumbbell Bench Press',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['triceps'],
    equipment: 'Dumbbells',
    level: 'intermediate',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Press dumbbells up.'],
    reviewed: true,
  },
  {
    key: 'Pullups',
    name: 'Pullups',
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
    key: 'Barbell_Squat',
    name: 'Barbell Squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes'],
    equipment: 'Barbell',
    level: 'intermediate',
    force: 'push',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Squat with barbell.'],
    reviewed: true,
  },
  {
    key: 'Barbell_Deadlift_Expert',
    name: 'Deficit Barbell Deadlift',
    primaryMuscles: ['hamstrings'],
    secondaryMuscles: ['lower back', 'glutes'],
    equipment: 'Barbell',
    level: 'expert',
    force: 'pull',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Lift barbell from deficit.'],
    reviewed: true,
  },
  {
    key: 'Cable_Row',
    name: 'Seated Cable Row',
    primaryMuscles: ['middle back'],
    secondaryMuscles: ['biceps'],
    equipment: 'cable',
    level: 'beginner',
    force: 'pull',
    mechanic: 'compound',
    category: 'strength',
    instructions: ['Pull cable handle to torso.'],
    reviewed: true,
  },
];

describe('Exercise overrides, review workflow, coverage report, and distinct 503/422 errors', () => {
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
    ]);
  });

  it('never maps unmapped or empty equipment to bodyweight', () => {
    assert.deepEqual(mapEquipmentToOnboarding(null), { equipment: null, unmappedRaw: '(empty)' });
    assert.deepEqual(mapEquipmentToOnboarding(''), { equipment: null, unmappedRaw: '(empty)' });
    assert.deepEqual(mapEquipmentToOnboarding('cable'), { equipment: 'cable', unmappedRaw: 'cable' });
    assert.deepEqual(mapEquipmentToOnboarding('body only'), { equipment: 'No equipment' });

    assert.equal(normalizeEquipmentToken(null), 'unmapped');
    assert.equal(normalizeEquipmentToken(''), 'unmapped');
    assert.equal(normalizeEquipmentToken('cable'), 'cable');
    assert.equal(normalizeEquipmentToken('No Equipment'), 'bodyweight');
    assert.equal(normalizeEquipmentToken('body only'), 'bodyweight');
  });

  it('re-tags mistagged body-only exercises and preserves manualOverrides and reviewed on re-import', async () => {
    const entries: FreeExerciseDbEntry[] = [
      { id: 'Pullups', name: 'Pullups', equipment: 'body only', level: 'beginner', force: 'pull', category: 'strength', primaryMuscles: ['lats'], instructions: ['Pull up on bar.'] },
      { id: 'Chin-Up', name: 'Chin-Up', equipment: 'body only', level: 'beginner', force: 'pull', category: 'strength', primaryMuscles: ['lats'], instructions: ['Pull chin over bar.'] },
      { id: 'Bench_Dips', name: 'Bench Dips', equipment: 'body only', level: 'beginner', force: 'push', category: 'strength', primaryMuscles: ['triceps'], instructions: ['Dip off bench.'] },
      { id: 'Decline_Crunch', name: 'Decline Crunch', equipment: 'body only', level: 'beginner', force: 'pull', category: 'strength', primaryMuscles: ['abdominals'], instructions: ['Use decline bench.'] },
      { id: 'Incline_Push-Up', name: 'Incline Push-Up', equipment: 'body only', level: 'beginner', force: 'push', category: 'strength', primaryMuscles: ['chest'], instructions: ['Hands on bench.'] },
      { id: 'Push-Ups_With_Feet_Elevated', name: 'Push-Ups With Feet Elevated', equipment: 'body only', level: 'beginner', force: 'push', category: 'strength', primaryMuscles: ['chest'], instructions: ['Feet on bench.'] },
      { id: 'Step-up_with_Knee_Raise', name: 'Step-up with Knee Raise', equipment: 'body only', level: 'beginner', force: 'push', category: 'strength', primaryMuscles: ['quadriceps'], instructions: ['Step up on box.'] },
      { id: 'Hyperextensions_With_No_Hyperextension_Bench', name: 'Hyperextensions With No Hyperextension Bench', equipment: 'body only', level: 'intermediate', force: 'pull', category: 'strength', primaryMuscles: ['lower back'], instructions: ['Slide down to edge of flat bench.'] },
      { id: 'Close-Grip_Push-Up_off_of_a_Dumbbell', name: 'Close-Grip Push-Up off of a Dumbbell', equipment: 'body only', level: 'intermediate', force: 'push', category: 'strength', primaryMuscles: ['triceps'], instructions: ['Hands on dumbbell.'] },
      { id: 'Natural_Glute_Ham_Raise', name: 'Natural Glute Ham Raise', equipment: 'body only', level: 'intermediate', force: 'pull', category: 'strength', primaryMuscles: ['hamstrings'], instructions: ['Use lat pulldown pad.'] },
      { id: 'Standing_Towel_Triceps_Extension', name: 'Standing Towel Triceps Extension', equipment: 'body only', level: 'beginner', force: 'push', category: 'strength', primaryMuscles: ['triceps'], instructions: ['Hold towel with partner.'] },
    ];

    const first = await importFreeExerciseDbEntries(entries);
    assert.equal(first.equipmentOverridesApplied, Object.keys(entries).length);

    for (const entry of entries) {
      const id = entry.id as string;
      const saved = await Exercise.findOne({ key: id }).lean();
      assert.ok(saved);
      assert.equal(saved.equipment, EQUIPMENT_KEY_OVERRIDES[id], `Mismatch for ${id}`);
      assert.equal(saved.reviewed, false);
    }

    // Apply approval ONLY to Pullups with a manual level edit and safety note
    const applyResult = await applyReviewApprovals([
      {
        key: 'Pullups',
        approved: true,
        level: 'intermediate',
        safetyNotes: 'Avoid swinging.',
        aliases: ['Pull-Up'],
      },
      {
        key: 'Chin-Up',
        approved: false,
        level: 'advanced',
      },
    ]);
    assert.equal(applyResult.approved, 1);
    assert.equal(applyResult.skippedNotApproved, 1);

    // Re-running import MUST NOT reset reviewed, level (in manualOverrides), aliases, or safetyNotes
    await importFreeExerciseDbEntries(entries);
    const pullups = await Exercise.findOne({ key: 'Pullups' }).lean();
    assert.ok(pullups);
    assert.equal(pullups.reviewed, true);
    assert.equal(pullups.level, 'intermediate');
    assert.deepEqual(pullups.manualOverrides, ['level']);
    assert.equal(pullups.safetyNotes, 'Avoid swinging.');
    assert.deepEqual(pullups.aliases, ['Pull-Up']);

    const chinups = await Exercise.findOne({ key: 'Chin-Up' }).lean();
    assert.ok(chinups);
    assert.equal(chinups.reviewed, false);
    assert.equal(chinups.level, 'beginner');
  });

  it('excludes plyometrics/olympic/strongman, flags missing safetyNotes, keeps approved=false, and reports coverage gaps', () => {
    const rawCatalog: CatalogExerciseLike[] = [
      ...reviewCatalogFixture.map((e) => ({ ...e, reviewed: false, safetyNotes: undefined })),
      { key: 'Box_Jump', name: 'Box Jump', primaryMuscles: ['quadriceps'], equipment: 'No equipment', level: 'beginner', force: 'push', mechanic: 'compound', category: 'plyometrics', instructions: ['Jump.'], reviewed: false },
      { key: 'Clean_And_Jerk', name: 'Clean and Jerk', primaryMuscles: ['quadriceps'], equipment: 'Barbell', level: 'expert', force: 'pull', mechanic: 'compound', category: 'olympic weightlifting', instructions: ['Lift.'], reviewed: false },
      { key: 'Tire_Flip', name: 'Tire Flip', primaryMuscles: ['quadriceps'], equipment: 'Other', level: 'expert', force: 'pull', mechanic: 'compound', category: 'strongman', instructions: ['Flip.'], reviewed: false },
    ];

    const { items, coverage } = buildStarterShortlist(rawCatalog, 50);
    assert.ok(items.every((item) => item.approved === false));
    assert.ok(items.every((item) => item.safetyNotes === null));
    assert.ok(items.every((item) => item.flags.includes('missing_safety_notes')));
    assert.ok(items.every((item) => !['plyometrics', 'olympic weightlifting', 'strongman'].includes(item.category)));
    assert.ok(items.every((item) => item.key !== 'Cable_Row')); // unmapped equipment excluded from shortlist

    const bwProfile = coverage.profiles.find((p) => p.profileId === 'beginner_home_bodyweight');
    assert.ok(bwProfile);
    assert.equal(bwProfile.byForce.pull, 0);
    assert.ok(bwProfile.gaps.some((g) => /Low pulling coverage/.test(g)));

    const strictCoverage = buildCoverageReport(rawCatalog);
    assert.equal(strictCoverage.reviewedExercises, 0);
    assert.ok(strictCoverage.profiles.every((p) => p.eligibleTotal === 0));
  });

  it('returns 503 for library_empty, 503 for nothing_reviewed, and 422 for no_match_for_profile', async () => {
    const agent = request.agent(app);
    const ip = nextIp();
    const reg = await agent
      .post('/api/auth/register')
      .set('X-Forwarded-For', ip)
      .send({
        name: 'Err User',
        email: 'errors@example.com',
        password: 'Password123!',
        ageConfirmed: true,
        privacyNoticeAccepted: true,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      });
    assert.equal(reg.status, 201);

    await FitnessProfile.create({
      userId: new mongoose.Types.ObjectId(reg.body.user.id),
      goal: 'strength',
      experienceLevel: 'beginner',
      trainingLocation: 'home',
      equipment: ['No equipment'],
      availableDays: ['monday'],
      sessionDuration: 30,
      preferredActivities: [],
      excludedExercises: [],
      sport: 'none',
    });

    // 1. library_empty -> 503
    const emptyRes = await agent.post('/api/plans/generate').set('X-Forwarded-For', ip).send({});
    assert.equal(emptyRes.status, 503);
    assert.equal(emptyRes.body.code, 'library_empty');

    // 2. nothing_reviewed -> 503
    await Exercise.create({ ...reviewCatalogFixture[0], reviewed: false });
    const unreviewedRes = await agent.post('/api/plans/generate').set('X-Forwarded-For', ip).send({});
    assert.equal(unreviewedRes.status, 503);
    assert.equal(unreviewedRes.body.code, 'nothing_reviewed');

    // 3. no_match_for_profile -> 422 (only reviewed exercise is barbell/intermediate)
    await Exercise.create({ ...reviewCatalogFixture[6], reviewed: true });
    const mismatchRes = await agent.post('/api/plans/generate').set('X-Forwarded-For', ip).send({});
    assert.equal(mismatchRes.status, 422);
    assert.equal(mismatchRes.body.code, 'no_match_for_profile');
  });

  it('generates valid plans for bodyweight beginner, home dumbbells, and gym advanced profiles', () => {
    // Bodyweight-only beginner at home
    const bwPlan = generateDeterministicPlan(
      {
        goal: 'general_fitness',
        experienceLevel: 'beginner',
        trainingLocation: 'home',
        equipment: ['No equipment'],
        availableDays: ['monday', 'wednesday', 'friday'],
        sessionDuration: 30,
        excludedExercises: [],
      },
      reviewCatalogFixture,
      DecisionType.BASELINE,
    );
    const bwExercises = bwPlan.plan.days.flatMap((d) => d.exercises);
    assert.ok(bwExercises.length > 0);
    assert.ok(bwExercises.every((e) => e.equipment === 'bodyweight'));
    assert.ok(bwExercises.every((e) => e.exerciseKey !== 'Pullups'));
    assert.ok(bwExercises.every((e) => e.exerciseKey !== 'Cable_Row'));

    // Home with dumbbells
    const homeDbPlan = generateDeterministicPlan(
      {
        goal: 'general_fitness',
        experienceLevel: 'beginner',
        trainingLocation: 'home',
        equipment: ['No Equipment', 'dumbbells'],
        availableDays: ['monday', 'wednesday'],
        sessionDuration: 30,
        excludedExercises: [],
      },
      reviewCatalogFixture,
      DecisionType.BASELINE,
    );
    const dbExercises = homeDbPlan.plan.days.flatMap((d) => d.exercises);
    assert.ok(dbExercises.some((e) => e.equipment === 'dumbbells'));
    assert.ok(dbExercises.every((e) => e.equipment === 'bodyweight' || e.equipment === 'dumbbells'));
    assert.ok(dbExercises.every((e) => e.exerciseKey !== 'Pullups'));
    assert.ok(dbExercises.every((e) => e.exerciseKey !== 'Barbell_Squat'));

    // Gym advanced: includes beginner, intermediate, AND expert reviewed exercises
    const gymAdvPlan = generateDeterministicPlan(
      {
        goal: 'strength',
        experienceLevel: 'advanced',
        trainingLocation: 'gym',
        equipment: ['No equipment', 'Dumbbells', 'Pull-up bar', 'Barbell'],
        availableDays: ['monday', 'tuesday', 'thursday', 'friday'],
        sessionDuration: 60,
        excludedExercises: [],
      },
      reviewCatalogFixture,
      DecisionType.BASELINE,
    );
    const advKeys = new Set(gymAdvPlan.plan.days.flatMap((d) => d.exercises.map((e) => e.exerciseKey)));
    assert.ok(advKeys.has('Barbell_Deadlift_Expert'));
    assert.ok(advKeys.has('Barbell_Squat'));
    assert.ok(!advKeys.has('Cable_Row')); // unmapped equipment not selected
  });
});
