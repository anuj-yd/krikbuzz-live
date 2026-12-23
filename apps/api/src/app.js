import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { createLogger } from './config/logger.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { healthRouter } from './routes/health.routes.js';

export function createApp({
  config,
  logger = createLogger({ level: config.LOG_LEVEL }),
}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(pinoHttp({ logger }));
  app.use(helmet());
  app.use(cors({ origin: config.WEB_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/health', healthRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
