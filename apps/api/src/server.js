import { createApp } from './app.js';
import { readEnvironment } from './config/env.js';
import { createLogger } from './config/logger.js';

const config = readEnvironment();
const logger = createLogger({ level: config.LOG_LEVEL });
const server = createApp({ config, logger }).listen(config.PORT, () =>
  logger.info({ port: config.PORT }, 'Krikbuzz API listening'),
);
let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Graceful shutdown started');
  server.close((error) => {
    if (error) {
      logger.error({ err: error }, 'HTTP server shutdown failed');
      process.exitCode = 1;
    }
  });
  setTimeout(() => {
    logger.error('Graceful shutdown timed out');
    process.exit(1);
  }, 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'Uncaught exception');
  process.exit(1);
});
process.on('unhandledRejection', (error) => {
  logger.fatal({ err: error }, 'Unhandled rejection');
  process.exit(1);
});
