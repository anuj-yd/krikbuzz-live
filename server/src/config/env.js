import 'dotenv/config';
import { z } from 'zod';

const environmentBoolean = (defaultValue) =>
  z
    .enum(['true', 'false'])
    .default(defaultValue)
    .transform((value) => value === 'true');

const optionalProviderSetting = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().min(1).optional(),
);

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
    ADMIN_NAME: optionalProviderSetting,
    ADMIN_EMAIL: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.email().optional(),
    ),
    ADMIN_PASSWORD: z.preprocess(
      (value) => (value === '' ? undefined : value),
      z.string().min(12).max(128).optional(),
    ),
    CLIENT_URL: z.url().default('http://localhost:5173'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(1).default(0),
    AI_WORKER_EMBEDDED: environmentBoolean('true'),
    OPENROUTER_API_KEY: optionalProviderSetting,
    OPENROUTER_COMMENTARY_MODEL: optionalProviderSetting,
    OPENROUTER_ASK_MODEL: optionalProviderSetting,
    OPENROUTER_MODERATION_MODEL: optionalProviderSetting,
    OPENROUTER_BASE_URL: z.url().default('https://openrouter.ai/api/v1'),
    OPENROUTER_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(10000)
      .default(2000),
    OPENROUTER_RETRIES: z.coerce.number().int().min(0).max(2).default(1),
    OPENROUTER_MAX_OUTPUT_TOKENS: z.coerce
      .number()
      .int()
      .min(64)
      .max(512)
      .default(180),
    AI_JOBS_PER_MINUTE: z.coerce.number().int().min(1).max(300).default(30),
    AI_ENABLED: environmentBoolean('false'),
    SIMULATOR_ENABLED: environmentBoolean('true'),
    SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(1000).default(3000),
    SIMULATOR_SEED: z.coerce.number().int().optional(),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
  })
  .superRefine((environment, context) => {
    if (environment.NODE_ENV === 'production') {
      const issue = (key, message) =>
        context.addIssue({ code: 'custom', path: [key], message });
      const origin = URL.canParse(environment.CLIENT_URL)
        ? new URL(environment.CLIENT_URL)
        : null;
      if (
        origin?.protocol !== 'https:' ||
        environment.CLIENT_URL !== origin.origin
      ) {
        issue(
          'CLIENT_URL',
          'must be the exact public HTTPS origin without a trailing slash',
        );
      }
      const redis = URL.canParse(environment.REDIS_URL)
        ? new URL(environment.REDIS_URL)
        : null;
      if (redis?.protocol !== 'rediss:' || !redis.password) {
        issue('REDIS_URL', 'must use authenticated rediss:// in production');
      }
      const mongo = environment.MONGODB_URI;
      const options = new URLSearchParams(mongo.split('?')[1]);
      const settings = new Map(
        [...options].map(([key, value]) => [
          key.toLowerCase(),
          value.toLowerCase(),
        ]),
      );
      if (
        (!mongo.startsWith('mongodb+srv://') &&
          !(
            mongo.startsWith('mongodb://') && settings.get('tls') === 'true'
          )) ||
        !/^mongodb(?:\+srv)?:\/\/[^/@]+:[^/@]+@/.test(mongo) ||
        settings.get('tls') === 'false' ||
        settings.get('ssl') === 'false' ||
        [
          'tlsinsecure',
          'tlsallowinvalidcertificates',
          'tlsallowinvalidhostnames',
        ].some((key) => settings.get(key) === 'true')
      ) {
        issue(
          'MONGODB_URI',
          'must use an authenticated MongoDB URI with verified TLS',
        );
      }
      if (!environment.OPENROUTER_BASE_URL.startsWith('https://'))
        issue('OPENROUTER_BASE_URL', 'must use HTTPS in production');
    }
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
