import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import mongoose from 'mongoose';
import WebSocket from 'ws';
import { Ball } from '../server/src/models/ball.model.js';
import { Match } from '../server/src/models/match.model.js';
import { Prediction } from '../server/src/models/prediction.model.js';
import { ChatMessage } from '../server/src/models/chat-message.model.js';

const uri =
  process.env.AUDIT_MONGO_URI ??
  `mongodb://localhost:27017/krikbuzz_audit_${randomUUID().replaceAll('-', '')}_test?replicaSet=rs0`;
assert.match(new URL(uri).pathname, /\/krikbuzz_audit_[a-zA-Z0-9]+_test$/);
const env = {
  ...process.env,
  MONGODB_URI: uri,
  JWT_SECRET: randomUUID() + randomUUID(),
  AI_ENABLED: 'false',
  SIMULATOR_ENABLED: 'true',
  SIMULATOR_INTERVAL_MS: '3000',
  SIMULATOR_SEED: '42',
  LOG_LEVEL: 'silent',
};
const ports = [4420, 4421];
const children = new Set();
function start(file, extra = {}) {
  const child = spawn(process.execPath, [file], {
    env: { ...env, ...extra },
    stdio: 'inherit',
  });
  children.add(child);
  child.once('exit', () => children.delete(child));
  return child;
}
async function stop(child) {
  if (child?.exitCode !== null || !child) return;
  const ended = once(child, 'exit');
  child.kill();
  await ended;
}
async function waitFor(check, label, ms = 20_000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await check()) return;
    await sleep(35);
  }
  throw new Error(`Timed out: ${label}`);
}
async function ready(port) {
  await waitFor(async () => {
    try {
      return (
        await fetch(`http://localhost:${port}/api/ready`, {
          signal: AbortSignal.timeout(1000),
        })
      ).ok;
    } catch {
      return false;
    }
  }, `API ${port}`);
}
const clients = Array.from({ length: 50 }, (_, i) => ({
  port: ports[i % 2],
  cursor: 0,
  receipts: new Map(),
  windows: [],
  duplicates: 0,
  outOfOrder: 0,
}));
function connect(client) {
  const ws = new WebSocket(
    `ws://localhost:${client.port}/ws?matchId=demo&since=${client.cursor}`,
  );
  client.ws = ws;
  client.live = false;
  const window = { start: Date.now(), end: Infinity };
  client.windows.push(window);
  ws.on('error', () => {});
  ws.on('close', () => {
    window.end = Date.now();
    client.live = false;
  });
  ws.on('message', (raw) => {
    const ball = JSON.parse(raw);
    if (ball.type === 'replay_complete') client.live = true;
    if (ball.type !== 'ball') return;
    assert.equal(ball.matchId, 'demo');
    assert.equal(typeof ball.runs, 'number');
    assert.ok(Number.isSafeInteger(ball.seq));
    if (client.receipts.has(ball.seq)) client.duplicates += 1;
    if (ball.seq !== client.cursor + 1) client.outOfOrder += 1;
    client.receipts.set(ball.seq, Date.now());
    client.cursor = Math.max(ball.seq, client.cursor);
  });
}
async function disconnect(group) {
  await Promise.all(
    group.map(async (client) => {
      if (client.ws.readyState === WebSocket.CLOSED) return;
      const closed = once(client.ws, 'close');
      client.ws.terminate();
      await closed;
    }),
  );
}
const high = async () =>
  (await Match.findOne({ publicId: 'demo' }).lean())?.lastCommittedSeq ?? 0;
const reach = (seq) =>
  waitFor(async () => (await high()) >= seq, `persisted seq ${seq}`, 35_000);
try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  let api = start('server/src/server.js', { PORT: String(ports[0]) });
  await ready(ports[0]);
  start('server/src/server.js', { PORT: String(ports[1]) });
  await ready(ports[1]);
  const health = await fetch(`http://localhost:${ports[0]}/api/health`);
  assert.deepEqual(await health.json(), { status: 'ok' });
  const listing = await fetch(`http://localhost:${ports[0]}/api/matches`).then(
    (res) => res.json(),
  );
  assert.equal(listing.matches[0].id, 'demo');
  clients.forEach(connect);
  await waitFor(
    () => clients.every((client) => client.live),
    '50 replay-complete frames',
  );
  let simulator = start('server/src/simulator/process.js');
  const contender = start('server/src/simulator/process.js');
  await reach(2);
  const replaying = clients.slice(0, 10);
  await waitFor(
    () => replaying.every((client) => client.cursor >= 2),
    'initial replay subset',
  );
  await disconnect(replaying);
  await reach(4);
  replaying.forEach(connect);
  await waitFor(
    () => replaying.every((client) => client.cursor >= 4),
    'offline replay',
  );
  await reach(6);
  const restarted = clients.filter(({ port }) => port === ports[0]);
  await stop(api);
  await waitFor(
    () => restarted.every(({ ws }) => ws.readyState === WebSocket.CLOSED),
    'API sockets closed',
  );
  await reach(7);
  api = start('server/src/server.js', { PORT: String(ports[0]) });
  await ready(ports[0]);
  restarted.forEach(connect);
  await waitFor(
    () => restarted.every((client) => client.cursor >= 7),
    'API restart replay',
  );
  await stop(contender);
  await stop(simulator);
  const beforeRestart = await high();
  simulator = start('server/src/simulator/process.js');
  await reach(beforeRestart + 2);
  await stop(simulator);
  const committed = await Ball.find().sort({ seq: 1 }).lean();
  await waitFor(
    () => clients.every((client) => client.cursor >= committed.at(-1).seq),
    'all fan delivery',
  );
  const latencies = [];
  let received = 0;
  let lateCatchups = 0;
  for (const client of clients)
    for (const ball of committed) {
      const receipt = client.receipts.get(ball.seq);
      if (!receipt) continue;
      received += 1;
      const startTime = ball.createdAt.getTime();
      if (
        client.windows.some(
          ({ start, end }) => start <= startTime && receipt <= end,
        )
      )
        latencies.push(receipt - startTime);
      else if (receipt - startTime > 1000) lateCatchups += 1;
    }
  latencies.sort((a, b) => a - b);
  const p = (percentile) =>
    latencies[Math.ceil(latencies.length * percentile) - 1];
  const totals = {
    committed: committed.length,
    expected: committed.length * clients.length,
    received,
    missing: committed.length * clients.length - received,
    clients: clients.length,
    instances: ports.length,
    duplicate: clients.reduce((total, client) => total + client.duplicates, 0),
    outOfOrder: clients.reduce((total, client) => total + client.outOfOrder, 0),
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    maximum: latencies.at(-1),
    liveSamples: latencies.length,
    liveOver1000ms: latencies.filter((ms) => ms > 1000).length,
    lateCatchups,
    intervalsMs: committed
      .slice(1)
      .map((ball, index) => ball.createdAt - committed[index].createdAt),
  };
  console.log(JSON.stringify(totals));
  const match = await Match.findOne({ publicId: 'demo' }).lean();
  for (const [name, query] of [
    [
      'replay',
      Ball.find({ matchId: match._id, seq: { $gt: 0 } }).sort({ seq: 1 }),
    ],
    [
      'leaderboard-filter',
      Prediction.find({
        matchId: match._id,
        cycleId: match.currentCycleId,
        status: 'settled',
      }),
    ],
    [
      'chat-pagination',
      ChatMessage.find({ matchId: match._id, moderationStatus: 'approved' })
        .sort({ _id: -1 })
        .limit(25),
    ],
  ]) {
    const { executionStats } = await query.explain('executionStats');
    console.log(
      JSON.stringify({
        plan: name,
        returned: executionStats.nReturned,
        keys: executionStats.totalKeysExamined,
        documents: executionStats.totalDocsExamined,
      }),
    );
  }
  assert.deepEqual(
    committed.map(({ seq }) => seq),
    committed.map((_, index) => index + 1),
  );
  assert.equal(
    totals.missing +
      totals.duplicate +
      totals.outOfOrder +
      totals.liveOver1000ms,
    0,
  );
  const root = `http://localhost:${ports[1]}/api`;
  const rest = await fetch(`${root}/matches/demo/balls?since=2`).then(
    (response) => response.json(),
  );
  assert.deepEqual(Object.keys(rest), ['balls']);
  assert.deepEqual(
    rest.balls.map(({ seq }) => seq),
    committed.slice(2).map(({ seq }) => seq),
  );
  const standings = await fetch(`${root}/matches/demo/leaderboard`).then(
    (response) => response.json(),
  );
  assert.deepEqual(Object.keys(standings).sort(), ['cycleId', 'entries']);
  const chat = await fetch(`${root}/matches/demo/chat?limit=1`).then(
    (response) => response.json(),
  );
  assert.deepEqual(Object.keys(chat).sort(), ['messages', 'nextCursor']);
  for (const [path, body] of [
    ['/matches/demo/predictions', { innings: 1, over: 6, bucket: '6-10' }],
    ['/matches/demo/chat', { text: 'What a fantastic boundary!' }],
    ['/matches/demo/ask', { question: 'Who is the top scorer?' }],
    ['/matches/demo/simulate', { operation: 'delivery' }],
  ]) {
    const response = await fetch(root + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 401);
  }
  const wrongOrigin = await fetch(root + '/health', {
    headers: { Origin: 'https://invalid.example' },
  });
  assert.notEqual(
    wrongOrigin.headers.get('access-control-allow-origin'),
    'https://invalid.example',
  );
  console.log('External REST and native WebSocket checks passed');
} finally {
  await Promise.all(
    clients.filter(({ ws }) => ws).map((client) => disconnect([client])),
  );
  await Promise.all([...children].map(stop));
  await mongoose.disconnect();
}
