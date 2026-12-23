import { Router } from 'express';
import { createAuthController } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { loginSchema, signupSchema } from '../validators/auth.validator.js';

const passThrough = (_request, _response, next) => next();

export function createAuthRouter({
  authService,
  jwtService,
  userRepository,
  rateLimiters = {},
}) {
  const router = Router();
  const controller = createAuthController(authService);
  const authenticated = requireAuth({
    jwtService,
    userRepository,
    toPublicUser: authService.getPublicUser,
  });

  router.post(
    '/signup',
    rateLimiters.signup ?? passThrough,
    validateBody(signupSchema),
    controller.signup,
  );
  router.post(
    '/login',
    rateLimiters.login ?? passThrough,
    validateBody(loginSchema),
    controller.login,
  );
  router.get('/me', authenticated, controller.me);
  return router;
}
