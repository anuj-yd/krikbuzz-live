# Evaluation walkthrough

1. **How does a reconnecting fan receive every missed ball?** Each delivery has a monotonically increasing match sequence. The browser keeps its last contiguous cursor with the feed state. The server buffers live events while reading through a MongoDB high-water mark, drains replay in order, and announces `replay_complete`. MongoDB reconciliation closes gaps.
2. **How do you prevent AI from inventing statistics?** Match Q&A recognizes a fixed allowlist of intents. It derives facts from a MongoDB snapshot and accepts only backend-generated answer candidates. Commentary and summaries also validate candidate membership. Unknown intents receive the documented non-answer.
3. **What breaks first at 100,000 concurrent fans?** Socket memory, egress, and reconnect replay are the likely limits. At 2,000 sockets per hub, 100,000 connections would require at least 50 hubs before reserve capacity. Measure reconnect storms and regional latency, and consider routing by match and sharing replay batches.
4. **Why Redis Pub/Sub?** It fans one committed event out to every API instance, which sends to its local subscribers. MongoDB supplies durable replay.
5. **Why MongoDB transactions?** The delivery, score snapshots, over state and outbox event commit together. Prediction settlement also commits with its update event. This prevents partial score updates and publication of rolled-back deliveries.
6. **How do you prevent duplicate predictions?** A unique index covers user, match, cycle, innings and over. Concurrent duplicates converge on one row and the server rejects additional requests with 409.
7. **How do you prevent submissions after an over starts?** Over start and prediction submission write the same match document. On conflict, a transaction retries against current state. An initial wide or no-ball still starts the over.
8. **How do you prevent duplicate simulator execution?** Redis leadership elects the scheduler. A per-match turn lease covers automatic and manual deliveries. MongoDB checks a monotonic fence, and a unique sequence index protects the durable log.
9. **What happens when OpenRouter is unavailable?** Deliveries continue with deterministic commentary. The worker records fallback status. Ask returns locally formatted facts for supported intents. Chat fails closed because public history contains approved messages only.
10. **How do you recover after Redis or server failure?** Outbox claims expire and can be retried. Sockets reconnect with their sequence and repair gaps from MongoDB. After simulator lease expiry, a process resumes from the persisted score and sequence. The worker uses BullMQ jobs and persistent enqueue markers on restart.

## Five-minute demo

| Time      | Show                                                                                                            | Explain                                                                               |
| --------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 0:00–0:45 | Open the verified frontend and demo match. Show live score, last deliveries, and the mobile layout.             | The fixture is fictional and MongoDB holds the authoritative score.                   |
| 0:45–1:30 | Go offline briefly and reconnect. Compare the delivery sequence.                                                | The socket resumes from its last applied cursor and fills missed deliveries.          |
| 1:30–2:30 | Sign up as a temporary fan. Predict an eligible over, show repeat prevention, and visit the leaderboard.        | The first delivery attempt locks the over and settlement uses the 10/3/0 matrix.      |
| 2:30–3:30 | Post a safe chat message and test a rejected fixture. Ask for the top scorer and then an unrelated prediction.  | Only approved messages are published. Answers come from stored match facts.           |
| 3:30–4:20 | Show real commentary updating a delivery, the innings summary, and admin controls if credentials are available. | AI work is asynchronous and manual simulation requires admin authorization.           |
| 4:20–5:00 | Switch theme, show the cached shell offline, and show the benchmark report.                                     | PWA shell caching is available. Browser push is excluded from the production profile. |

Label any unavailable deployed step as blocked. When AI produces a deterministic fallback, identify it as a fallback. Keep keys and admin credentials off the screen.
