import { once } from 'node:events';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';

const endpoints = (
  process.env.LOAD_API_URLS ?? 'http://localhost:4000,http://localhost:4001'
).split(',');
const token = process.env.LOAD_ADMIN_TOKEN;
assert.equal(new Set(endpoints).size, 2, 'Supply two distinct API endpoints');
assert.ok(token, 'Set LOAD_ADMIN_TOKEN for an isolated test environment');
const first = await fetch(`${endpoints[0]}/api/matches/demo`).then((response) =>
  response.json(),
);
const baseline = first.match.lastSeq;
const clients = Array.from({ length: 50 }, (_, index) => ({
  origin: endpoints[index % 2],
  cursor: baseline,
  receipts: new Map(),
}));
const errors = [];
const expected = [];

function connect(client) {
  const url = new URL('/ws', client.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = new URLSearchParams({ matchId: 'demo', since: client.cursor });
  client.ws = new WebSocket(url);
  client.ws.on('error', (error) => errors.push(error.message));
  client.ws.on('message', (raw) => {
    const message = JSON.parse(raw);
    if (message.type !== 'ball') return;
    if (message.seq !== client.cursor + 1)
      errors.push(`Invalid sequence ${message.seq} after ${client.cursor}`);
    client.cursor = message.seq;
    client.receipts.set(message.seq, Date.now());
  });
  return once(client.ws, 'open');
}

async function produce(count, measureLatency) {
  for (let i = 0; i < count; i += 1) {
    const response = await fetch(`${endpoints[0]}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ operation: 'delivery' }),
    });
    assert.equal(response.status, 201);
    const { ball } = await response.json();
    expected.push({
      seq: ball.seq,
      persisted: Date.parse(ball.createdAt),
      measureLatency,
    });
    assert.ok(Number.isFinite(expected.at(-1).persisted));
  }
}

async function waitFor(predicate) {
  const deadline = Date.now() + 10_000;
  while (!predicate() && Date.now() < deadline) await delay(20);
  assert.ok(predicate(), 'Timed out awaiting WebSocket deliveries');
}

try {
  await Promise.all(clients.map(connect));
  await produce(10, true);
  await waitFor(() =>
    clients.every((client) => client.cursor >= expected.at(-1).seq),
  );
  const reconnecting = clients.slice(0, 10);
  await Promise.all(
    reconnecting.map(async ({ ws }) => {
      const closed = once(ws, 'close');
      ws.close();
      await closed;
    }),
  );
  await produce(10, false);
  await Promise.all([
    Promise.all(reconnecting.map(connect)),
    produce(5, false),
  ]);
  await waitFor(() =>
    clients.every((client) => client.cursor >= expected.at(-1).seq),
  );
  const latencies = [];
  let received = 0;
  for (const client of clients)
    for (const ball of expected) {
      const receipt = client.receipts.get(ball.seq);
      if (receipt === undefined) continue;
      received += 1;
      if (ball.measureLatency) latencies.push(receipt - ball.persisted);
    }
  latencies.sort((a, b) => a - b);
  const percentile = (p) => latencies[Math.ceil(p * latencies.length) - 1];
  const total = clients.length * expected.length;
  console.log(
    JSON.stringify({
      clients: clients.length,
      instances: endpoints.length,
      received,
      total,
      successRate: received / total,
      latencySamples: latencies.length,
      p50: percentile(0.5),
      p95: percentile(0.95),
      p99: percentile(0.99),
      max: latencies.at(-1),
    }),
  );
  assert.equal(received, total);
  assert.deepEqual(errors, []);
  assert.ok(
    latencies.every((latency) => latency >= 0 && latency <= 1000),
    'At least one live delivery missed the 1000 ms target or clocks differ',
  );
} finally {
  for (const client of clients) client.ws?.terminate();
}
