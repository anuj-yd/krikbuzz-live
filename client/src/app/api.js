import { environment } from '../config/environment.js';

export async function api(path, { token, body, signal } = {}) {
  const response = await fetch(environment.apiUrl + path, {
    signal,
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(
      result.error?.message ?? 'The request could not be completed.',
    );
    error.status = response.status;
    error.retryAfter = response.headers.get('Retry-After');
    throw error;
  }
  return result;
}
