import { randomUUID } from 'node:crypto';

const safeRequestId = /^[A-Za-z0-9._-]{1,128}$/;

export function requestId(request, response, next) {
  const supplied = request.get('x-request-id');
  request.id =
    supplied && safeRequestId.test(supplied) ? supplied : randomUUID();
  response.set('x-request-id', request.id);
  next();
}
