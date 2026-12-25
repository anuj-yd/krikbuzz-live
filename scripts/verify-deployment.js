import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import WebSocket from 'ws';

const frontend = new URL(process.env.PUBLIC_FRONTEND_URL ?? '');
const api = new URL(process.env.PUBLIC_API_URL ?? '');
assert.equal(frontend.protocol, 'https:');
assert.equal(api.protocol, 'https:');
assert.equal(api.pathname, '/api');
assert.ok(
  !frontend.username && !frontend.password && !api.username && !api.password,
);
const request = (path) =>
  fetch(`${api.origin}/api${path}`, {
    signal: AbortSignal.timeout(8000),
    headers: { Origin: frontend.origin },
  });
async function json(path) {
  const response = await request(path);
  assert.ok(response.ok, `${path} returned ${response.status}`);
  return response.json();
}
const page = await fetch(new URL('/matches/demo', frontend), {
  signal: AbortSignal.timeout(8000),
});
assert.ok(
  page.ok && page.headers.get('content-type')?.includes('text/html'),
  'Frontend deep link failed',
);
const health = await request('/health');
assert.equal(
  health.headers.get('access-control-allow-origin'),
  frontend.origin,
);
assert.deepEqual(await health.json(), { status: 'ok' });
const foreign = await fetch(`${api.origin}/api/health`, {
  signal: AbortSignal.timeout(8000),
  headers: { Origin: 'https://foreign.example.invalid' },
});
assert.notEqual(
  foreign.headers.get('access-control-allow-origin'),
  'https://foreign.example.invalid',
);
assert.equal((await json('/ready')).status, 'ok');
const initial = (await json('/matches/demo')).match.lastSeq;
const clients = Array.from({ length: 50 }, () => ({
  cursor: initial,
  live: false,
  seen: new Map(),
}));
const errors = [];

function connect(client) {
  const url = new URL('/ws', api);
  url.protocol = 'wss:';
  url.search = new URLSearchParams({ matchId: 'demo', since: client.cursor });
  const socket = new WebSocket(url, {
    origin: frontend.origin,
    handshakeTimeout: 8000,
  });
  client.socket = socket;
  client.live = false;
  socket.on('error', (error) => errors.push(error.message));
  socket.on('message', (raw) => {
    const frame = JSON.parse(raw);
    if (frame.type === 'replay_complete') client.live = true;
    if (frame.type !== 'ball') return;
    if (
      frame.matchId !== 'demo' ||
      frame.seq !== client.cursor + 1 ||
      client.seen.has(frame.seq)
    )
      errors.push(`Invalid sequence ${frame.seq}`);
    client.seen.set(frame.seq, {
      time: Date.now(),
      persistedAt: Date.parse(frame.persistedAt),
    });
    client.cursor = frame.seq;
  });
}
async function until(check, message) {
  const deadline = Date.now() + 40_000;
  while (Date.now() < deadline && !errors.length) {
    if (check()) return;
    await delay(50);
  }
  throw new Error(errors[0] ?? message);
}

try {
  clients.forEach(connect);
  await until(
    () => clients.every(({ live }) => live),
    '50 sockets did not finish initial replay',
  );
  const start = Math.max(...clients.map(({ cursor }) => cursor));
  await until(
    () => clients.every(({ cursor }) => cursor >= start + 10),
    'Ten new balls did not reach 50 clients',
  );
  const measured = clients
    .flatMap(({ seen }) =>
      Array.from({ length: 10 }, (_, index) => {
        const record = seen.get(start + index + 1);
        return record ? record.time - record.persistedAt : NaN;
      }),
    )
    .sort((a, b) => a - b);
  const percentile = (p) => measured[Math.ceil(measured.length * p) - 1];
  const late = measured.filter(
    (value) => !Number.isFinite(value) || value < 0 || value > 1000,
  ).length;
  const replay = clients.slice(0, 10);
  const replayStart = replay.map(({ cursor }) => cursor);
  await Promise.all(
    replay.map(async ({ socket }) => {
      const closed = once(socket, 'close');
      socket.close();
      await closed;
    }),
  );
  const next = Math.max(...clients.slice(10).map(({ cursor }) => cursor)) + 3;
  await until(
    () => clients.slice(10).every(({ cursor }) => cursor >= next),
    'Simulation stopped during disconnect',
  );
  replay.forEach(connect);
  await until(
    () => replay.every(({ live, cursor }) => live && cursor >= next),
    'Resumed sockets did not catch up',
  );
  replay.forEach(({ seen }, index) => {
    for (let seq = replayStart[index] + 1; seq <= next; seq += 1)
      assert.ok(seen.has(seq), `Replay missing ${seq}`);
  });
  console.log(
    JSON.stringify({
      clients: clients.length,
      sampledBalls: 10,
      liveDeliveries: measured.length,
      p50: percentile(0.5),
      p95: percentile(0.95),
      p99: percentile(0.99),
      max: measured.at(-1),
      lateOrInvalid: late,
      replayClients: replay.length,
    }),
  );
  assert.equal(errors.length, 0);
  assert.equal(
    late,
    0,
    'Live samples missed 1000 ms or client clock is out of sync',
  );
} finally {
  for (const client of clients) client.socket?.terminate();
}
