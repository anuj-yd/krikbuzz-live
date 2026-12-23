import { createClient } from 'redis';

export function createRedisClient(url, logger, name = 'primary') {
  const client = createClient({ url, name: `krikbuzz-${name}` });
  client.on('error', (error) =>
    logger.error({ err: error, client: name }, 'Redis client error'),
  );
  client.on('reconnecting', () =>
    logger.warn({ client: name }, 'Redis reconnecting'),
  );
  return client;
}

export async function connectRedis(client, logger) {
  if (!client.isOpen) await client.connect();
  logger.info('Redis connected');
  return client;
}

export async function disconnectRedis(client) {
  if (client?.isOpen) await client.quit();
}
