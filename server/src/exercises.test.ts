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
import { Exercise } from './models/Exercise';
import { FitnessProfile } from './models/FitnessProfile';
import { WorkoutPlan } from './models/WorkoutPlan';
import { WorkoutLog } from './models/WorkoutLog';
import {
  importFreeExerciseDbEntries,
  mapEquipmentToOnboarding,
  type FreeExerciseDbEntry,
} from './services/exerciseImport.service';
import {
  buildExerciseLookup,
  matchExerciseName,
  resolveExerciseKeysForNames,
} from './services/exerciseMatcher.service';
import { WorkoutPlanService } from './services/workoutPlan.service';
import { workoutLogService } from './services/workoutLog.service';

let mongoServer: MongoMemoryServer;
let ipCounter = 100;
const nextIp = () => `198.51.100.${ipCounter++}`;

const sampleDataset: FreeExerciseDbEntry[] = [
  {
    id: 'Barbell_Bench_Press_-_Medium_Grip',
    name: 'Barbell Bench Press - Medium Grip',
    force: 'push',
    level: 'beginner',
    mechanic: 'compound',
    equipment: 'barbell',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    instructions: ['Lie back on a flat bench.', 'Lower the bar to mid-chest and press up.'],
    category: 'strength',
    images: ['Barbell_Bench_Press_-_Medium_Grip/0.jpg', 'Barbell_Bench_Press_-_Medium_Grip/1.jpg'],
  },
  {
    id: 'Dumbbell_Goblet_Squat',
    name: 'Dumbbell Goblet Squat',
    force: 'push',
    level: 'beginner',
    mechanic: 'compound',
    equipment: 'dumbbell',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes'],
    instructions: ['Hold a dumbbell vertically at your chest and squat down.'],
    category: 'strength',
    images: ['Dumbbell_Goblet_Squat/0.jpg'],
  },
  {
    id: 'Pushups',
    name: 'Pushups',
    force: 'push',
    level: 'beginner',
    mechanic: 'compound',
    equipment: 'body only',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
    instructions: ['Keep body straight and lower chest toward floor.'],
    category: 'strength',
    images: ['Pushups/0.jpg'],
  },
  {
    id: 'Cable_Chest_Fly',
    name: 'Cable Chest Fly',
    force: 'push',
    level: 'intermediate',
    mechanic: 'isolation',
    equipment: 'cable',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders'],
    instructions: ['Bring cable handles together in front of chest.'],
    category: 'strength',
    images: ['Cable_Chest_Fly/0.jpg'],
  },
  {
    id: 'Kettlebell_Swing',
    name: 'Kettlebell Swing',
    force: 'pull',
    level: 'intermediate',
    mechanic: 'compound',
    equipment: 'kettlebells',
    primaryMuscles: ['hamstrings'],
    secondaryMuscles: ['glutes', 'lower back'],
    instructions: ['Hinge at hips and swing kettlebell to chest height.'],
    category: 'strength',
    images: ['Kettlebell_Swing/0.jpg'],
  },
  {
    id: 'Band_Pull_Apart',
    name: 'Band Pull Apart',
    force: 'pull',
    level: 'beginner',
    mechanic: 'isolation',
    equipment: 'bands',
    primaryMuscles: ['shoulders'],
    secondaryMuscles: ['middle back'],
    instructions: ['Pull band apart at shoulder height.'],
    category: 'strength',
  },
  {
    id: 'Leg_Press',
    name: 'Leg Press',
    force: 'push',
    level: 'beginner',
    mechanic: 'compound',
    equipment: 'machine',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes'],
    instructions: ['Press platform away with feet.'],
    category: 'strength',
  },
  {
    id: 'Standing_Hamstring_Stretch',
    name: 'Standing Hamstring Stretch',
    force: 'static',
    level: 'beginner',
    mechanic: null,
    equipment: null,
    primaryMuscles: ['hamstrings'],
    secondaryMuscles: ['calves'],
    instructions: ['Hinge forward gently to stretch hamstrings.'],
    category: 'stretching',
  },
];

describe('Exercise catalog, importer, API, and exerciseKey matching', () => {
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
  });

  it('maps free-exercise-db equipment to onboarding values and lists unmapped ones', () => {
    assert.deepEqual(mapEquipmentToOnboarding('dumbbell'), { equipment: 'Dumbbells' });
    assert.deepEqual(mapEquipmentToOnboarding('barbell'), { equipment: 'Barbell' });
    assert.deepEqual(mapEquipmentToOnboarding('body only'), { equipment: 'No equipment' });
    assert.deepEqual(mapEquipmentToOnboarding(null), { equipment: null, unmappedRaw: '(empty)' });
    assert.deepEqual(mapEquipmentToOnboarding('bands'), { equipment: 'Resistance bands' });
    assert.deepEqual(mapEquipmentToOnboarding('machine'), { equipment: 'Machines' });
    assert.deepEqual(mapEquipmentToOnboarding('cable'), {
      equipment: 'cable',
      unmappedRaw: 'cable',
    });
  });

  it('imports text metadata only, is repeatable, preserves manual fields, and reports unmapped equipment', async () => {
    const first = await importFreeExerciseDbEntries(sampleDataset);
    assert.equal(first.totalInput, 8);
    assert.equal(first.imported, 8);
    assert.equal(first.upserted, 8);
    assert.deepEqual(first.unmappedEquipment, [
      { name: '(empty)', count: 1 },
      { name: 'cable', count: 1 },
      { name: 'kettlebells', count: 1 },
    ]);

    const rawDoc = await Exercise.collection.findOne({ key: 'Barbell_Bench_Press_-_Medium_Grip' });
    assert.ok(rawDoc);
    assert.equal('images' in rawDoc, false);
    assert.equal(rawDoc.equipment, 'Barbell');
    assert.equal(rawDoc.reviewed, false);

    // Manually curate aliases, reviewed, and safetyNotes
    await Exercise.updateOne(
      { key: 'Barbell_Bench_Press_-_Medium_Grip' },
      {
        $set: {
          aliases: ['Bench Press'],
          reviewed: true,
          safetyNotes: 'Use spotter for heavy sets.',
        },
      },
    );

    // Second import is idempotent and preserves curated fields
    const second = await importFreeExerciseDbEntries(sampleDataset);
    assert.equal(second.upserted, 0);
    assert.equal(second.matched, 8);
    assert.equal(await Exercise.countDocuments({}), 8);

    const curated = await Exercise.findOne({ key: 'Barbell_Bench_Press_-_Medium_Grip' }).lean();
    assert.ok(curated);
    assert.deepEqual(curated.aliases, ['Bench Press']);
    assert.equal(curated.reviewed, true);
    assert.equal(curated.safetyNotes, 'Use spotter for heavy sets.');
  });

  it('serves GET /api/exercises with authentication, search, and filters', async () => {
    await importFreeExerciseDbEntries(sampleDataset);
    await Exercise.updateOne(
      { key: 'Pushups' },
      { $set: { aliases: ['Push-Up', 'Push Up'], reviewed: true } },
    );

    const unauth = await request(app).get('/api/exercises');
    assert.equal(unauth.status, 401);

    const agent = request.agent(app);
    const ip = nextIp();
    const reg = await agent
      .post('/api/auth/register')
      .set('X-Forwarded-For', ip)
      .send({
        name: 'Catalog User',
        email: 'catalog@example.com',
        password: 'Password123!',
        ageConfirmed: true,
        privacyNoticeAccepted: true,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      });
    assert.equal(reg.status, 201);

    // Search by alias
    const byAlias = await agent
      .get('/api/exercises?q=Push-Up')
      .set('X-Forwarded-For', ip);
    assert.equal(byAlias.status, 200);
    assert.equal(byAlias.body.success, true);
    assert.equal(byAlias.body.total, 1);
    assert.equal(byAlias.body.exercises[0].key, 'Pushups');

    // Filter by equipment + level + reviewed
    const filtered = await agent
      .get('/api/exercises?equipment=No%20equipment&category=strength&reviewed=true')
      .set('X-Forwarded-For', ip);
    assert.equal(filtered.status, 200);
    assert.equal(filtered.body.total, 1);
    assert.equal(filtered.body.exercises[0].key, 'Pushups');

    // Filter by muscle + force + pagination
    const chestPush = await agent
      .get('/api/exercises?muscle=chest&force=push&limit=2&offset=0')
      .set('X-Forwarded-For', ip);
    assert.equal(chestPush.status, 200);
    assert.equal(chestPush.body.total, 3);
    assert.equal(chestPush.body.exercises.length, 2);

    // Invalid query rejected with 400
    const badQuery = await agent
      .get('/api/exercises?limit=500')
      .set('X-Forwarded-For', ip);
    assert.equal(badQuery.status, 400);
    assert.equal(badQuery.body.success, false);
    assert.ok(Array.isArray(badQuery.body.errors));
  });

  it('matches AI names by normalised name or alias and logs/leaves uncertain matches empty', async () => {
    const lookup = buildExerciseLookup([
      { key: 'Barbell_Bench_Press_-_Medium_Grip', name: 'Barbell Bench Press - Medium Grip', aliases: ['Bench Press'] },
      { key: 'Pushups', name: 'Pushups', aliases: ['Push-Up'] },
      { key: 'Cable_Row', name: 'Seated Cable Row', aliases: ['Row'] },
      { key: 'Barbell_Row', name: 'Bent Over Barbell Row', aliases: ['Row'] },
    ]);

    assert.deepEqual(matchExerciseName('bench press', lookup), {
      exerciseKey: 'Barbell_Bench_Press_-_Medium_Grip',
      status: 'matched',
    });
    assert.deepEqual(matchExerciseName('  Push Up ', lookup), {
      exerciseKey: 'Pushups',
      status: 'matched',
    });
    // Ambiguous alias shared by two exercises -> never guesses
    assert.deepEqual(matchExerciseName('Row', lookup), { status: 'ambiguous' });
    // Unmatched name -> never guesses
    assert.deepEqual(matchExerciseName('Goblet Squat', lookup), { status: 'unmatched' });

    const warnings: string[] = [];
    const oldWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(' '));
    };

    try {
      const resolved = resolveExerciseKeysForNames(
        ['Bench Press', 'Row', 'Unknown Mystery Exercise'],
        lookup,
        'test-context',
      );
      assert.equal(resolved.get('Bench Press'), 'Barbell_Bench_Press_-_Medium_Grip');
      assert.equal(resolved.get('Row'), undefined);
      assert.equal(resolved.get('Unknown Mystery Exercise'), undefined);
      assert.equal(warnings.length, 2);
      assert.ok(warnings.some((w) => w.includes('ambiguous') && w.includes('Row')));
      assert.ok(warnings.some((w) => w.includes('unmatched') && w.includes('Unknown Mystery Exercise')));
    } finally {
      console.warn = oldWarn;
    }
  });

  it('attaches exerciseKey to generated plan exercises and copies it to started workout logs', async () => {
    await importFreeExerciseDbEntries(sampleDataset);
    await Exercise.updateOne(
      { key: 'Pushups' },
      { $set: { aliases: ['Push-Up'] } },
    );

    const user = await User.create({
      name: 'Plan User',
      email: 'plan-keys@example.com',
      passwordHash: 'hash',
    });
    const userId = user._id.toString();

    await FitnessProfile.create({
      userId: user._id,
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

    const days = [
      'monday',
      'tuesday',
      'wednesday',
      'thursday',
      'friday',
      'saturday',
      'sunday',
    ].map((dayName, dayIndex) =>
      dayIndex === 0
        ? {
            dayIndex,
            dayName,
            focus: 'Upper Body',
            estimatedDuration: 30,
            restDay: false,
            exercises: [
              {
                name: 'Push Up',
                category: 'strength',
                equipment: 'bodyweight',
                sets: 3,
                reps: 10,
                restSeconds: 60,
                instructions: 'Do push ups.',
              },
              {
                name: 'Custom Unlisted Drill',
                category: 'strength',
                equipment: 'bodyweight',
                sets: 2,
                reps: 12,
                restSeconds: 60,
                instructions: 'Perform drill.',
              },
            ],
          }
        : {
            dayIndex,
            dayName,
            focus: 'Rest',
            estimatedDuration: 0,
            restDay: true,
            exercises: [],
          },
    );

    const planService = new WorkoutPlanService(async () => ({
      data: {
        title: 'Keyed Plan',
        summary: 'Plan testing exerciseKey matching',
        goal: 'strength',
        experienceLevel: 'beginner',
        totalWeeks: 1,
        weekNumber: 1,
        days,
      },
      model: 'gemini-2.5-flash',
      durationMs: 50,
    }));

    const warnings: string[] = [];
    const oldWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(' '));
    };

    let plan: Awaited<ReturnType<typeof planService.generateForUser>>;
    try {
      plan = await planService.generateForUser(userId);
    } finally {
      console.warn = oldWarn;
    }

    assert.equal(plan.days[0].exercises[0].exerciseKey, 'Pushups');
    assert.equal(plan.days[0].exercises[1].exerciseKey, undefined);
    assert.ok(warnings.some((w) => w.includes('Custom Unlisted Drill')));

    const log = await workoutLogService.startWorkout(userId, plan._id.toString(), 0);
    assert.equal(log.exercises[0].exerciseKey, 'Pushups');
    assert.equal(log.exercises[1].exerciseKey, undefined);
  });
});
