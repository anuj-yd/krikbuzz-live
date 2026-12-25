import { expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createOpenRouterClient } from '../src/services/openrouter.client.js';
import {
  groundedText,
  inningsHighlights,
} from '../src/services/ai-grounding.js';

const request = {
  model: 'fixture',
  messages: [],
  schema: z.strictObject({ text: z.string() }),
  jsonSchema: { type: 'object' },
};
const result = (content) =>
  Response.json({ choices: [{ message: { content } }] });

it('retries a rate limit and enforces the output token budget', async () => {
  const fetchImpl = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { 'retry-after': '0' } }),
    )
    .mockResolvedValueOnce(result('{"text":"Verified"}'));
  const client = createOpenRouterClient({
    apiKey: 'fixture',
    fetchImpl,
    backoffMs: 0,
    maxTokens: 80,
  });
  await expect(
    client.complete({ ...request, tokenLimit: 160 }),
  ).resolves.toEqual({ text: 'Verified' });
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  expect(JSON.parse(fetchImpl.mock.calls[0][1].body).max_tokens).toBe(80);
});

it('rejects invalid structured output and opens the circuit after repeated failure', async () => {
  const fetchImpl = vi.fn(async () => result('{"text":900}'));
  const client = createOpenRouterClient({
    apiKey: 'fixture',
    fetchImpl,
    retries: 0,
  });
  for (let i = 0; i < 5; i += 1)
    await expect(client.complete(request)).rejects.toThrow();
  await expect(client.complete(request)).rejects.toThrow('circuit is open');
  expect(fetchImpl).toHaveBeenCalledTimes(5);
});

it('rejects invented entities, word-form numbers, and repeated highlights', async () => {
  const candidates = [
    'A scored four.',
    'One wicket fell.',
    'One over was completed.',
  ];
  await expect(
    groundedText({
      client: { complete: async () => ({ text: 'B scored ninety.' }) },
      model: 'fixture',
      instruction: 'State the result',
      facts: {},
      candidates,
    }),
  ).rejects.toThrow('Unsupported AI wording');
  await expect(
    inningsHighlights(
      {
        complete: async () => ({ highlights: Array(3).fill(candidates[0]) }),
      },
      'fixture',
      {},
      candidates,
    ),
  ).rejects.toThrow('Unsupported highlights');
});
