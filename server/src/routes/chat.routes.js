import { z } from 'zod';
import { chatRateLimit } from '../middleware/chat-rate-limit.js';
import { validateBody, validateQuery } from '../middleware/validate.js';

const submission = z.strictObject({
  text: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine(
      (text) =>
        !/[<>]/u.test(text) &&
        !Array.from(text).some((char) => char.charCodeAt(0) < 32),
      'Use plain text without markup or control characters',
    ),
});
const pagination = z.strictObject({
  before: z
    .string()
    .regex(/^[a-f0-9]{24}$/i)
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export function registerChatRoutes(
  router,
  authenticated,
  { chatService, redisClient },
) {
  router.post(
    '/:id/chat',
    authenticated,
    chatRateLimit(redisClient),
    validateBody(submission),
    async (request, response) => {
      const message = await chatService.submit(
        request.params.id,
        request.user,
        request.validatedBody.text,
      );
      response.status(201).json({ message });
    },
  );
  router.get(
    '/:id/chat',
    validateQuery(pagination),
    async (request, response) => {
      response.json(
        await chatService.history(request.params.id, request.validatedQuery),
      );
    },
  );
}
