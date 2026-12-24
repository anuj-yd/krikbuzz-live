import 'dotenv/config';
import { z } from 'zod';

const environmentBoolean = (defaultValue) =>
  z
    .enum(['true', 'false'])
    .default(defaultValue)
    .transform((value) => value === 'true');

const environmentSchema = z
  .object({
    PORT: z.coerce.number().int().positive().max(65535).default(4000),
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    MONGODB_URI: z
      .string()
      .min(1)
      .default('mongodb://localhost:27017/krikbuzz?replicaSet=rs0'),
    MONGODB_TEST_URI: z
      .string()
      .min(1)
      .default('mongodb://localhost:27017/krikbuzz_test?replicaSet=rs0'),
    REDIS_URL: z.url().default('redis://localhost:6379'),
    JWT_SECRET: z.string().min(32).optional(),
    JWT_EXPIRES_IN: z.string().min(1).default('1d'),
    ADMIN_NAME: z.string().min(1).optional(),
    ADMIN_EMAIL: z.email().optional(),
    ADMIN_PASSWORD: z.string().min(12).max(128).optional(),
    CLIENT_URL: z.url().default('http://localhost:5173'),
    OPENROUTER_API_KEY: z.string().min(1).optional(),
    OPENROUTER_COMMENTARY_MODEL: z.string().min(1).optional(),
    OPENROUTER_ASK_MODEL: z.string().min(1).optional(),
    OPENROUTER_MODERATION_MODEL: z.string().min(1).optional(),
    OPENROUTER_BASE_URL: z.url().default('https://openrouter.ai/api/v1'),
    AI_ENABLED: environmentBoolean('false'),
    SIMULATOR_ENABLED: environmentBoolean('true'),
    SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(1000).default(3000),
    SIMULATOR_SEED: z.coerce.number().int().optional(),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
  })
  .superRefine((environment, context) => {
    if (environment.NODE_ENV === 'production' && !environment.JWT_SECRET) {
      context.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'is required in production',
      });
    }
    if (environment.AI_ENABLED) {
      for (const key of [
        'OPENROUTER_API_KEY',
        'OPENROUTER_COMMENTARY_MODEL',
        'OPENROUTER_ASK_MODEL',
        'OPENROUTER_MODERATION_MODEL',
      ]) {
        if (!environment[key])
          context.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when AI_ENABLED=true',
          });
      }
    }
  });

export function readEnvironment(
  source = process.env,
  { requireJwt = false } = {},
) {
  const result = environmentSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  if (requireJwt && !result.data.JWT_SECRET) {
    throw new Error(
      'Invalid environment configuration: JWT_SECRET is required for the API process',
    );
  }
  return Object.freeze(result.data);
}
