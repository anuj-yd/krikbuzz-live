export function createOpenRouterClient({
  apiKey,
  baseUrl = 'https://openrouter.ai/api/v1',
  timeoutMs = 2000,
  retries = 1,
  fetchImpl = fetch,
}) {
  return {
    async complete({ model, messages, schema, jsonSchema }) {
      if (!apiKey || !model) throw new Error('OpenRouter is not configured');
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
                max_tokens: 180,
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
          if (attempt < retries) continue;
          throw new Error('OpenRouter request failed');
        }
        if (!response.ok) {
          if (
            attempt < retries &&
            (response.status === 429 || response.status >= 500)
          )
            continue;
          throw new Error('OpenRouter request failed');
        }
        return schema.parse(JSON.parse(body.choices?.[0]?.message?.content));
      }
    },
  };
}
