import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { environment } from '../config/environment.js';
import { api } from './api.js';
import { updateBallFeed } from './ball-feed-state.js';

export function applyContiguous(state, ball) {
  if (!Number.isSafeInteger(ball.seq) || ball.seq <= state.cursor) return state;
  if (ball.seq !== state.cursor + 1) return null;
  return { cursor: ball.seq, balls: updateBallFeed(state.balls, ball) };
}

const initial = { cursor: 0, balls: [] };

export function useMatchFeed(id) {
  const queries = useQueryClient();
  const [state, setState] = useState(initial);
  const [status, setStatus] = useState('Connecting');

  useEffect(() => {
    const abort = new AbortController();
    const key = `krikbuzz.feed.${environment.apiUrl}.${id}`;
    const path = `/matches/${encodeURIComponent(id)}`;
    let checkpoint;
    let socket;
    let timer;
    let failures = 0;
    const pending = new Map();
    const refresh = (resource) =>
      void queries.invalidateQueries(
        { queryKey: [resource, id] },
        { cancelRefetch: false },
      );
    const setCheckpoint = (next) => {
      checkpoint = next;
      setState(next);
      try {
        sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* Storage can be unavailable. */
      }
    };
    function schedule() {
      if (abort.signal.aborted) return;
      setStatus(navigator.onLine ? 'Reconnecting' : 'Offline');
      const delay = Math.min(15000, 500 * 2 ** Math.min(failures++, 5));
      timer = setTimeout(connect, delay * (0.75 + Math.random() * 0.5));
    }
    async function connect() {
      if (abort.signal.aborted) return;
      try {
        if (!checkpoint) {
          const { match } = await api(path, { signal: abort.signal });
          if (abort.signal.aborted) return;
          let saved;
          try {
            saved = JSON.parse(sessionStorage.getItem(key));
          } catch {
            /* Use server history. */
          }
          if (
            saved &&
            saved.cursor > 0 &&
            saved.cursor <= match.lastSeq &&
            saved.cursor >= match.lastSeq - 20 &&
            Array.isArray(saved.balls) &&
            saved.balls.length <= 20 &&
            saved.balls[0]?.seq === saved.cursor &&
            saved.balls.every(
              (ball, index) =>
                ball?.matchId === id && ball.seq === saved.cursor - index,
            )
          ) {
            setCheckpoint(saved);
          } else {
            const { balls } = await api(
              `${path}/balls?since=${Math.max(0, match.lastSeq - 20)}`,
              { signal: abort.signal },
            );
            if (abort.signal.aborted) return;
            const history = balls.slice(-20).reverse();
            setCheckpoint({ cursor: history[0]?.seq ?? 0, balls: history });
          }
        }
        if (abort.signal.aborted) return;
        const url = new URL(environment.webSocketUrl);
        url.search = new URLSearchParams({
          matchId: id,
          since: checkpoint.cursor,
        });
        socket = new WebSocket(url);
        socket.onopen = () => setStatus('Replaying');
        socket.onmessage = ({ data }) => {
          if (abort.signal.aborted) return;
          let event;
          try {
            event = JSON.parse(data);
          } catch {
            socket.close();
            return;
          }
          if (event.matchId !== id) return;
          if (event.type === 'ball') {
            const line = pending.get(event.seq);
            const next = applyContiguous(
              checkpoint,
              line ? { ...event, commentary: line } : event,
            );
            if (!next) {
              socket.close();
              return;
            }
            if (next !== checkpoint) {
              pending.delete(event.seq);
              setCheckpoint(next);
              refresh('match');
            }
          } else if (event.type === 'replay_complete') {
            if (event.seq !== checkpoint.cursor) {
              socket.close();
              return;
            }
            failures = 0;
            setStatus('Live');
            for (const resource of [
              'match',
              'leaderboard',
              'chat',
              'predictions',
            ])
              refresh(resource);
          } else if (event.type === 'commentary') {
            if (event.ballSeq > checkpoint.cursor) {
              pending.set(event.ballSeq, event.text);
              if (pending.size > 20)
                pending.delete(pending.keys().next().value);
            } else
              setCheckpoint({
                ...checkpoint,
                balls: updateBallFeed(checkpoint.balls, event),
              });
          } else if (event.type === 'chat' && event.message?.id) {
            queries.setQueryData(['chat', id], (old) => ({
              ...old,
              messages: [
                event.message,
                ...(old?.messages ?? []).filter(
                  ({ id: messageId }) => messageId !== event.message.id,
                ),
              ].slice(0, 25),
            }));
            refresh('chat');
          } else if (event.type === 'leaderboard') {
            refresh('leaderboard');
            refresh('predictions');
          } else if (event.type === 'innings_summary') refresh('match');
        };
        socket.onclose = ({ code }) => {
          if (code === 1008) checkpoint = undefined;
          schedule();
        };
      } catch {
        schedule();
      }
    }
    void connect();
    return () => {
      abort.abort();
      clearTimeout(timer);
      if (socket) {
        socket.onopen = socket.onmessage = socket.onclose = null;
        socket.close();
      }
    };
  }, [id, queries]);
  return { ...state, status };
}
