import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { errorHandler } from '../src/middleware/error-handler.js';
import { requireAuth, requireRole } from '../src/middleware/auth.js';
import { requestId } from '../src/middleware/request-id.js';
import { User } from '../src/models/user.model.js';
import { createUserRepository } from '../src/repositories/user.repository.js';
import { createAuthService } from '../src/services/auth.service.js';
import { createJwtService } from '../src/services/jwt.service.js';
import { createPasswordService } from '../src/services/password.service.js';
import { createLogger } from '../src/config/logger.js';

const mongoUri =
  process.env.MONGODB_TEST_URI ??
  'mongodb://localhost:27017/krikbuzz_test?replicaSet=rs0';
const jwtSecret = 'phase-two-test-secret-that-is-longer-than-32-characters';
const logger = createLogger({ level: 'silent' });
let userRepository;
let jwtService;
let authService;
let app;

function authDependencies(overrides = {}) {
  return { authService, jwtService, userRepository, ...overrides };
}

async function createFan(email = 'fan@example.com') {
  const response = await request(app)
    .post('/api/auth/signup')
    .send({ name: 'Anuj', email, password: 'StrongPassword123' });
  expect(response.status).toBe(201);
  return response.body;
}

beforeAll(async () => {
  if (!new URL(mongoUri).pathname.toLowerCase().includes('_test'))
    throw new Error(
      'Refusing to run auth integration tests outside a _test database',
    );
  await mongoose.connect(mongoUri);
  await User.init();
  userRepository = createUserRepository(User);
  jwtService = createJwtService({ secret: jwtSecret, expiresIn: '1d' });
  authService = createAuthService({
    userRepository,
    passwordService: createPasswordService({ rounds: 4 }),
    jwtService,
  });
  app = createApp({
    config: { CLIENT_URL: 'http://localhost:5173', LOG_LEVEL: 'silent' },
    logger,
    readinessService: {
      check: async () => ({
        ready: true,
        dependencies: { mongodb: 'ok', redis: 'ok' },
      }),
    },
    authDependencies: authDependencies(),
  });
});

beforeEach(async () => {
  await User.deleteMany({});
});

afterAll(async () => {
  await User.deleteMany({});
  await mongoose.disconnect();
});

describe('authentication API', () => {
  it('returns a generic 400 for malformed JSON', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"example":');
    expect(response.status).toBe(400);
    expect(response.body.error).toEqual({
      code: 'INVALID_JSON',
      message: 'Malformed JSON body',
    });
  });
  it('signs up a normalized fan and never exposes the password hash', async () => {
    const response = await request(app).post('/api/auth/signup').send({
      name: 'Anuj',
      email: 'Fan@Example.COM',
      password: 'StrongPassword123',
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      user: { name: 'Anuj', email: 'fan@example.com', role: 'fan' },
    });
    expect(response.body.token).toEqual(expect.any(String));
    expect(response.body.user.passwordHash).toBeUndefined();
    const publicQuery = await User.findOne({ email: 'fan@example.com' });
    expect(publicQuery.passwordHash).toBeUndefined();
    const privateQuery = await User.findOne({
      email: 'fan@example.com',
    }).select('+passwordHash');
    expect(privateQuery.passwordHash).not.toBe('StrongPassword123');
    expect(privateQuery.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('logs in and returns the current user', async () => {
    await createFan();
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'FAN@example.com', password: 'StrongPassword123' });
    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({
      name: 'Anuj',
      email: 'fan@example.com',
      role: 'fan',
    });
    const me = await request(app)
      .get('/api/auth/me')
      .set('authorization', `Bearer ${login.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ user: login.body.user });
  });

  it('returns the same generic failure whether the user or password is wrong', async () => {
    await createFan();
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'fan@example.com', password: 'WrongPassword123' });
    const missingUser = await request(app)
      .post('/api/auth/login')
      .send({ email: 'missing@example.com', password: 'WrongPassword123' });
    expect(wrongPassword.status).toBe(401);
    expect(missingUser.status).toBe(401);
    expect(wrongPassword.body.error).toEqual(missingUser.body.error);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects a duplicate normalized email', async () => {
    await createFan();
    const response = await request(app).post('/api/auth/signup').send({
      name: 'Other',
      email: 'FAN@EXAMPLE.COM',
      password: 'OtherStrongPassword123',
    });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EMAIL_IN_USE');
  });

  it('allows exactly one of 50 concurrent duplicate signups at the database boundary', async () => {
    const payload = {
      name: 'Concurrent Fan',
      email: 'race@example.com',
      password: 'StrongPassword123',
    };
    const responses = await Promise.all(
      Array.from({ length: 50 }, () =>
        request(app).post('/api/auth/signup').send(payload),
      ),
    );
    expect(responses.filter(({ status }) => status === 201)).toHaveLength(1);
    expect(responses.filter(({ status }) => status === 409)).toHaveLength(49);
    expect(await User.countDocuments({ email: 'race@example.com' })).toBe(1);
  });

  it.each([
    [{ name: '', email: 'fan@example.com', password: 'StrongPassword123' }],
    [{ name: 'Anuj', email: 'not-an-email', password: 'StrongPassword123' }],
    [{ name: 'Anuj', email: 'fan@example.com', password: 'short' }],
  ])('rejects invalid signup input', async (payload) => {
    const response = await request(app).post('/api/auth/signup').send(payload);
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('prevents role escalation through public signup', async () => {
    const response = await request(app).post('/api/auth/signup').send({
      name: 'Attacker',
      email: 'attacker@example.com',
      password: 'StrongPassword123',
      role: 'admin',
    });
    expect(response.status).toBe(400);
    expect(await User.countDocuments()).toBe(0);
  });

  it('rejects missing, invalid, and expired tokens', async () => {
    const missing = await request(app).get('/api/auth/me');
    const invalid = await request(app)
      .get('/api/auth/me')
      .set('authorization', 'Bearer invalid.token.value');
    const fan = await createFan();
    const expiredJwt = createJwtService({
      secret: jwtSecret,
      expiresIn: '-1s',
    });
    const expired = await request(app)
      .get('/api/auth/me')
      .set('authorization', `Bearer ${expiredJwt.sign(fan.user)}`);
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('AUTH_REQUIRED');
    expect(invalid.status).toBe(401);
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe('INVALID_TOKEN');
  });

  it('denies a fan access through the reusable admin guard', async () => {
    const fan = await createFan();
    const guardApp = express();
    guardApp.use(requestId);
    guardApp.get(
      '/admin-operation',
      requireAuth({
        jwtService,
        userRepository,
        toPublicUser: authService.getPublicUser,
      }),
      requireRole('admin'),
      (_request, response) => response.sendStatus(204),
    );
    guardApp.use(errorHandler);
    const response = await request(guardApp)
      .get('/admin-operation')
      .set('authorization', `Bearer ${fan.token}`);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });
});
