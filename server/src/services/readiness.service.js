export function createReadinessService({ mongoConnection, redisClient }) {
  return {
    async check() {
      const dependencies = { mongodb: 'unavailable', redis: 'unavailable' };
      await Promise.allSettled([
        (async () => {
          if (mongoConnection.readyState === 1) {
            await mongoConnection.db.admin().ping();
            dependencies.mongodb = 'ok';
          }
        })(),
        (async () => {
          if (redisClient.isReady && (await redisClient.ping()) === 'PONG')
            dependencies.redis = 'ok';
        })(),
      ]);
      return {
        ready: dependencies.mongodb === 'ok' && dependencies.redis === 'ok',
        dependencies,
      };
    },
  };
}
