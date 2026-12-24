import { connectMongo, disconnectMongo } from '../config/database.js';
import { readEnvironment } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import {
  connectRedis,
  createRedisClient,
  disconnectRedis,
} from '../config/redis.js';
import { createCricketDomain } from '../services/cricket-domain.js';
import { createSimulator } from './simulator.js';

const config = readEnvironment();
const logger = createLogger({ level: config.LOG_LEVEL });
const redisClient = createRedisClient(config.REDIS_URL, logger, 'simulator');
let simulator;
let stopping = false;

async function start() {
  if (!config.SIMULATOR_ENABLED) {
    logger.info('Simulator is disabled');
    return;
  }
  await Promise.all([
    connectMongo(config.MONGODB_URI, logger),
    connectRedis(redisClient, logger),
  ]);
  const domain = await createCricketDomain({
    redisClient,
    simulatorSeed: config.SIMULATOR_SEED,
  });
  simulator = createSimulator({
    coordinator: domain.simulationCoordinator,
    intervalMs: config.SIMULATOR_INTERVAL_MS,
    logger,
  });
  simulator.start();
  logger.info(
    { intervalMs: config.SIMULATOR_INTERVAL_MS },
    'Always-live simulator started',
  );
}

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'Simulator shutdown started');
  await simulator?.stop();
  await Promise.allSettled([disconnectMongo(), disconnectRedis(redisClient)]);
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
start().catch((error) => {
  logger.fatal({ err: error }, 'Simulator startup failed');
  process.exit(1);
});
