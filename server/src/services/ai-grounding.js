import { z } from 'zod';

export const unavailableAnswer =
  "I don't have enough match data to answer that question.";

export function deliveryLines(ball) {
  const total = ball.runs.total;
  const result = ball.wicket
    ? `${ball.wicket.type} wicket${total ? ` and ${total} runs` : ''}`
    : `${total} ${total === 1 ? 'run' : 'runs'}${ball.extras.runs ? ` (${ball.extras.runs} extras, ${ball.extras.type})` : ''}`;
  return [
    `${ball.bowler.name} to ${ball.batter.name}, ${result}.`,
    `${ball.batter.name} faces ${ball.bowler.name} for ${result}.`,
  ];
}

// Exact membership validates entities and quantities, including numbers written as words.
export async function groundedText({
  client,
  model,
  instruction,
  facts,
  candidates,
  tokenLimit,
}) {
  const schema = z.strictObject({ text: z.string().min(1).max(400) });
  const { text } = await client.complete({
    model,
    tokenLimit,
    schema,
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['text'],
      properties: { text: { type: 'string' } },
    },
    messages: [
      {
        role: 'system',
        content: `${instruction} Select and return one supplied candidate verbatim.`,
      },
      { role: 'user', content: JSON.stringify({ facts, candidates }) },
    ],
  });
  if (!candidates.includes(text)) throw new Error('Unsupported AI wording');
  return text;
}

export async function inningsHighlights(client, model, facts, candidates) {
  const schema = z.strictObject({
    highlights: z.array(z.string().max(240)).length(3),
  });
  const { highlights } = await client.complete({
    model,
    tokenLimit: 180,
    schema,
    jsonSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['highlights'],
      properties: {
        highlights: {
          type: 'array',
          items: { type: 'string' },
          minItems: 3,
          maxItems: 3,
        },
      },
    },
    messages: [
      {
        role: 'system',
        content:
          'Return all three verified cricket highlights verbatim in your preferred order. Use each exactly once.',
      },
      { role: 'user', content: JSON.stringify({ facts, candidates }) },
    ],
  });
  if (
    new Set(highlights).size !== 3 ||
    highlights.some((line) => !candidates.includes(line))
  )
    throw new Error('Unsupported highlights');
  return highlights;
}
