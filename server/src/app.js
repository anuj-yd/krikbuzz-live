import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { createLogger } from './config/logger.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requestId } from './middleware/request-id.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createMatchRouter } from './routes/match.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createPushRouter } from './routes/push.routes.js';

export function createApp({
  config,
  readinessService,
  authDependencies,
  matchDependencies,
  logger = createLogger({ level: config.LOG_LEVEL }),
}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY_HOPS || false);
  app.use(requestId);
  app.use(
    pinoHttp({ logger, genReqId: (request) => request.id ?? randomUUID() }),
  );
  app.use(helmet());
  app.use(cors({ origin: config.CLIENT_URL, credentials: true }));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api', createHealthRouter(readinessService));
  if (authDependencies) {
    app.use('/api/auth', createAuthRouter(authDependencies));
    if (config.NODE_ENV !== 'production')
      app.use('/api/push', createPushRouter(authDependencies));
  }
  if (matchDependencies)
    app.use(
      '/api/matches',
      createMatchRouter({ ...matchDependencies, authDependencies }),
    );
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
