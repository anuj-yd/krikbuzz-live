import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';

function createStore(redisClient, prefix) {
  return new RedisStore({
    prefix,
    sendCommand: (...args) => redisClient.sendCommand(args),
  });
}

function handler(request, response, _next, options) {
  response.status(options.statusCode).json({
    error: {
      code: 'AUTH_RATE_LIMITED',
      message: 'Too many authentication attempts. Try again later.',
    },
    requestId: request.id,
  });
}

export function createAuthRateLimiters(redisClient) {
  const common = {
    windowMs: 15 * 60 * 1000,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler,
  };
  return {
    signup: rateLimit({
      ...common,
      limit: 10,
      store: createStore(redisClient, 'rate-limit:auth:signup:'),
    }),
    login: rateLimit({
      ...common,
      limit: 5,
      store: createStore(redisClient, 'rate-limit:auth:login:'),
    }),
  };
}
