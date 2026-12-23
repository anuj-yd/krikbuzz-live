import { AppError } from '../utils/app-error.js';

export function validateBody(schema) {
  return function bodyValidator(request, _response, next) {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      return next(
        new AppError('Request validation failed', {
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          details: result.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        }),
      );
    }
    request.validatedBody = result.data;
    next();
  };
}
