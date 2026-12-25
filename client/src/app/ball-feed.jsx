import { useEffect, useState } from 'react';
import { environment } from '../config/environment.js';
import { updateBallFeed } from './ball-feed-state.js';

export function BallFeed() {
  const [balls, setBalls] = useState([]);
  useEffect(() => {
    const controller = new AbortController();
    let cursor;
    let socket;
    let timer;
    const pending = new Map();
    async function connect() {
      try {
        if (cursor === undefined) {
          const response = await fetch(`${environment.apiUrl}/matches/demo`, {
            signal: controller.signal,
          });
          if (!response.ok) throw new Error('Match unavailable');
          const { match } = await response.json();
          const history = await fetch(
            `${environment.apiUrl}/matches/demo/balls?since=${Math.max(0, match.lastSeq - 20)}`,
            { signal: controller.signal },
          );
          if (!history.ok) throw new Error('Ball history unavailable');
          const stored = (await history.json()).balls;
          if (controller.signal.aborted) return;
          setBalls(stored.slice(-20).reverse());
          cursor = stored.at(0)?.seq ?? match.lastSeq;
        }
        if (controller.signal.aborted) return;
        const url = new URL(environment.webSocketUrl);
        url.search = new URLSearchParams({ matchId: 'demo', since: cursor });
        socket = new WebSocket(url);
        socket.onmessage = ({ data }) => {
          const event = JSON.parse(data);
          if (event.type === 'ball') {
            cursor = event.seq;
            const commentary = pending.get(event.seq);
            pending.delete(event.seq);
            setBalls((current) =>
              updateBallFeed(
                current,
                commentary ? { ...event, commentary } : event,
              ),
            );
          } else if (event.type === 'commentary') {
            if (event.ballSeq > cursor) {
              pending.set(event.ballSeq, event.text);
              if (pending.size > 20)
                pending.delete(pending.keys().next().value);
            }
            setBalls((current) => updateBallFeed(current, event));
          }
        };
        socket.onclose = () => {
          if (!controller.signal.aborted) timer = setTimeout(connect, 1500);
        };
      } catch {
        if (!controller.signal.aborted) timer = setTimeout(connect, 1500);
      }
    }
    void connect();
    return () => {
      controller.abort();
      clearTimeout(timer);
      socket?.close();
    };
  }, []);
  return (
    <section
      className="mx-auto max-w-6xl px-5 pb-12 sm:px-8"
      aria-labelledby="delivery-feed"
    >
      <h2 id="delivery-feed" className="text-2xl font-bold">
        Ball-by-ball commentary
      </h2>
      {balls.length === 0 && <p>Waiting for deliveries.</p>}
      <ol className="mt-4 space-y-2">
        {balls.map((ball) => (
          <li className="rounded-lg border border-white/10 p-3" key={ball.seq}>
            {ball.commentary}
          </li>
        ))}
      </ol>
    </section>
  );
}
