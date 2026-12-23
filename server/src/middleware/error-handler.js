import { AppError } from '../utils/app-error.js';

export function notFoundHandler(request, _response, next) {
  next(
    new AppError(`Route ${request.method} ${request.path} was not found`, {
      statusCode: 404,
      code: 'NOT_FOUND',
    }),
  );
}

export function errorHandler(error, request, response, next) {
  void next;
  const operational = error instanceof AppError;
  request.log?.error({ err: error, requestId: request.id }, 'Request failed');
  response.status(operational ? error.statusCode : 500).json({
    error: {
      code: operational ? error.code : 'INTERNAL_ERROR',
      message: operational ? error.message : 'An unexpected error occurred',
      ...(operational && error.details ? { details: error.details } : {}),
    },
    requestId: request.id,
  });
}
