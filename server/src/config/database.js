import mongoose from 'mongoose';

export async function connectMongo(uri, logger) {
  mongoose.connection.on('error', (error) =>
    logger.error({ err: error }, 'MongoDB connection error'),
  );
  mongoose.connection.on('disconnected', () =>
    logger.warn('MongoDB disconnected'),
  );
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5_000 });
  logger.info('MongoDB connected');
  return mongoose.connection;
}

export async function disconnectMongo() {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}

export function getMongoConnection() {
  return mongoose.connection;
}
