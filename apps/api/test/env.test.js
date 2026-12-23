import { describe, expect, it } from 'vitest';
import { readEnvironment } from '../src/config/env.js';

describe('environment validation', () => {
  it('provides safe local defaults', () => {
    const config = readEnvironment({});
    expect(config.PORT).toBe(3000);
    expect(config.NODE_ENV).toBe('development');
  });
  it('requires a strong JWT secret in production', () => {
    expect(() => readEnvironment({ NODE_ENV: 'production' })).toThrow(
      'JWT_SECRET is required in production',
    );
  });
});
