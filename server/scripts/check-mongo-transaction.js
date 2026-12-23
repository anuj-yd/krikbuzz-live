import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { readEnvironment } from '../src/config/env.js';

export async function checkMongoTransaction(
  uri = readEnvironment().MONGODB_URI,
) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5_000 });
  const session = await mongoose.startSession();
  const checkId = randomUUID();
  try {
    await session.withTransaction(async () => {
      await mongoose.connection
        .collection('infrastructure_checks')
        .insertOne({ checkId, checkedAt: new Date() }, { session });
    });
    const persisted = await mongoose.connection
      .collection('infrastructure_checks')
      .findOne({ checkId });
    if (!persisted)
      throw new Error('MongoDB transaction did not persist the check document');
    await mongoose.connection
      .collection('infrastructure_checks')
      .deleteOne({ checkId });
    return { mongodb: 'ok', transaction: 'committed' };
  } finally {
    await session.endSession();
    await mongoose.disconnect();
  }
}

if (process.argv[1]?.endsWith('check-mongo-transaction.js')) {
  checkMongoTransaction()
    .then((result) => console.log(JSON.stringify(result)))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
