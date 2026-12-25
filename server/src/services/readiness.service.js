export function createReadinessService({ mongoConnection, redisClient }) {
  return {
    async check() {
      const dependencies = { mongodb: 'unavailable', redis: 'unavailable' };
      await Promise.allSettled([
        (async () => {
          if (mongoConnection.readyState === 1) {
            await mongoConnection.db
              .admin()
              .command({ ping: 1 }, { timeoutMS: 1500 });
            dependencies.mongodb = 'ok';
          }
        })(),
        (async () => {
          if (
            redisClient.isReady &&
            (await redisClient
              .withCommandOptions({ timeout: 1500, rejectInFlight: true })
              .ping()) === 'PONG'
          )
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
