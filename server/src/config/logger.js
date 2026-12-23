import pino from 'pino';

export function createLogger({ level = 'info' } = {}) {
  return pino({
    level,
    base: { service: 'krikbuzz-server' },
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.body.password',
        'body.password',
        '*.password',
        '*.passwordHash',
        '*.token',
        'JWT_SECRET',
        'OPENROUTER_API_KEY',
      ],
      censor: '[REDACTED]',
    },
  });
}
