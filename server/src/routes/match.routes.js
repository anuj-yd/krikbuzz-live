import { Router } from 'express';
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
  router.get('/:id', controller.details);
  router.get('/:id/balls', validateQuery(ballsQuerySchema), controller.balls);
  router.post(
    '/:id/simulate',
    authenticated,
    requireRole('admin'),
    validateBody(simulationSchema),
    controller.simulate,
  );
  return router;
}
