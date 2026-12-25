import { randomUUID } from 'node:crypto';
import { defineConfig } from '@playwright/test';

const database =
  process.env.KRIKBUZZ_E2E_MONGO ??
  `mongodb://localhost:27017/krikbuzz_${randomUUID().replaceAll('-', '')}_test?replicaSet=rs0`;
const jwt = process.env.KRIKBUZZ_E2E_JWT ?? randomUUID() + randomUUID();
if (!new URL(database).pathname.endsWith('_test'))
  throw new Error('E2E requires a dedicated _test database');
process.env.KRIKBUZZ_E2E_MONGO = database;
process.env.KRIKBUZZ_E2E_JWT = jwt;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.js',
  workers: 1,
  timeout: 45_000,
  use: {
    baseURL: 'http://localhost:5188',
    channel: process.env.PLAYWRIGHT_CHANNEL ?? 'msedge',
    screenshot: 'only-on-failure',
  },
  webServer: [
    { command: 'node e2e/provider.js', port: 4419, reuseExistingServer: false },
    {
      command: 'node ../server/src/server.js',
      url: 'http://localhost:4418/api/ready',
      env: {
        PORT: '4418',
        JWT_SECRET: jwt,
        MONGODB_URI: database,
        CLIENT_URL: 'http://localhost:5188',
        SIMULATOR_SEED: '42',
        AI_ENABLED: 'false',
        OPENROUTER_BASE_URL: 'http://localhost:4419',
        OPENROUTER_API_KEY: 'local-test-fixture',
        OPENROUTER_MODERATION_MODEL: 'test-moderation',
        OPENROUTER_ASK_MODEL: 'test-ask',
      },
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -- --port 5188 --strictPort',
      url: 'http://localhost:5188',
      env: {
        VITE_API_URL: 'http://localhost:4418/api',
        VITE_WS_URL: 'ws://localhost:4418/ws',
      },
      reuseExistingServer: false,
    },
  ],
});
