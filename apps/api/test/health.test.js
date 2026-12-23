import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';

const app = createApp({
  config: { LOG_LEVEL: 'silent', WEB_ORIGIN: 'http://localhost:5173' },
  logger: createLogger({ level: 'silent' }),
});
describe('GET /api/health', () => {
  it('returns the mandatory health contract', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});
describe('unknown routes', () => {
  it('returns a structured 404', async () => {
    const response = await request(app).get('/missing');
    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route GET /missing was not found' },
    });
  });
});
