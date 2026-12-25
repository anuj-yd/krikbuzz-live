import { readEnvironment } from '../src/config/env.js';
import { createOpenRouterClient } from '../src/services/openrouter.client.js';
import {
  groundedText,
  inningsHighlights,
} from '../src/services/ai-grounding.js';

if (process.env.RUN_OPENROUTER_SMOKE !== '1')
  throw new Error('Set RUN_OPENROUTER_SMOKE=1 to enable paid provider calls');
const config = readEnvironment();
const commentaryModel = process.env.OPENROUTER_COMMENTARY_MODEL;
const askModel = process.env.OPENROUTER_ASK_MODEL;
if (!process.env.OPENROUTER_API_KEY || !commentaryModel || !askModel)
  throw new Error('Supply the OpenRouter key and both model IDs');
const client = createOpenRouterClient({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseUrl: process.env.OPENROUTER_BASE_URL,
  timeoutMs: config.OPENROUTER_TIMEOUT_MS,
  retries: config.OPENROUTER_RETRIES,
  maxTokens: config.OPENROUTER_MAX_OUTPUT_TOKENS,
});
const facts = {
  batter: 'Player A',
  bowler: 'Player B',
  runs: 4,
  wickets: 0,
  overs: '0.1',
};
await groundedText({
  client,
  model: commentaryModel,
  instruction: 'Describe this delivery using the cricket facts.',
  facts,
  candidates: ['Player B to Player A, 4 runs.'],
});
await groundedText({
  client,
  model: askModel,
  instruction: 'State the cricket score.',
  facts,
  candidates: ['The team is 4/0.'],
});
await inningsHighlights(client, commentaryModel, facts, [
  'The team scored 4 runs.',
  'No wickets fell.',
  'The innings lasted 1 legal delivery.',
]);
console.log('OpenRouter commentary, match Q&A and summary smoke passed');
