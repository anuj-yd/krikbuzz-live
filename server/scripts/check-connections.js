import { checkMongoTransaction } from './check-mongo-transaction.js';
import { checkRedis } from './check-redis.js';

try {
  const [mongodb, redis] = await Promise.all([
    checkMongoTransaction(),
    checkRedis(),
  ]);
  console.log(JSON.stringify({ status: 'ok', ...mongodb, ...redis }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
