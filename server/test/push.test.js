import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../src/app.js';

it('keeps the experimental push endpoint disabled in production', async () => {
  const app = createApp({
    config: { NODE_ENV: 'production', LOG_LEVEL: 'silent' },
    readinessService: {},
    authDependencies: { authService: { getPublicUser() {} } },
  });

  await request(app).post('/api/push/subscribe').send({}).expect(404);
  expect(app.get('trust proxy')).toBe(false);
});
