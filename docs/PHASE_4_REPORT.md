# Phase 4 WebSocket Delivery

The public `/ws?matchId=demo&since=0` feed attaches to the existing HTTP server. The hub sends top-level ball sequences and uses the persisted delivery ordinal for `ball`, including illegal deliveries. Only ball frames advance the server-side cursor.

The simulator commits the ball, match snapshot and outbox row in one MongoDB transaction. Dispatchers claim eligible rows atomically with a five-second recovery lease, publish over dedicated Redis connections, and acknowledge using the claim token. A crash after publish can repeat an event. The hub discards sequences at or below each cursor and waits for MongoDB recovery before sending across gaps.

Each API process subscribes before accepting upgrades. New sockets register as replaying before their first high-water query. The hub reads sorted MongoDB batches through that watermark, then drains contiguous buffered events and switches the socket to live mode in the same JavaScript turn. The periodic check runs once per active match room and repairs missing events even when Redis delivers no subsequent frame. Redis reconnect uses the subscriber client's automatic resubscription. MongoDB remains the replay source.

The simulator's Redis leadership lease controls scheduling. The per-delivery lease and MongoDB fencing check apply to automatic and manual deliveries. A superseded fence cannot write through a newer fence. The unique sequence index provides an additional database constraint.

The hub caps each process at 2,000 sockets, each inbound frame at 1 KiB, and each room's event buffer at 256 items. Replay uses 128-row batches. A socket exceeding the outbound byte budget is terminated and can reconnect using its last received sequence. Ping/pong removes dead sockets. Browser origins must match CLIENT_URL. Non-browser clients may omit Origin.

## Load test

Run two API processes pointed at the same isolated MongoDB and Redis, with automatic simulation stopped. Set LOAD_API_URLS to the comma-separated API origins and LOAD_ADMIN_TOKEN to a test administrator's bearer token. Run `node scripts/load-ws.js`. The runner reports actual client receive timestamps relative to the stored ball creation timestamp, which precedes commit and gives a conservative latency estimate on a shared clock. It tests live delivery to all 50 clients and separately verifies ordered replay after 10 reconnect. Offline deliveries are checked for completeness because the disconnect duration contributes to their receive delay.

## Measured local run

Two API processes shared Docker MongoDB and Redis. Fifty clients received all 1,250 expected messages, with no duplicates or out-of-order sequences. The 500 continuously connected timing samples had a p50 of 42 ms, p95 of 53 ms, p99 of 54 ms and maximum of 54 ms. All 500 met the one-second target. The run included reconnect and new deliveries during reconnect. The separate Redis-disconnect test exercises recovery without including outage latency in these figures.

The final suite passed 43 tests across the client and server, including the real Redis subscriber disconnect and resubscription test. ESLint, Prettier and the Vite production build passed.

## Scaling to 100,000 fans

Plan for at least 50 hub processes at the current connection cap, plus capacity for rolling restarts and uneven match traffic. Measure socket memory, TLS and file descriptor limits, egress, heartbeat traffic, and reconnect bursts. Redis distributes each event to hub processes and each hub fans out locally. The current wildcard subscription sends events to hubs even when they have no local viewers for that match. Match-affine routing, a replay cache or shared replay batches across nodes, and reconnect jitter are candidates for larger deployments. MongoDB read traffic, unbounded history retention and outbox collection growth also need capacity planning. This phase tests 50 fans.
