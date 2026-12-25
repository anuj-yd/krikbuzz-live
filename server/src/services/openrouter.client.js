import { setTimeout as delay } from 'node:timers/promises';

export function createOpenRouterClient({
  apiKey,
  baseUrl = 'https://openrouter.ai/api/v1',
  timeoutMs = 2000,
  retries = 1,
  maxTokens = 180,
  logger,
  backoffMs = 100,
  fetchImpl = fetch,
}) {
  let failures = 0;
  let openUntil = 0;
  async function retry(attempt, response) {
    const header = response?.headers.get('retry-after');
    const seconds = header && Number(header);
    const requested = Number.isFinite(seconds)
      ? seconds * 1000
      : header
        ? Date.parse(header) - Date.now()
        : 0;
    if (requested > 2000) {
      openUntil = Date.now() + Math.min(requested, 60_000);
      throw new Error('OpenRouter rate limited');
    }
    await delay(
      Math.max(
        requested || 0,
        Math.min(2000, backoffMs * 2 ** attempt * (0.5 + Math.random())),
      ),
    );
  }
  return {
    async complete({
      model,
      messages,
      schema,
      jsonSchema,
      tokenLimit = maxTokens,
    }) {
      if (!apiKey || !model) throw new Error('OpenRouter is not configured');
      if (Date.now() < openUntil) throw new Error('OpenRouter circuit is open');
      try {
        for (let attempt = 0; attempt <= retries; attempt += 1) {
          let response;
          let body;
          try {
            response = await fetchImpl(
              `${baseUrl.replace(/\/$/, '')}/chat/completions`,
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                  'Content-Type': 'application/json',
                },
                signal: AbortSignal.timeout(timeoutMs),
                body: JSON.stringify({
                  model,
                  messages,
                  temperature: 0,
                  max_tokens: Math.min(maxTokens, tokenLimit),
                  provider: { require_parameters: true },
                  response_format: {
                    type: 'json_schema',
                    json_schema: {
                      name: 'result',
                      strict: true,
                      schema: jsonSchema,
                    },
                  },
                }),
              },
            );
            if (response.ok) body = await response.json();
            else await response.body?.cancel();
          } catch {
            if (attempt < retries) {
              await retry(attempt);
              continue;
            }
            throw new Error('OpenRouter request failed');
          }
          if (!response.ok) {
            if (
              attempt < retries &&
              (response.status === 429 || response.status >= 500)
            ) {
              await retry(attempt, response);
              continue;
            }
            throw new Error('OpenRouter request failed');
          }
          const usage = body?.usage;
          logger?.info(
            {
              promptTokens: Number(usage?.prompt_tokens) || 0,
              completionTokens: Number(usage?.completion_tokens) || 0,
            },
            'OpenRouter usage',
          );
          const result = schema.parse(
            JSON.parse(body.choices?.[0]?.message?.content),
          );
          failures = 0;
          return result;
        }
      } catch {
        failures += 1;
        if (failures >= 5 && openUntil <= Date.now()) {
          openUntil = Date.now() + 30_000;
          failures = 0;
        }
        logger?.warn(
          { circuitOpen: Date.now() < openUntil },
          'OpenRouter request failed',
        );
        throw new Error('OpenRouter request failed');
      }
    },
  };
}
