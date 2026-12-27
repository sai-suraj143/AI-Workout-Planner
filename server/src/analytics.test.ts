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
import { WorkoutPlan } from './models/WorkoutPlan';
import { WorkoutLog } from './models/WorkoutLog';
import {
  computeStreaksFromDates,
  formatDateInTimeZone,
  getSummary,
  mapRangeToCutoff,
} from './services/analyticsService';

let mongoServer: MongoMemoryServer;
let ipCounter = 210;
const nextIp = () => `203.0.113.${ipCounter++}`;

describe('Analytics range scoping, time zones, grouping, trends, and plateaus', () => {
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
      WorkoutPlan.deleteMany({}),
      WorkoutLog.deleteMany({}),
    ]);
  });

  it('computes streaks and day boundaries in the user time zone and deduplicates same-day logs', () => {
    // 2026-12-25T20:00:00Z is 2026-12-26 01:30 in Asia/Kolkata (+05:30), but 2026-12-25 in UTC.
    const lateUtc = new Date('2026-12-25T20:00:00Z');
    assert.equal(formatDateInTimeZone(lateUtc, 'UTC'), '2026-12-25');
    assert.equal(formatDateInTimeZone(lateUtc, 'Asia/Kolkata'), '2026-12-26');

    const now = new Date('2026-12-26T02:00:00Z'); // Dec 26 in both UTC and IST
    const completedDates = [
      new Date('2026-12-24T10:00:00Z'), // Dec 24 IST & UTC
      new Date('2026-12-24T15:00:00Z'), // duplicate same day
      new Date('2026-12-25T10:00:00Z'), // Dec 25 IST & UTC
      lateUtc,                          // Dec 26 IST, Dec 25 UTC
    ];

    const istStreak = computeStreaksFromDates(completedDates, 'Asia/Kolkata', now);
    assert.deepEqual(istStreak, { currentStreak: 3, longestStreak: 3 });

    const utcStreak = computeStreaksFromDates(completedDates, 'UTC', now);
    assert.deepEqual(utcStreak, { currentStreak: 0, longestStreak: 2 });
  });

  it('applies date range to every metric, mixes old/new logs, computes strength trends, weekly muscle sets, and plateau flags', async () => {
    const user = await User.create({
      name: 'Analytics User',
      email: 'analytics@example.com',
      passwordHash: 'hash',
    });
    const otherUser = await User.create({
      name: 'Other User',
      email: 'other-analytics@example.com',
      passwordHash: 'hash',
    });
    const planId = new mongoose.Types.ObjectId();

    await Exercise.create({
      key: 'Barbell_Bench_Press',
      name: 'Barbell Bench Press',
      aliases: ['Bench Press'],
      primaryMuscles: ['chest'],
      secondaryMuscles: ['triceps'],
      equipment: 'Barbell',
      level: 'beginner',
      force: 'push',
      mechanic: 'compound',
      category: 'strength',
      instructions: ['Press the bar.'],
      reviewed: true,
    });

    const now = new Date('2026-12-26T12:00:00Z');
    const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

    // Log outside 30d range (45 days ago) — must be excluded from ALL 30d metrics
    await WorkoutLog.collection.insertOne({
      userId: user._id,
      planId,
      planDayId: 'old-day',
      dayIndex: 0,
      workoutDate: daysAgo(45),
      dayName: 'monday',
      focus: 'Out of Range',
      plannedDuration: 90,
      actualDuration: 90,
      status: 'completed',
      exercises: [
        {
          _id: new mongoose.Types.ObjectId(),
          exerciseId: '',
          exerciseName: 'Barbell Bench Press',
          plannedSets: 3,
          plannedReps: 8,
          actualSets: 3,
          actualReps: 8,
          completed: true,
          skipped: false,
        },
      ],
      startedAt: daysAgo(45),
      completedAt: daysAgo(45),
    });

    // Abandoned log inside 30d range
    await WorkoutLog.collection.insertOne({
      userId: user._id,
      planId,
      planDayId: 'abandoned',
      dayIndex: 0,
      workoutDate: daysAgo(3),
      dayName: 'wednesday',
      focus: 'Abandoned Day',
      plannedDuration: 45,
      actualDuration: 15,
      status: 'abandoned',
      exercises: [],
      startedAt: daysAgo(3),
    });

    // Another user's log inside range — must never leak
    await WorkoutLog.collection.insertOne({
      userId: otherUser._id,
      planId,
      planDayId: 'other',
      dayIndex: 0,
      workoutDate: daysAgo(1),
      dayName: 'friday',
      focus: 'Other User',
      plannedDuration: 60,
      actualDuration: 60,
      status: 'completed',
      exercises: [],
      startedAt: daysAgo(1),
      completedAt: daysAgo(1),
    });

    // Legacy v1 completed log (no exerciseKey, no sets) inside 30d range (25 days ago)
    await WorkoutLog.collection.insertOne({
      userId: user._id,
      planId,
      planDayId: 'legacy-v1',
      dayIndex: 0,
      workoutDate: daysAgo(25),
      dayName: 'tuesday',
      focus: 'Legacy Session',
      plannedDuration: 40,
      actualDuration: 40,
      status: 'completed',
      exercises: [
        {
          _id: new mongoose.Types.ObjectId(),
          exerciseId: '',
          exerciseName: 'Barbell Bench Press',
          plannedSets: 3,
          plannedReps: 5,
          actualSets: 3,
          actualReps: 5,
          completed: true,
          skipped: false,
        },
      ],
      startedAt: daysAgo(25),
      completedAt: daysAgo(25),
    });

    // 6 v2 completed logs over 24 days (flat 100kg x 5 -> plateau!)
    for (const d of [24, 20, 15, 10, 5, 0]) {
      await WorkoutLog.collection.insertOne({
        schemaVersion: 2,
        userId: user._id,
        planId,
        planDayId: `v2-${d}`,
        dayIndex: 0,
        workoutDate: daysAgo(d),
        dayName: 'monday',
        focus: 'Upper Strength',
        plannedDuration: 45,
        actualDuration: 42,
        status: 'completed',
        exercises: [
          {
            _id: new mongoose.Types.ObjectId(),
            exerciseId: '',
            exerciseKey: 'Barbell_Bench_Press',
            exerciseName: 'Bench Press',
            plannedSets: 3,
            plannedReps: 5,
            sets: [
              { setNumber: 1, weightKg: 100, actualReps: 5, rpe: 8, completed: true },
              { setNumber: 2, weightKg: 100, actualReps: 5, rpe: 8, completed: true },
              { setNumber: 3, weightKg: 100, actualReps: 5, rpe: 8.5, completed: true },
            ],
            completed: true,
            skipped: false,
          },
        ],
        startedAt: daysAgo(d),
        completedAt: daysAgo(d),
      });
    }

    const cutoff30d = mapRangeToCutoff('30d', 'UTC', now);
    const summary30 = await getSummary(user._id.toString(), '30d', cutoff30d, 'UTC', now);

    // Excludes the 45-day-old log and other user's log
    assert.equal(summary30.completedWorkouts, 7); // 1 legacy + 6 v2
    assert.equal(summary30.abandonedWorkouts, 1);
    assert.equal(summary30.totalWorkouts, 8);
    assert.equal(summary30.totalPlannedMinutes, 40 + 6 * 45);
    assert.equal(summary30.totalActualMinutes, 40 + 6 * 42);
    assert.equal(summary30.recentActivity.length, 5);
    assert.ok(summary30.recentActivity.every((a) => a.focus !== 'Out of Range'));
    assert.ok(summary30.streaks.currentStreak >= 1);

    // Grouped by exerciseKey for v2 and name fallback for legacy v1
    assert.ok(summary30.exercisePerformance.some((e) => e.exerciseKey === 'Barbell_Bench_Press'));
    assert.ok(
      summary30.exercisePerformance.some(
        (e) => !e.exerciseKey && e.groupKey === 'barbell bench press',
      ),
    );

    // Strength trend + plateau flag
    const benchTrend = summary30.strengthTrends.find((t) => t.exerciseKey === 'Barbell_Bench_Press');
    assert.ok(benchTrend);
    assert.equal(benchTrend.isEstimate, true);
    assert.equal(benchTrend.points.length, 6);
    assert.equal(benchTrend.plateau.isPlateau, true);
    assert.equal(summary30.plateauFlags.length, 1);
    assert.equal(summary30.plateauFlags[0].exerciseKey, 'Barbell_Bench_Press');

    // Weekly sets per muscle (chest has completed sets from both legacy and v2 logs)
    const chestTotalSets = summary30.weeklySetsPerMuscle
      .filter((row) => row.muscle === 'chest')
      .reduce((sum, row) => sum + row.sets, 0);
    assert.equal(chestTotalSets, 3 + 6 * 3); // 1 legacy * 3 + 6 v2 * 3 = 21

    // 7d range only includes logs from the last 7 days (daysAgo 0, 5, and abandoned 3)
    const cutoff7d = mapRangeToCutoff('7d', 'UTC', now);
    const summary7 = await getSummary(user._id.toString(), '7d', cutoff7d, 'UTC', now);
    assert.equal(summary7.completedWorkouts, 2);
    assert.equal(summary7.abandonedWorkouts, 1);
    assert.equal(summary7.totalWorkouts, 3);
    assert.equal(summary7.plateauFlags.length, 0);
  });

  it('validates range and tz query parameters on GET /api/analytics', async () => {
    const agent = request.agent(app);
    const ip = nextIp();
    const reg = await agent
      .post('/api/auth/register')
      .set('X-Forwarded-For', ip)
      .send({
        name: 'TZ User',
        email: 'tz@example.com',
        password: 'Password123!',
        ageConfirmed: true,
        privacyNoticeAccepted: true,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      });
    assert.equal(reg.status, 201);

    const badTz = await agent
      .get('/api/analytics?range=7d&tz=Not/A_Zone')
      .set('X-Forwarded-For', ip);
    assert.equal(badTz.status, 400);
    assert.equal(badTz.body.success, false);
    assert.ok(Array.isArray(badTz.body.errors));

    const badRange = await agent
      .get('/api/analytics?range=0d')
      .set('X-Forwarded-For', ip);
    assert.equal(badRange.status, 400);

    const ok = await agent
      .get('/api/analytics?range=30d&tz=Asia/Kolkata')
      .set('X-Forwarded-For', ip);
    assert.equal(ok.status, 200);
    assert.equal(ok.body.success, true);
    assert.equal(ok.body.analytics.timeZone, 'Asia/Kolkata');
    assert.deepEqual(ok.body.analytics.streaks, { currentStreak: 0, longestStreak: 0 });
    assert.deepEqual(ok.body.analytics.strengthTrends, []);
    assert.deepEqual(ok.body.analytics.weeklySetsPerMuscle, []);
    assert.deepEqual(ok.body.analytics.plateauFlags, []);
  });
});
