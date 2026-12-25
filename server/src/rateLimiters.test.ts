import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-jwt-secret';
process.env.NODE_ENV = 'test';

import app from './app';
import { User } from './models/User';
import { AuthService } from './services/authService';
import { createWorkoutLogLimiter } from './middleware/rateLimiters';

let mongoServer: MongoMemoryServer;

const createAuthenticatedCookie = async (email: string) => {
  const user = await User.create({
    name: 'Rate Limit User',
    email,
    passwordHash: 'hashed-password',
  });
  const token = AuthService.generateToken(user._id.toString());
  return { user, cookie: `token=${token}` };
};

describe('Rate limiting and trust proxy', () => {
  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  });

  after(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    await User.deleteMany({});
  });

  it('configures trust proxy = 1 for Render', () => {
    assert.equal(app.get('trust proxy'), 1);
  });

  it('excludes authenticated /api/workouts requests from the 100/15m global limiter', async () => {
    const { cookie } = await createAuthenticatedCookie('workout-skip@example.com');
    const clientIp = '198.51.100.10';

    for (let i = 0; i < 105; i += 1) {
      const res = await request(app)
        .get('/api/workouts')
        .set('X-Forwarded-For', clientIp)
        .set('Cookie', cookie);
      assert.equal(res.status, 200);
    }

    // Global IP quota for this IP must still be untouched after 105 workout requests.
    const healthRes = await request(app)
      .get('/api/health')
      .set('X-Forwarded-For', clientIp);
    assert.equal(healthRes.status, 200);
  });

  it('returns JSON { success: false, message } with 429 when global limiter is exceeded', async () => {
    const clientIp = '198.51.100.11';

    for (let i = 0; i < 100; i += 1) {
      const res = await request(app)
        .get('/api/health')
        .set('X-Forwarded-For', clientIp);
      assert.equal(res.status, 200);
    }

    const blocked = await request(app)
      .get('/api/health')
      .set('X-Forwarded-For', clientIp);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.success, false);
    assert.equal(typeof blocked.body.message, 'string');
    assert.ok(blocked.body.message.length > 0);
  });

  it('limits workout logging per user ID and returns JSON 429', async () => {
    const testApp = express();
    testApp.set('trust proxy', 1);
    testApp.use((req, _res, next) => {
      const uid = req.header('x-test-user-id') ?? 'user-1';
      req.user = { _id: uid } as never;
      next();
    });
    testApp.use(createWorkoutLogLimiter(3));
    testApp.put('/workouts/:id', (_req, res) => {
      res.json({ success: true });
    });

    const sharedIp = '198.51.100.12';
    for (let i = 0; i < 3; i += 1) {
      const ok = await request(testApp)
        .put('/workouts/abc')
        .set('X-Forwarded-For', sharedIp)
        .set('x-test-user-id', 'user-1');
      assert.equal(ok.status, 200);
    }

    const user1Blocked = await request(testApp)
      .put('/workouts/abc')
      .set('X-Forwarded-For', sharedIp)
      .set('x-test-user-id', 'user-1');
    assert.equal(user1Blocked.status, 429);
    assert.equal(user1Blocked.body.success, false);
    assert.equal(typeof user1Blocked.body.message, 'string');

    // Different user sharing the same IP is not blocked.
    const user2Ok = await request(testApp)
      .put('/workouts/abc')
      .set('X-Forwarded-For', sharedIp)
      .set('x-test-user-id', 'user-2');
    assert.equal(user2Ok.status, 200);
  });

  it('applies rate limiter returning JSON 429 to register and login', async () => {
    const regIp = '198.51.100.20';
    for (let i = 0; i < 10; i += 1) {
      const res = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', regIp)
        .send({ name: '', email: 'bad', password: '123' });
      assert.equal(res.status, 400);
    }
    const regBlocked = await request(app)
      .post('/api/auth/register')
      .set('X-Forwarded-For', regIp)
      .send({ name: '', email: 'bad', password: '123' });
    assert.equal(regBlocked.status, 429);
    assert.equal(regBlocked.body.success, false);
    assert.equal(typeof regBlocked.body.message, 'string');

    const loginIp = '198.51.100.21';
    for (let i = 0; i < 15; i += 1) {
      const res = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', loginIp)
        .send({ email: 'nobody@example.com', password: 'wrong' });
      assert.equal(res.status, 401);
    }
    const loginBlocked = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', loginIp)
      .send({ email: 'nobody@example.com', password: 'wrong' });
    assert.equal(loginBlocked.status, 429);
    assert.equal(loginBlocked.body.success, false);
    assert.equal(typeof loginBlocked.body.message, 'string');
  });

  it('applies rate limiters returning JSON 429 to substitute and regenerate', async () => {
    const { cookie } = await createAuthenticatedCookie('plan-limit@example.com');
    const missingPlanId = new mongoose.Types.ObjectId().toString();

    const subIp = '198.51.100.30';
    for (let i = 0; i < 20; i += 1) {
      const res = await request(app)
        .post(`/api/plans/${missingPlanId}/days/0/exercises/0/substitute`)
        .set('X-Forwarded-For', subIp)
        .set('Cookie', cookie)
        .send({ reason: 'equipment_unavailable' });
      assert.equal(res.status, 404);
    }
    const subBlocked = await request(app)
      .post(`/api/plans/${missingPlanId}/days/0/exercises/0/substitute`)
      .set('X-Forwarded-For', subIp)
      .set('Cookie', cookie)
      .send({ reason: 'equipment_unavailable' });
    assert.equal(subBlocked.status, 429);
    assert.equal(subBlocked.body.success, false);
    assert.equal(typeof subBlocked.body.message, 'string');

    const regenIp = '198.51.100.31';
    for (let i = 0; i < 10; i += 1) {
      const res = await request(app)
        .post(`/api/plans/${missingPlanId}/days/0/regenerate`)
        .set('X-Forwarded-For', regenIp)
        .set('Cookie', cookie)
        .send({});
      assert.equal(res.status, 404);
    }
    const regenBlocked = await request(app)
      .post(`/api/plans/${missingPlanId}/days/0/regenerate`)
      .set('X-Forwarded-For', regenIp)
      .set('Cookie', cookie)
      .send({});
    assert.equal(regenBlocked.status, 429);
    assert.equal(regenBlocked.body.success, false);
    assert.equal(typeof regenBlocked.body.message, 'string');
  });
});
