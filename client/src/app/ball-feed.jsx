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
  function ballBadge(ball) {
    if (ball.wicket || ball.isWicket) {
      return { label: 'W', color: 'bg-red-600 text-white', outcome: 'WICKET' };
    }
    const runs =
    typeof ball.runs === 'number'
      ? ball.runs
      : (ball.runs?.total ?? ball.totalRuns ?? 0);
    if (runs === 6) {
      return { label: '6', color: 'bg-emerald-600 text-white', outcome: 'SIX' };
    }
    if (runs === 4) {
      return {
        label: '4',
        color: 'bg-emerald-600 text-white',
        outcome: 'FOUR',
      };
    }
    if (runs === 0) {
      return {
        label: '0',
        color: 'bg-slate-700 text-slate-200',
        outcome: 'Dot',
      };
    }
    if (runs === 1) {
      return {
        label: '1',
        color: 'bg-slate-700 text-slate-200',
        outcome: 'Single',
      };
    }
    return {
      label: String(runs),
      color: 'bg-slate-700 text-slate-200',
      outcome: `${runs} runs`,
    };
  }

  return (
    <section aria-labelledby="delivery-feed">
      <h2 id="delivery-feed" className="text-base font-bold">
        Ball-by-ball
      </h2>
      {balls.length === 0 && (
        <p className="mt-3 text-sm" style={{ color: 'var(--kb-muted)' }}>
          Waiting for deliveries.
        </p>
      )}
      <ol className="mt-3 divide-y" style={{ borderColor: 'var(--kb-border)' }}>
        {balls.slice(0, 6).map((ball) => {
          const badge = ballBadge(ball);
          const overLabel =
            ball.over !== undefined && ball.delivery !== undefined
              ? `${ball.over}.${ball.delivery}`
              : `#${ball.seq}`;
          return (
            <li
              className="flex items-start gap-3 py-3"
              style={{ borderColor: 'var(--kb-border)' }}
              key={ball.seq}
            >
              <span
                className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${badge.color}`}
              >
                {badge.label}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {overLabel} · {badge.outcome}
                </p>
                <p
                  className="mt-0.5 text-sm"
                  style={{ color: 'var(--kb-muted)' }}
                >
                  {ball.commentary ||
                    `${badge.outcome} on delivery ${overLabel}.`}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
