import { describe, expect, it } from 'vitest';
import { readEnvironment } from '../src/config/env.js';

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
});
