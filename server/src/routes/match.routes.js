import { Router } from 'express';
import { registerChatRoutes } from './chat.routes.js';
import { chatRateLimit } from '../middleware/chat-rate-limit.js';
import { z } from 'zod';
import {
  leaderboard,
  predictionHistory,
  submitPrediction,
} from '../services/prediction.service.js';
import { buckets } from '../models/prediction.model.js';
import { createMatchController } from '../controllers/match.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import {
  ballsQuerySchema,
  simulationSchema,
} from '../validators/match.validator.js';

export function createMatchRouter({
  matchService,
  simulationCoordinator,
  authDependencies,
  chatDependencies,
  askDependencies,
}) {
  const router = Router();
  const controller = createMatchController({
    matchService,
    simulationCoordinator,
  });
  const authenticated = requireAuth({
    jwtService: authDependencies.jwtService,
    userRepository: authDependencies.userRepository,
    toPublicUser: authDependencies.authService.getPublicUser,
  });
  router.get('/', controller.list);
  if (chatDependencies)
    registerChatRoutes(router, authenticated, chatDependencies);
  if (askDependencies)
    router.post(
      '/:id/ask',
      authenticated,
      chatRateLimit(askDependencies.redisClient, 'ask'),
      validateBody(
        z.strictObject({ question: z.string().trim().min(1).max(500) }),
      ),
      async (request, response) =>
        response.json(
          await askDependencies.ask(
            request.params.id,
            request.validatedBody.question,
          ),
        ),
    );
  router.get('/:id', controller.details);
  router.get('/:id/balls', validateQuery(ballsQuerySchema), controller.balls);
  const cycleId = z
    .string()
    .regex(/^[a-f0-9]{24}$/i)
    .transform((value) => value.toLowerCase());
  router.post(
    '/:id/predictions',
    authenticated,
    validateBody(
      z.strictObject({
        innings: z.number().int().min(1).max(2),
        over: z.number().int().min(1).max(20),
        bucket: z.enum(buckets),
        expectedCycleId: cycleId.optional(),
      }),
    ),
    async (request, response) => {
      response.status(201).json({
        prediction: await submitPrediction(
          request.params.id,
          request.user.id,
          request.validatedBody,
        ),
      });
    },
  );
  router.get(
    '/:id/predictions/me',
    authenticated,
    async (request, response) => {
      response.json({
        predictions: await predictionHistory(
          request.params.id,
          request.user.id,
        ),
      });
    },
  );
  router.get(
    '/:id/leaderboard',
    validateQuery(z.strictObject({ cycleId: cycleId.optional() })),
    async (request, response) => {
      response.json(
        await leaderboard(request.params.id, request.validatedQuery.cycleId),
      );
    },
  );
  router.post(
    '/:id/simulate',
    authenticated,
    requireRole('admin'),
    validateBody(simulationSchema),
    controller.simulate,
  );
  return router;
}
