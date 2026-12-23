import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { createJwtService } from '../src/services/jwt.service.js';

const secret = 'jwt-algorithm-test-secret-longer-than-thirty-two-characters';

describe('JWT service', () => {
  it('signs and verifies the expected issuer, audience, subject, and role', () => {
    const service = createJwtService({ secret, expiresIn: '1d' });
    const payload = service.verify(
      service.sign({ id: 'user-id', role: 'fan' }),
    );
    expect(payload).toMatchObject({
      sub: 'user-id',
      role: 'fan',
      iss: 'krikbuzz-live',
      aud: 'krikbuzz-client',
    });
  });

  it('rejects tokens signed with an unapproved algorithm', () => {
    const service = createJwtService({ secret, expiresIn: '1d' });
    const token = jwt.sign({ role: 'fan' }, secret, {
      algorithm: 'HS384',
      subject: 'user-id',
      issuer: 'krikbuzz-live',
      audience: 'krikbuzz-client',
    });
    expect(() => service.verify(token)).toThrow();
  });
});
