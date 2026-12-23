export function createBullMqConnectionOptions(redisUrl) {
  const url = new URL(redisUrl);
  return Object.freeze({
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username || undefined,
    password: url.password || undefined,
    tls: url.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  });
}
