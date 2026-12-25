import { connectMongo, disconnectMongo } from '../config/database.js';
import { readEnvironment } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import { AiArtifact } from '../models/ai-artifact.model.js';
import { Ball } from '../models/ball.model.js';
import { Innings } from '../models/innings.model.js';
import { OutboxEvent } from '../models/outbox-event.model.js';
import { createBullMqConnectionOptions } from '../queues/connection.js';
import { startAiPipeline } from '../services/ai-jobs.js';
import { createOpenRouterClient } from '../services/openrouter.client.js';

const config = readEnvironment();
const logger = createLogger({ level: config.LOG_LEVEL });
if (!config.AI_ENABLED)
  throw new Error('The dedicated AI worker requires AI_ENABLED=true');

let stop;
let shutdownStarted = false;
async function shutdown(signal, code = 0) {
  if (shutdownStarted) return;
  shutdownStarted = true;
  const deadline = setTimeout(() => process.exit(1), 40_000);
  deadline.unref();
  try {
    await stop?.();
    await disconnectMongo();
    logger.info({ signal }, 'AI worker stopped');
    clearTimeout(deadline);
    process.exit(code);
  } catch {
    logger.error({ signal }, 'AI worker shutdown failed');
    process.exit(1);
  }
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
try {
  await connectMongo(config.MONGODB_URI, logger);
  await Promise.all([
    AiArtifact.init(),
    Ball.init(),
    Innings.init(),
    OutboxEvent.init(),
  ]);
  if (!shutdownStarted) {
    stop = startAiPipeline({
      connection: createBullMqConnectionOptions(config.REDIS_URL),
      client: createOpenRouterClient({
        apiKey: config.OPENROUTER_API_KEY,
        baseUrl: config.OPENROUTER_BASE_URL,
        timeoutMs: config.OPENROUTER_TIMEOUT_MS,
        retries: config.OPENROUTER_RETRIES,
        maxTokens: config.OPENROUTER_MAX_OUTPUT_TOKENS,
        logger,
      }),
      model: config.OPENROUTER_COMMENTARY_MODEL,
      jobsPerMinute: config.AI_JOBS_PER_MINUTE,
      logger,
    });
    logger.info('Dedicated AI worker started');
  }
} catch {
  logger.error('Dedicated AI worker startup failed');
  await shutdown('startup', 1);
}
