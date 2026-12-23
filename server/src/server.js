import { createServer } from 'node:http';
import { createApp } from './app.js';
import {
  connectMongo,
  disconnectMongo,
  getMongoConnection,
} from './config/database.js';
import { readEnvironment } from './config/env.js';
import { createLogger } from './config/logger.js';
import {
  connectRedis,
  createRedisClient,
  disconnectRedis,
} from './config/redis.js';
import { createReadinessService } from './services/readiness.service.js';
import { createAuthRateLimiters } from './middleware/auth-rate-limit.js';
import { User } from './models/user.model.js';
import { createUserRepository } from './repositories/user.repository.js';
import { createAuthService } from './services/auth.service.js';
import { createJwtService } from './services/jwt.service.js';
import { createPasswordService } from './services/password.service.js';

const config = readEnvironment(process.env, { requireJwt: true });
const logger = createLogger({ level: config.LOG_LEVEL });
const redisClient = createRedisClient(config.REDIS_URL, logger);
let httpServer;
let shuttingDown = false;

async function start() {
  await Promise.all([
    connectMongo(config.MONGODB_URI, logger),
    connectRedis(redisClient, logger),
  ]);
  const readinessService = createReadinessService({
    mongoConnection: getMongoConnection(),
    redisClient,
  });
  await User.init();
  const userRepository = createUserRepository(User);
  const jwtService = createJwtService({
    secret: config.JWT_SECRET,
    expiresIn: config.JWT_EXPIRES_IN,
  });
  const authService = createAuthService({
    userRepository,
    passwordService: createPasswordService(),
    jwtService,
  });
  const authDependencies = {
    authService,
    jwtService,
    userRepository,
    rateLimiters: createAuthRateLimiters(redisClient),
  };
  httpServer = createServer(
    createApp({ config, readinessService, authDependencies, logger }),
  );
  httpServer.listen(config.PORT, () =>
    logger.info({ port: config.PORT }, 'Krikbuzz server listening'),
  );
}

async function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Graceful shutdown started');
  const forceExit = setTimeout(() => {
    logger.error('Graceful shutdown timed out');
    process.exit(1);
  }, 10_000);
  forceExit.unref();
  try {
    if (httpServer)
      await new Promise((resolve, reject) =>
        httpServer.close((error) => (error ? reject(error) : resolve())),
      );
    await Promise.allSettled([disconnectMongo(), disconnectRedis(redisClient)]);
    clearTimeout(forceExit);
    process.exit(exitCode);
  } catch (error) {
    logger.error({ err: error }, 'Graceful shutdown failed');
    process.exit(1);
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'Uncaught exception');
  void shutdown('uncaughtException', 1);
});
process.on('unhandledRejection', (error) => {
  logger.fatal({ err: error }, 'Unhandled rejection');
  void shutdown('unhandledRejection', 1);
});

start().catch((error) => {
  logger.fatal({ err: error }, 'Server startup failed');
  void shutdown('startupFailure', 1);
});
