import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { subscribePush, unsubscribePush } from '../services/push.service.js';

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().url(),
});

export function createPushRouter({ jwtSecret }) {
  const router = Router();
  const auth = requireAuth({ jwtSecret });

  router.post(
    '/subscribe',
    auth,
    validateBody(subscribeSchema),
    async (req, res, next) => {
      try {
        const sub = await subscribePush({
          userId: req.user.id,
          subscription: req.body,
        });
        res.status(201).json({ subscribed: true, endpoint: sub.endpoint });
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/subscribe',
    auth,
    validateBody(unsubscribeSchema),
    async (req, res, next) => {
      try {
        await unsubscribePush({
          userId: req.user.id,
          endpoint: req.body.endpoint,
        });
        res.status(200).json({ subscribed: false });
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
