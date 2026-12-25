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
import { createCricketDomain } from './services/cricket-domain.js';
import { createAuthRateLimiters } from './middleware/auth-rate-limit.js';
import { User } from './models/user.model.js';
import { createUserRepository } from './repositories/user.repository.js';
import { createAuthService } from './services/auth.service.js';
import { createJwtService } from './services/jwt.service.js';
import { createPasswordService } from './services/password.service.js';
import { attachHub } from './websocket/hub.js';
import { startDispatcher } from './websocket/outbox.js';
import { Match } from './models/match.model.js';
import { Ball } from './models/ball.model.js';
import { OutboxEvent } from './models/outbox-event.model.js';
import { Prediction } from './models/prediction.model.js';
import { startSettlementWorker } from './services/prediction.service.js';
import { ChatMessage } from './models/chat-message.model.js';
import { createChatService } from './services/chat.service.js';
import { createChatModerator } from './services/chat-moderation.js';
import { createOpenRouterClient } from './services/openrouter.client.js';
import { createMatchAsk } from './services/match-ask.js';
import { startAiPipeline } from './services/ai-jobs.js';
import { AiArtifact } from './models/ai-artifact.model.js';
import { createBullMqConnectionOptions } from './queues/connection.js';

const config = readEnvironment(process.env, { requireJwt: true });
const logger = createLogger({ level: config.LOG_LEVEL });
const redisClient = createRedisClient(config.REDIS_URL, logger);
const publisher = createRedisClient(config.REDIS_URL, logger, 'publisher');
const subscriber = createRedisClient(config.REDIS_URL, logger, 'subscriber');
let closeHub;
let stopDispatcher;
let stopAi;
let stopSettlement;
let httpServer;
let shuttingDown = false;

async function start() {
  await Promise.all([
    connectMongo(config.MONGODB_URI, logger),
    connectRedis(redisClient, logger),
    connectRedis(publisher, logger),
    connectRedis(subscriber, logger),
  ]);
  const readinessService = createReadinessService({
    mongoConnection: getMongoConnection(),
    redisClient,
  });
  await User.init();
  await Prediction.init();
  await ChatMessage.init();
  await AiArtifact.init();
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
  const cricketDomain = await createCricketDomain({
    redisClient,
    simulatorSeed: config.SIMULATOR_SEED,
  });
  const aiClient = createOpenRouterClient({
    apiKey: config.OPENROUTER_API_KEY,
    baseUrl: config.OPENROUTER_BASE_URL,
    timeoutMs: config.OPENROUTER_TIMEOUT_MS,
    retries: config.OPENROUTER_RETRIES,
    maxTokens: config.OPENROUTER_MAX_OUTPUT_TOKENS,
    logger,
  });
  const matchDependencies = {
    askDependencies: {
      redisClient,
      ask: createMatchAsk({
        client: aiClient,
        model: config.OPENROUTER_ASK_MODEL,
      }),
    },
    chatDependencies: {
      redisClient,
      chatService: createChatService(
        createChatModerator(aiClient, config.OPENROUTER_MODERATION_MODEL),
      ),
    },
    matchService: cricketDomain.matchService,
    simulationCoordinator: cricketDomain.simulationCoordinator,
  };
  httpServer = createServer(
    createApp({
      config,
      readinessService,
      authDependencies,
      matchDependencies,
      logger,
    }),
  );
  closeHub = await attachHub({
    server: httpServer,
    subscriber,
    Match,
    Ball,
    origin: config.CLIENT_URL,
    logger,
  });
  stopDispatcher = startDispatcher({ Outbox: OutboxEvent, publisher, logger });
  if (config.AI_ENABLED && config.AI_WORKER_EMBEDDED)
    stopAi = startAiPipeline({
      connection: createBullMqConnectionOptions(config.REDIS_URL),
      client: aiClient,
      model: config.OPENROUTER_COMMENTARY_MODEL,
      logger,
      jobsPerMinute: config.AI_JOBS_PER_MINUTE,
    });
  stopSettlement = startSettlementWorker(logger);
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
  }, 40_000);
  forceExit.unref();
  try {
    closeHub?.();
    const httpClosed = httpServer?.listening
      ? new Promise((resolve, reject) =>
          httpServer.close((error) => (error ? reject(error) : resolve())),
        )
      : Promise.resolve();
    httpServer?.closeIdleConnections();
    await stopSettlement?.();
    await stopDispatcher?.();
    await stopAi?.();
    await httpClosed;
    await Promise.allSettled([
      disconnectMongo(),
      disconnectRedis(redisClient),
      disconnectRedis(publisher),
      disconnectRedis(subscriber),
    ]);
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
