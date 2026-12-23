import bcrypt from 'bcrypt';
import { z } from 'zod';
import { connectMongo, disconnectMongo } from '../src/config/database.js';
import { readEnvironment } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { User } from '../src/models/user.model.js';
import { createUserRepository } from '../src/repositories/user.repository.js';

const adminEnvironmentSchema = z.object({
  ADMIN_NAME: z.string().trim().min(1).max(80),
  ADMIN_EMAIL: z
    .email()
    .max(254)
    .transform((value) => value.trim().toLowerCase()),
  ADMIN_PASSWORD: z.string().min(12).max(128),
});

const config = readEnvironment();
const logger = createLogger({ level: config.LOG_LEVEL });

try {
  const admin = adminEnvironmentSchema.parse(process.env);
  await connectMongo(config.MONGODB_URI, logger);
  await User.init();
  const repository = createUserRepository(User);
  const passwordHash = await bcrypt.hash(admin.ADMIN_PASSWORD, 12);
  const existing = await repository.findByEmail(admin.ADMIN_EMAIL);
  if (existing && existing.role !== 'admin') {
    throw new Error(
      'The configured ADMIN_EMAIL belongs to a fan account; refusing to elevate it automatically',
    );
  }
  const user = existing
    ? await repository.updateAdminCredentials(existing.id, {
        name: admin.ADMIN_NAME,
        passwordHash,
      })
    : await repository.create({
        name: admin.ADMIN_NAME,
        email: admin.ADMIN_EMAIL,
        passwordHash,
        role: 'admin',
      });
  logger.info({ userId: user.id, email: user.email }, 'Admin account seeded');
} catch (error) {
  logger.error({ err: error }, 'Admin seed failed');
  process.exitCode = 1;
} finally {
  await disconnectMongo();
}
