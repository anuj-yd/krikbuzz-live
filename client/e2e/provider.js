import { createServer } from 'node:http';
import { once } from 'node:events';

const server = createServer(async (request, response) => {
  if (request.method !== 'POST' || request.url !== '/chat/completions') {
    response.writeHead(404).end();
    return;
  }
  let body = '';
  for await (const chunk of request) body += chunk;
  const { model, messages } = JSON.parse(body);
  const input = JSON.parse(messages.at(-1).content);
  const verdict =
    input.text === 'I will find you and hurt you.'
      ? { allowed: false, category: 'threat', reason: 'Test threat fixture' }
      : { allowed: true, category: 'safe', reason: 'Test cricket fixture' };
  const content =
    model === 'test-moderation' ? verdict : { text: input.candidates[0] };
  response.setHeader('Content-Type', 'application/json');
  response.end(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(content) } }],
    }),
  );
});
server.listen(4419);
await once(server, 'listening');
