import { describe, expect, it } from 'vitest';
import { readEnvironment } from '../src/config/env.js';
import { createBullMqConnectionOptions } from '../src/queues/connection.js';

describe('environment validation', () => {
  it('supports non-AI development without credentials', () => {
    const config = readEnvironment({});
    expect(config.PORT).toBe(4000);
    expect(config.AI_ENABLED).toBe(false);
  });

  it('requires all AI settings only when AI is enabled', () => {
    expect(() => readEnvironment({ AI_ENABLED: 'true' })).toThrow(
      'OPENROUTER_API_KEY',
    );
    expect(() =>
      readEnvironment({
        AI_ENABLED: 'true',
        OPENROUTER_API_KEY: 'key',
        OPENROUTER_COMMENTARY_MODEL: 'commentary-model',
        OPENROUTER_ASK_MODEL: 'ask-model',
        OPENROUTER_MODERATION_MODEL: 'moderation-model',
      }),
    ).not.toThrow();
  });

  it('requires JWT_SECRET in production', () => {
    expect(() => readEnvironment({ NODE_ENV: 'production' })).toThrow(
      'JWT_SECRET',
    );
  });

  it('requires a JWT secret when requested by the API process', () => {
    expect(() => readEnvironment({}, { requireJwt: true })).toThrow(
      'JWT_SECRET is required for the API process',
    );
  });

  it('requires secure connection settings for the production runtime', () => {
    const environment = {
      NODE_ENV: 'production',
      CLIENT_URL: 'https://frontend.example.invalid',
      JWT_SECRET: 'placeholder-for-validation-tests-only',
      MONGODB_URI:
        'mongodb+srv://fixture:fixture@database.example.invalid/krikbuzz',
      REDIS_URL: 'rediss://default:fixture@redis.example.invalid:6380',
      TRUST_PROXY_HOPS: '1',
      AI_WORKER_EMBEDDED: 'false',
    };
    expect(readEnvironment(environment)).toMatchObject({
      TRUST_PROXY_HOPS: 1,
      AI_WORKER_EMBEDDED: false,
    });
    expect(() =>
      readEnvironment({ ...environment, CLIENT_URL: 'http://localhost:5173' }),
    ).toThrow('CLIENT_URL');
    expect(() =>
      readEnvironment({
        ...environment,
        REDIS_URL: 'rediss://redis.example.invalid:6380',
      }),
    ).toThrow('REDIS_URL');
    expect(() =>
      readEnvironment({
        ...environment,
        MONGODB_URI: environment.MONGODB_URI + '?tls=false',
      }),
    ).toThrow('MONGODB_URI');
    expect(() =>
      readEnvironment({ ...environment, TRUST_PROXY_HOPS: '2' }),
    ).toThrow('TRUST_PROXY_HOPS');
  });

  it('passes Redis authentication, TLS server name and database to BullMQ', () => {
    expect(
      createBullMqConnectionOptions(
        'rediss://default:fixture%40example@redis.example.invalid:6380/2',
      ),
    ).toMatchObject({
      host: 'redis.example.invalid',
      username: 'default',
      password: 'fixture@example',
      port: 6380,
      db: 2,
      tls: { servername: 'redis.example.invalid' },
      maxRetriesPerRequest: null,
    });
  });
});
