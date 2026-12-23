import pino from 'pino';

export function createLogger({ level = 'info' } = {}) {
  return pino({
    level,
    base: undefined,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'password',
        'token',
        'JWT_SECRET',
        'OPENROUTER_API_KEY',
      ],
      censor: '[REDACTED]',
    },
  });
}
