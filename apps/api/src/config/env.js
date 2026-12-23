import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().max(65535).default(3000),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  WEB_ORIGIN: z.url().default('http://localhost:5173'),
  MONGODB_URI: z
    .string()
    .min(1)
    .default('mongodb://localhost:27017/krikbuzz?replicaSet=rs0'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(32).optional(),
  OPENROUTER_API_KEY: z.string().min(1).optional(),
});

export function readEnvironment(source = process.env) {
  const result = schema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  if (result.data.NODE_ENV === 'production' && !result.data.JWT_SECRET) {
    throw new Error(
      'Invalid environment configuration: JWT_SECRET is required in production',
    );
  }
  return Object.freeze(result.data);
}
