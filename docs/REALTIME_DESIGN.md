# Krikbuzz Live Real Time Design

## Guarantees

For a match, every ball has a unique monotonically increasing integer `seq`. A client that reconnects with `since=N` receives every committed ball with sequence greater than N in order, including balls committed during replay. Delivery is at least once; clients deduplicate by `(matchId, seq)`. Under healthy conditions, every connected client should receive a persisted live ball within one second.

## Atomic sequence and persistence

The simulator opens a MongoDB transaction and:

1. Validates its current simulator fencing token.
2. Atomically increments `Match.nextSeq` and captures the new value.
3. Applies the delivery to Innings and Over aggregates.
4. Inserts the immutable Ball with that sequence and score snapshot.
5. Inserts a `ball.persisted` OutboxEvent containing the same sequence.
6. Commits.

No WebSocket or Redis operation occurs inside the transaction. A commit failure produces no observable ball. A publish failure leaves a durable pending outbox row for retry.

```mermaid
sequenceDiagram
  participant S as Simulator
  participant M as MongoDB
  participant O as Outbox relay
  participant R as Redis
  participant W as WebSocket hubs
  S->>M: transaction increment seq update score insert Ball and Outbox
  M-->>S: commit
  O->>M: claim pending event
  O->>R: publish ball event
  R-->>W: fan out to every instance
  O->>M: mark published
  W-->>W: deduplicate and order
  W-->>W: send to subscribed clients
```

## Transactional outbox relay

Relays claim events with an atomic status/lease update, publish them to `match:{matchId}:events`, then mark them published. A crashed relay leaves an expired lease that another relay can reclaim. Retries use bounded exponential backoff with jitter; poison events move to `dead` after a configured limit and alert operators. Publishing and marking cannot be atomic across MongoDB and Redis, so duplicates are expected and harmless.

Outbox lag is measured from Ball `createdAt` to Redis publish. The relay should poll/change-stream continuously and prioritize match events to keep healthy p99 below one second.

## Multi-instance WebSocket hubs

Every API instance subscribes to Redis channels for matches with local clients. Each instance keeps only ephemeral socket state: match subscription, last sent/acknowledged sequence, heartbeat time, and buffered byte count. All authoritative history comes from MongoDB.

WebSocket URL: `/ws?matchId=id&since=seq`. Upgrade validates query parameters and match existence. Authentication is optional for public score streaming; an optional JWT may add user context without changing score access.

Messages include a protocol version. Ball messages always include `type:"ball"` and integer `seq`. Control messages include `ready`, `ping`, `pong`, `gap`, and structured `error`.

## Race-free replay

Fetching missed balls and then subscribing is unsafe: a ball can commit after the query's final result but before the Redis subscription becomes active. That ball is absent from both the replay response and future live messages, creating a permanent gap.

The hub uses subscribe-buffer-replay-drain:

```mermaid
sequenceDiagram
  participant C as Client
  participant H as WebSocket hub
  participant R as Redis
  participant M as MongoDB
  C->>H: connect matchId and since N
  H->>R: subscribe match channel
  H->>H: buffer live events
  H->>M: query Balls seq greater than N ordered
  M-->>H: replay batch through high water mark H
  H-->>C: replay N plus 1 through H
  H->>H: sort buffer and discard seq at or below H
  H-->>C: drain contiguous buffered events
  H-->>C: ready with lastSeq
  H->>H: switch to direct ordered live mode
```

If the buffer reveals a sequence gap, the hub queries MongoDB for the missing range before sending later events. This algorithm also handles a Redis duplicate of a replayed ball.

## Ordering, duplicates, and gaps

Each hub maintains `nextExpectedSeq` per socket. Events below it are duplicates and discarded. The exact expected sequence is sent. Events above it enter a bounded ordered buffer while MongoDB fills the missing range. Clients independently keep the highest contiguous sequence, ignore duplicates, and reconnect with that cursor if a gap remains beyond a short timeout.

Because different Redis publishers may deliver out of transaction order during retries, sequence—not arrival time—defines ordering. REST `GET /balls?since=` is a recovery path and returns ascending sequences with a bounded page size.

## Heartbeats and backpressure

The server sends WebSocket ping frames every 20 seconds and terminates sockets that do not pong within 10 seconds. Application-level heartbeat metadata may include the latest persisted sequence to help clients detect silent gaps.

Before each send, the hub checks `socket.bufferedAmount`. Above the warning threshold it pauses live sends and uses a small per-client ordered buffer. Above the hard byte/event threshold, or after a maximum slow period, it closes the socket with a retryable code; the client reconnects using its last contiguous sequence. The system never drops an arbitrary ball and continues as if delivery succeeded.

## Simulator leader election and fencing

Candidates acquire a Redis lease keyed by match with a short TTL using a unique owner token. Acquisition also increments a monotonic fencing counter stored durably on Match (or obtained from Redis then checked against Match). Every scoring transaction requires the candidate's fence to equal `Match.simulatorFence`. The leader renews well before expiry and stops generating immediately when renewal fails.

Redis lease ownership alone is insufficient: a paused former leader can resume after lease expiry. The newer leader receives a higher fence, and MongoDB rejects the stale leader's transaction even if it still believes it owns the lease.

## Crash recovery

- Simulator crash before commit: transaction rolls back; no ball exists.
- Crash after commit before publish: outbox relay publishes the pending event.
- Crash after publish before outbox acknowledgement: relay republishes; hubs/clients deduplicate.
- Hub crash: clients reconnect to another instance and replay from MongoDB.
- Redis restart: live fan-out pauses, MongoDB continues as authority, outbox retries, and reconnect replay repairs gaps.
- Leader crash: lease expires, a new fenced leader loads active MatchCycle/Innings/Over state and resumes without resetting sequence.
- Cycle rollover crash: the transaction leaves either the old cycle active or the complete new cycle active, never a partial rollover.

## Capacity test target

The 50-client test timestamps the committed Ball and receipt at each client. With all clients connected across at least two API instances, every client must receive every tested ball, p99 commit-to-receipt must be below one second, no client may observe non-increasing sequence, and reconnect scenarios must have zero permanent gaps.
