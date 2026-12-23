import jwt from 'jsonwebtoken';

const algorithm = 'HS256';
const issuer = 'krikbuzz-live';
const audience = 'krikbuzz-client';

export function createJwtService({ secret, expiresIn }) {
  if (!secret) throw new Error('JWT secret is required');
  return {
    sign(user) {
      return jwt.sign({ role: user.role }, secret, {
        algorithm,
        subject: user.id,
        expiresIn,
        issuer,
        audience,
      });
    },
    verify(token) {
      return jwt.verify(token, secret, {
        algorithms: [algorithm],
        issuer,
        audience,
      });
    },
  };
}
