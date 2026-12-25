import { createServer } from 'node:http';
import { once } from 'node:events';
import { afterEach, expect, it } from 'vitest';
import WebSocket from 'ws';
import { createClient } from 'redis';
import { attachHub } from '../src/websocket/hub.js';

const cleanup = [];
afterEach(async () => {
  while (cleanup.length) await cleanup.pop()();
});

it('bounds a paused native client and replays the remainder after reconnect', async () => {
  const server = createServer();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const high = 1600;
  const padding = 'x'.repeat(8192);
  let padded = true;
  cleanup.push(() => new Promise((resolve) => server.close(resolve)));
  cleanup.push(
    await attachHub({
      server,
      origin: 'http://localhost:5173',
      logger: { debug() {}, warn() {} },
      subscriber: { async pSubscribe() {} },
      Match: {
        findOne: () => ({
          select: () => ({
            lean: async () => {
              await gate;
              return { _id: 'fixture', lastCommittedSeq: high };
            },
          }),
        }),
      },
      Ball: {
        find: ({ seq }) => ({
          sort: () => ({
            limit: (limit) => ({
              lean: async () =>
                Array.from(
                  { length: Math.min(limit, seq.$lte - seq.$gt) },
                  (_, index) => ({
                    seq: seq.$gt + index + 1,
                    runs: { total: 0 },
                    cycleId: 'fixture',
                    innings: 1,
                    over: 0,
                    delivery: 1,
                    score: padded ? { padding } : {},
                    isLegal: true,
                  }),
                ),
            }),
          }),
        }),
      },
    }),
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `ws://127.0.0.1:${server.address().port}/ws?matchId=demo&since=`;
  const invalid = new WebSocket(origin + '0', {
    origin: 'https://invalid.example',
  });
  const [originError] = await once(invalid, 'error');
  expect(originError.message).toContain('400');
  const received = [];
  const record = (ws) => {
    cleanup.push(() => ws.terminate());
    ws.on('message', (raw) => {
      const ball = JSON.parse(raw);
      if (ball.type === 'ball') received.push(ball.seq);
    });
  };
  const slow = new WebSocket(origin + '0');
  record(slow);
  await once(slow, 'open');
  slow.pause();
  const closed = once(slow, 'close');
  release();
  await new Promise((resolve) => setTimeout(resolve, 300));
  slow.resume();
  await closed;
  expect(received.length).toBeLessThan(high);
  padded = false;
  record(new WebSocket(origin + String(received.at(-1) ?? 0)));
  await expect.poll(() => received.length, { timeout: 4000 }).toBe(high);
  expect(received.every((seq, index) => seq === index + 1)).toBe(true);
}, 8000);

it('repairs a delivery missed during a real Redis subscriber disconnect', async () => {
  const url = process.env.REDIS_URL ?? 'redis://localhost:6379';
  const publisher = createClient({ url });
  const subscriber = createClient({
    url,
    socket: { reconnectStrategy: () => 1500 },
  });
  for (const client of [publisher, subscriber]) {
    client.on('error', () => {});
    await client.connect();
    cleanup.push(() => {
      if (client.isOpen) client.destroy();
    });
  }
  const id = `ws-test-${process.pid}`;
  const subscriberId = await subscriber.sendCommand(['CLIENT', 'ID']);
  const rows = [];
  const server = createServer();
  cleanup.push(() => new Promise((resolve) => server.close(resolve)));
  cleanup.push(
    await attachHub({
      server,
      subscriber,
      origin: 'http://localhost:5173',
      logger: { debug() {}, warn() {} },
      Match: {
        findOne: () => ({
          select: () => ({
            lean: async () => ({ _id: id, lastCommittedSeq: rows.length }),
          }),
        }),
      },
      Ball: {
        find: ({ seq }) => ({
          sort: () => ({
            limit: () => ({
              lean: async () =>
                rows.filter((row) => row.seq > seq.$gt && row.seq <= seq.$lte),
            }),
          }),
        }),
      },
    }),
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const ws = new WebSocket(
    `ws://127.0.0.1:${server.address().port}/ws?matchId=${id}&since=0`,
  );
  cleanup.push(() => ws.terminate());
  const receipts = [];
  ws.on('message', (raw) => receipts.push(JSON.parse(raw)));
  await expect
    .poll(() => receipts.some((event) => event.type === 'replay_complete'))
    .toBe(true);
  const reconnecting = new Promise((resolve) =>
    subscriber.once('reconnecting', resolve),
  );
  const ready = new Promise((resolve) => subscriber.once('ready', resolve));
  await publisher.sendCommand(['CLIENT', 'KILL', 'ID', String(subscriberId)]);
  await reconnecting;
  const add = async (seq) => {
    const ball = {
      type: 'ball',
      matchId: id,
      seq,
      cycleId: 'cycle',
      innings: 1,
      over: 0,
      delivery: seq,
      runs: { total: 1 },
      isLegal: true,
      score: {},
    };
    rows.push(ball);
    return publisher.publish(`krikbuzz:balls:${id}`, JSON.stringify(ball));
  };
  expect(await add(1)).toBe(0);
  await expect
    .poll(() =>
      receipts
        .filter((event) => event.type === 'ball')
        .map((event) => event.seq),
    )
    .toEqual([1]);
  await ready;
  expect(await add(2)).toBe(1);
  await expect
    .poll(() =>
      receipts
        .filter((event) => event.type === 'ball')
        .map((event) => event.seq),
    )
    .toEqual([1, 2]);
}, 7000);

it('replays in order across two hubs and reconciles a missed final event', async () => {
  const rows = [];
  const listeners = [];
  const add = (seq) => {
    const row = {
      type: 'ball',
      matchId: 'demo',
      seq,
      cycleId: 'cycle',
      innings: 1,
      over: 0,
      delivery: seq,
      runs: { total: 1 },
      isLegal: true,
      score: {},
      createdAt: new Date(),
    };
    rows.push(row);
    return row;
  };
  const publish = (row) =>
    listeners.forEach((fn) => fn(JSON.stringify(row), 'krikbuzz:balls:demo'));
  add(1);
  add(2);
  let injected = false;
  const addresses = [];
  for (let i = 0; i < 2; i += 1) {
    const server = createServer();
    cleanup.push(() => new Promise((resolve) => server.close(resolve)));
    cleanup.push(
      await attachHub({
        server,
        origin: 'http://localhost:5173',
        logger: { debug() {}, warn() {} },
        subscriber: {
          async pSubscribe(_pattern, fn) {
            listeners.push(fn);
          },
        },
        Match: {
          findOne: () => ({
            select: () => ({
              lean: async () => ({
                _id: 'match',
                lastCommittedSeq: rows.length,
              }),
            }),
          }),
        },
        Ball: {
          find: ({ seq }) => ({
            sort: () => ({
              limit: () => ({
                lean: async () => {
                  if (!injected) {
                    injected = true;
                    const ball = add(3);
                    publish(ball);
                    publish(ball);
                  }
                  return rows.filter(
                    (row) => row.seq > seq.$gt && row.seq <= seq.$lte,
                  );
                },
              }),
            }),
          }),
        },
      }),
    );
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    addresses.push(server.address().port);
  }
  const receipts = addresses.map((port) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=0`);
    const seqs = [];
    ws.on('message', (raw) => {
      const event = JSON.parse(raw);
      if (event.type === 'ball') seqs.push(event.seq);
    });
    cleanup.push(() => ws.terminate());
    return seqs;
  });
  await expect
    .poll(() => receipts)
    .toEqual([
      [1, 2, 3],
      [1, 2, 3],
    ]);
  add(4);
  await expect
    .poll(() => receipts, { timeout: 2000 })
    .toEqual([
      [1, 2, 3, 4],
      [1, 2, 3, 4],
    ]);
});
