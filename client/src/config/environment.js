function requiredUrl(name, fallback, protocols) {
  const value = import.meta.env[name] || fallback;
  const parsed = new URL(value);
  if (!protocols.includes(parsed.protocol))
    throw new Error(`${name} must use ${protocols.join(' or ')}`);
  return parsed.toString().replace(/\/$/, '');
}

export const environment = Object.freeze({
  apiUrl: requiredUrl('VITE_API_URL', 'http://localhost:4000/api', [
    'http:',
    'https:',
  ]),
  webSocketUrl: requiredUrl('VITE_WS_URL', 'ws://localhost:4000/ws', [
    'ws:',
    'wss:',
  ]),
});
