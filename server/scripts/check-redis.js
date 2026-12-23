import { createClient } from 'redis';
import { readEnvironment } from '../src/config/env.js';

export async function checkRedis(url = readEnvironment().REDIS_URL) {
  const publisher = createClient({ url, name: 'krikbuzz-check-publisher' });
  const subscriber = publisher.duplicate({ name: 'krikbuzz-check-subscriber' });
  const channel = `krikbuzz:infra-check:${Date.now()}`;
  const payload = 'pubsub-ok';
  try {
    await Promise.all([publisher.connect(), subscriber.connect()]);
    if ((await publisher.ping()) !== 'PONG')
      throw new Error('Redis PING failed');
    const received = new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Redis Pub/Sub check timed out')),
        3_000,
      );
      void subscriber.subscribe(channel, (message) => {
        clearTimeout(timeout);
        resolve(message);
      });
    });
    await publisher.publish(channel, payload);
    if ((await received) !== payload)
      throw new Error('Redis Pub/Sub payload mismatch');
    return { redis: 'ok', pubsub: 'ok' };
  } finally {
    await Promise.allSettled([subscriber.quit(), publisher.quit()]);
  }
}

if (process.argv[1]?.endsWith('check-redis.js')) {
  checkRedis()
    .then((result) => console.log(JSON.stringify(result)))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
