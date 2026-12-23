import { AppError } from '../utils/app-error.js';

const bearerPattern = /^Bearer ([A-Za-z0-9._~-]+)$/;

export function requireAuth({ jwtService, userRepository, toPublicUser }) {
  return async function authenticationMiddleware(request, _response, next) {
    const match = request.get('authorization')?.match(bearerPattern);
    if (!match) {
      return next(
        new AppError('Authentication is required', {
          statusCode: 401,
          code: 'AUTH_REQUIRED',
        }),
      );
    }
    try {
      const payload = jwtService.verify(match[1]);
      if (typeof payload.sub !== 'string')
        throw new Error('Token subject is missing');
      const user = await userRepository.findById(payload.sub);
      if (!user) throw new Error('Token user no longer exists');
      request.user = toPublicUser(user);
      next();
    } catch {
      next(
        new AppError('Invalid or expired token', {
          statusCode: 401,
          code: 'INVALID_TOKEN',
        }),
      );
    }
  };
}

export function requireRole(...allowedRoles) {
  const roles = new Set(allowedRoles);
  return function roleMiddleware(request, _response, next) {
    if (!request.user)
      return next(
        new AppError('Authentication is required', {
          statusCode: 401,
          code: 'AUTH_REQUIRED',
        }),
      );
    if (!roles.has(request.user.role)) {
      return next(
        new AppError('You do not have permission to perform this action', {
          statusCode: 403,
          code: 'FORBIDDEN',
        }),
      );
    }
    next();
  };
}
