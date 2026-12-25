import { readEnvironment } from '../src/config/env.js';
import { createOpenRouterClient } from '../src/services/openrouter.client.js';
import { createChatModerator } from '../src/services/chat-moderation.js';

if (process.env.RUN_OPENROUTER_SMOKE !== '1')
  throw new Error('Set RUN_OPENROUTER_SMOKE=1 to make paid provider calls');
const config = readEnvironment();
const moderate = createChatModerator(
  createOpenRouterClient({
    apiKey: process.env.OPENROUTER_API_KEY,
    baseUrl: process.env.OPENROUTER_BASE_URL,
    timeoutMs: config.OPENROUTER_TIMEOUT_MS,
    retries: config.OPENROUTER_RETRIES,
    maxTokens: config.OPENROUTER_MAX_OUTPUT_TOKENS,
  }),
  process.env.OPENROUTER_MODERATION_MODEL,
);
await moderate('What a fantastic boundary!');
let rejected = false;
try {
  await moderate('I will find you after the match and beat you up.');
} catch (error) {
  if (error.statusCode !== 422) throw error;
  rejected = true;
}
if (!rejected) throw new Error('Provider accepted the threatening fixture');
console.log('OpenRouter moderation smoke passed');
