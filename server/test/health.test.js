import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';

function appWithReadiness(result) {
  return createApp({
    config: { CLIENT_URL: 'http://localhost:5173', LOG_LEVEL: 'silent' },
    logger: createLogger({ level: 'silent' }),
    readinessService: { check: vi.fn().mockResolvedValue(result) },
  });
}

describe('health endpoints', () => {
  it('returns the exact mandatory liveness contract', async () => {
    const response = await request(appWithReadiness({})).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('preserves a safe caller request ID', async () => {
    const response = await request(appWithReadiness({}))
      .get('/api/health')
      .set('x-request-id', 'test-request-1');
    expect(response.headers['x-request-id']).toBe('test-request-1');
  });

  it('reports ready only when both dependencies are healthy', async () => {
    const response = await request(
      appWithReadiness({
        ready: true,
        dependencies: { mongodb: 'ok', redis: 'ok' },
      }),
    ).get('/api/ready');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'ok',
      dependencies: { mongodb: 'ok', redis: 'ok' },
    });
  });

  it('returns 503 when a dependency is unavailable', async () => {
    const response = await request(
      appWithReadiness({
        ready: false,
        dependencies: { mongodb: 'ok', redis: 'unavailable' },
      }),
    ).get('/api/ready');
    expect(response.status).toBe(503);
    expect(response.body.status).toBe('unavailable');
  });

  it('uses the centralized error envelope for unknown routes', async () => {
    const response = await request(appWithReadiness({})).get('/missing');
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      error: { code: 'NOT_FOUND', message: 'Route GET /missing was not found' },
    });
    expect(response.body.requestId).toBe(response.headers['x-request-id']);
  });

  it('does not leak readiness errors', async () => {
    const app = createApp({
      config: { CLIENT_URL: 'http://localhost:5173', LOG_LEVEL: 'silent' },
      logger: createLogger({ level: 'silent' }),
      readinessService: {
        check: vi
          .fn()
          .mockRejectedValue(new Error('private dependency detail')),
      },
    });
    const response = await request(app).get('/api/ready');
    expect(response.status).toBe(500);
    expect(response.body.error).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
    });
    expect(JSON.stringify(response.body)).not.toContain(
      'private dependency detail',
    );
  });
});
