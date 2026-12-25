import { WebSocket, WebSocketServer } from 'ws';
import { channelFor } from './outbox.js';
import { deliveryLines } from '../services/ai-grounding.js';

const batchSize = 128;
const maxBufferedBytes = 256 * 1024;

function frame(ball, matchId) {
  return {
    type: 'ball',
    matchId,
    seq: ball.seq,
    cycleId: String(ball.cycleId),
    innings: ball.innings,
    over: ball.over,
    ball: ball.delivery,
    runs: ball.runs.total,
    isLegal: ball.isLegal,
    wicket: ball.wicket,
    extras: ball.extras,
    score: ball.score,
    persistedAt: ball.createdAt,
    commentary: ball.extras ? deliveryLines(ball)[0] : undefined,
  };
}

export async function attachHub({
  server,
  subscriber,
  Match,
  Ball,
  origin,
  logger,
}) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 1024,
    perMessageDeflate: false,
  });
  const rooms = new Map();
  function send(client, message) {
    if (client.ws.readyState !== WebSocket.OPEN) return false;
    if (client.ws.bufferedAmount > maxBufferedBytes) {
      client.ws.terminate();
      return false;
    }
    client.ws.send(message);
    return true;
  }
  function emit(client, ball, message) {
    if (ball.seq === client.cursor + 1 && send(client, message))
      client.cursor = ball.seq;
  }
  async function catchUp(room) {
    if (room.work) return room.work;
    room.work = (async () => {
      const match = await Match.findOne({ publicId: room.id })
        .select('lastCommittedSeq')
        .lean();
      if (!match) {
        for (const client of room.clients)
          client.ws.close(1008, 'Unknown match');
        return;
      }
      const clients = [...room.clients];
      const high = match.lastCommittedSeq;
      for (const client of clients)
        if (client.cursor > high) client.ws.close(1008, 'Cursor ahead');
      const active = clients.filter(
        (client) => client.ws.readyState === WebSocket.OPEN,
      );
      let cursor = active.reduce(
        (lowest, client) => Math.min(lowest, client.cursor),
        high,
      );
      while (
        cursor < high &&
        active.some((client) => client.ws.readyState === WebSocket.OPEN)
      ) {
        const rows = await Ball.find({
          matchId: match._id,
          seq: { $gt: cursor, $lte: high },
        })
          .sort({ seq: 1 })
          .limit(batchSize)
          .lean();
        if (!rows.length || rows[0].seq !== cursor + 1)
          throw new Error('Missing committed ball');
        for (const row of rows) {
          if (row.seq !== cursor + 1)
            throw new Error('Noncontiguous committed ball history');
          const message = JSON.stringify(frame(row, room.id));
          for (const client of active) emit(client, row, message);
          cursor = row.seq;
        }
      }
      for (const client of active) {
        for (const [seq, message] of [...room.buffer].sort(([a], [b]) => a - b))
          emit(client, { seq }, message);
        if (
          client.replaying &&
          client.cursor >= high &&
          send(
            client,
            JSON.stringify({
              type: 'replay_complete',
              matchId: room.id,
              seq: client.cursor,
            }),
          )
        )
          client.replaying = false;
      }
      if ([...room.clients].every((client) => !client.replaying))
        room.buffer.clear();
    })()
      .catch((err) =>
        logger.warn(
          { err, matchId: room.id },
          'WebSocket reconciliation failed',
        ),
      )
      .finally(() => {
        room.work = undefined;
      });
    return room.work;
  }
  await subscriber.pSubscribe(channelFor('*'), (raw, channel) => {
    const room = rooms.get(channel.slice(channelFor('').length));
    if (!room) return;
    try {
      const ball = JSON.parse(raw);
      if (
        ['leaderboard', 'chat', 'commentary', 'innings_summary'].includes(
          ball.type,
        ) &&
        ball.matchId === room.id
      ) {
        for (const client of room.clients) send(client, raw);
        return;
      }
      if (
        !Number.isSafeInteger(ball.seq) ||
        ball.matchId !== room.id ||
        ball.type !== 'ball'
      )
        return;
      const message = JSON.stringify(frame(ball, room.id));
      let gap = false;
      for (const client of room.clients) {
        if (client.replaying) continue;
        if (ball.seq > client.cursor + 1) gap = true;
        emit(client, ball, message);
      }
      if (gap || [...room.clients].some((client) => client.replaying)) {
        room.buffer.set(ball.seq, message);
        if (room.buffer.size > 256)
          room.buffer.delete(room.buffer.keys().next().value);
        if (gap) void catchUp(room);
      }
    } catch (err) {
      logger.warn({ err, matchId: room.id }, 'Invalid ball event');
    }
  });
  function upgrade(request, socket, head) {
    let url;
    try {
      url = new URL(request.url, 'http://localhost');
    } catch {
      socket.destroy();
      return;
    }
    const id = url.searchParams.get('matchId');
    const since = url.searchParams.get('since');
    if (
      url.pathname !== '/ws' ||
      !/^[\w-]{1,64}$/.test(id ?? '') ||
      !/^\d{1,16}$/.test(since ?? '') ||
      !Number.isSafeInteger(Number(since)) ||
      [...url.searchParams].length !== 2 ||
      (request.headers.origin && request.headers.origin !== origin) ||
      wss.clients.size >= 2000
    ) {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      if (!rooms.has(id))
        rooms.set(id, { id, clients: new Set(), buffer: new Map() });
      const room = rooms.get(id);
      const client = {
        ws,
        cursor: Number(since),
        replaying: true,
        alive: true,
      };
      room.clients.add(client);
      ws.on('error', (err) =>
        logger.debug({ err, matchId: id }, 'WebSocket error'),
      );
      ws.on('pong', () => {
        client.alive = true;
      });
      ws.on('message', () => ws.close(1008, 'Read-only feed'));
      ws.on('close', () => {
        room.clients.delete(client);
        if (!room.clients.size) rooms.delete(id);
      });
      logger.debug(
        { matchId: id, since: client.cursor },
        'WebSocket connected',
      );
      send(client, JSON.stringify({ type: 'connected', matchId: id }));
      void catchUp(room);
    });
  }
  server.on('upgrade', upgrade);
  const reconcile = setInterval(() => {
    for (const room of rooms.values()) void catchUp(room);
  }, 500);
  const heartbeat = setInterval(() => {
    for (const room of rooms.values())
      for (const client of room.clients) {
        if (!client.alive) client.ws.terminate();
        else {
          client.alive = false;
          client.ws.ping();
        }
      }
  }, 20_000);
  return () => {
    server.off('upgrade', upgrade);
    clearInterval(reconcile);
    clearInterval(heartbeat);
    for (const ws of wss.clients) ws.terminate();
    wss.close();
  };
}
