/* eslint-disable react/prop-types -- Route-local components consume API view models. */
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';
import { useSession } from './session.js';
import { useMatchFeed } from './use-match-feed.js';
import { Failure, Loading, SignIn } from './pages.jsx';
import { usePredictions } from './use-predictions.js';

const buckets = ['0-5', '6-10', '11+'];
const suggestions = [
  'Who is the top scorer?',
  'Current run rate?',
  'Last wicket?',
  'Current partnership?',
];
const noAnswer = "I don't have enough match data to answer that question.";

function nameMap(teams) {
  return Object.fromEntries(
    teams.flatMap((team) => [
      [team.teamId, team.name],
      ...team.players.map((player) => [player.playerId, player.name]),
    ]),
  );
}

function Scoreboard({ match, names, feed }) {
  const { score } = match;
  const recent = feed.balls
    .filter(
      (ball) =>
        ball.cycleId === match.cycleId &&
        ball.innings === score.innings &&
        ball.seq <= match.lastSeq,
    )
    .slice(0, 6)
    .reverse();
  return (
    <section className="scoreboard" aria-labelledby="match-heading">
      <div className="panel-top">
        <span>
          {match.format} · INNINGS {score.innings}
        </span>
        <span className="status" role="status">
          <i />
          {feed.status}
        </span>
      </div>
      <h1 id="match-heading">{match.name}</h1>
      <p className="score-meta">
        {match.simulated ? 'Simulated fixture · ' : ''}
        {match.status} · Match {match.cycleNumber}
      </p>
      <div className="score-teams">
        {match.teams.map((team) => {
          const card = match.scorecards?.find(
            (item) => item.battingTeamId === team.teamId,
          );
          return (
            <div className="team-score" key={team.teamId}>
              <span className="team-initial">{team.shortName}</span>
              <div>
                <span>{team.name}</span>
                <strong>
                  {card ? `${card.runs}/${card.wickets}` : 'Yet to bat'}
                </strong>
                {card && <small>{card.overs} overs</small>}
              </div>
            </div>
          );
        })}
      </div>
      <dl className="score-details">
        <div>
          <dt>Run rate</dt>
          <dd>{score.runRate?.toFixed(2) ?? '—'}</dd>
        </div>
        {score.target != null && (
          <>
            <div>
              <dt>Target</dt>
              <dd>{score.target}</dd>
            </div>
            <div>
              <dt>Required rate</dt>
              <dd>{score.requiredRunRate?.toFixed(2) ?? '—'}</dd>
            </div>
          </>
        )}
        <div>
          <dt>Striker</dt>
          <dd>{names[score.strikerId] ?? '—'}</dd>
        </div>
        <div>
          <dt>Bowler</dt>
          <dd>{names[score.currentBowlerId] ?? '—'}</dd>
        </div>
      </dl>
      <div className="recent">
        <span>Last six</span>
        {recent.length ? (
          <ol aria-label="Recent deliveries">
            {recent.map((ball) => {
              const runs =
                typeof ball.runs === 'number' ? ball.runs : ball.runs.total;
              const label = ball.wicket
                ? 'W'
                : !ball.isLegal
                  ? ball.extras?.type === 'wide'
                    ? 'Wd'
                    : 'Nb'
                  : String(runs);
              return (
                <li
                  className={
                    ball.wicket
                      ? 'wicket'
                      : [4, 6].includes(runs)
                        ? 'boundary'
                        : ''
                  }
                  key={ball.seq}
                  title={ball.commentary}
                >
                  {label}
                </li>
              );
            })}
          </ol>
        ) : (
          <span>Awaiting first delivery</span>
        )}
      </div>
      {match.lastResult?.text && (
        <p className="score-meta">
          Last completed match: {match.lastResult.text}
        </p>
      )}
    </section>
  );
}

function Scorecards({ cards, names }) {
  return (
    <section id="scorecard" className="panel section">
      <h2>Scorecard</h2>
      {cards.map((card) => (
        <details
          key={card.innings}
          open={card.innings === cards.at(-1).innings}
        >
          <summary>
            {names[card.battingTeamId]} innings · {card.runs}/{card.wickets}
          </summary>
          <div className="table-scroll">
            <table>
              <caption>Batting</caption>
              <thead>
                <tr>
                  <th scope="col">Batter</th>
                  {['R', 'B', '4s', '6s'].map((column) => (
                    <th scope="col" key={column}>
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.values(card.batters).map((batter) => (
                  <tr key={batter.playerId}>
                    <th scope="row">
                      {names[batter.playerId]}
                      {card.strikerId === batter.playerId ? ' *' : ''}
                      <small>
                        {batter.dismissal?.type ??
                          (batter.balls ||
                          batter.runs ||
                          [card.strikerId, card.nonStrikerId].includes(
                            batter.playerId,
                          )
                            ? 'Not out'
                            : 'Yet to bat')}
                      </small>
                    </th>
                    <td>{batter.runs}</td>
                    <td>{batter.balls}</td>
                    <td>{batter.fours}</td>
                    <td>{batter.sixes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-scroll">
            <table>
              <caption>Bowling</caption>
              <thead>
                <tr>
                  <th scope="col">Bowler</th>
                  {['O', 'R', 'W', 'Wd', 'Nb'].map((column) => (
                    <th scope="col" key={column}>
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.values(card.bowlers).map((bowler) => (
                  <tr key={bowler.playerId}>
                    <th scope="row">{names[bowler.playerId]}</th>
                    <td>
                      {Math.floor(bowler.legalBalls / 6)}.
                      {bowler.legalBalls % 6}
                    </td>
                    <td>{bowler.runsConceded}</td>
                    <td>{bowler.wickets}</td>
                    <td>{bowler.wides}</td>
                    <td>{bowler.noBalls}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ))}
    </section>
  );
}

function Predictions({ id, match }) {
  const token = useSession((state) => state.token);
  const queries = useQueryClient();
  const history = usePredictions(id);
  const window = match.predictionWindow;
  const recent =
    history.data?.predictions.filter(
      (entry) => entry.cycleId === match.cycleId,
    ) ?? [];
  const chosen = recent.find(
    (entry) => entry.innings === window?.innings && entry.over === window?.over,
  );
  const submission = useMutation({
    mutationFn: (bucket) =>
      api(`/matches/${id}/predictions`, {
        token,
        body: {
          innings: window.innings,
          over: window.over,
          bucket,
          expectedCycleId: match.cycleId,
        },
      }),
    onSettled: async () => {
      await Promise.all([
        queries.invalidateQueries({ queryKey: ['match', id] }),
        queries.invalidateQueries({ queryKey: ['predictions', id] }),
      ]);
    },
  });
  const submitted =
    chosen ??
    (submission.isSuccess &&
    submission.data.prediction.cycleId === match.cycleId &&
    submission.data.prediction.innings === window?.innings &&
    submission.data.prediction.over === window?.over
      ? submission.data.prediction
      : null);
  return (
    <section id="predictions" className="panel section">
      <div className="panel-top">
        <h2>Predict the over</h2>
        <span className="pill">
          {window?.open && !submitted ? 'Open' : 'Locked'}
        </span>
      </div>
      <p className="muted">
        {window?.over
          ? `Innings ${window.innings} · Over ${window.over} · Total runs`
          : 'Waiting for the next eligible over.'}
      </p>
      {!token ? (
        <SignIn />
      ) : (
        <>
          <div className="bucket-grid" aria-label="Runs prediction">
            {buckets.map((bucket) => (
              <button
                key={bucket}
                className={
                  submitted?.bucket === bucket ? 'primary' : 'secondary'
                }
                disabled={
                  !window?.open ||
                  Boolean(submitted) ||
                  submission.isPending ||
                  history.isPending ||
                  history.isError
                }
                onClick={() => submission.mutate(bucket)}
              >
                {bucket}
              </button>
            ))}
          </div>
          {history.isError && (
            <Failure error={history.error} retry={history.refetch} />
          )}
          {submission.isPending && <p role="status">Submitting prediction…</p>}
          {submitted && (
            <p role="status">You predicted {submitted.bucket} runs.</p>
          )}
          {submission.isError && (
            <p role="alert">
              {submission.error.status === 409
                ? 'This over is locked or your prediction is already recorded. Check the latest window above.'
                : submission.error.message}
            </p>
          )}
          {recent.length > 0 && (
            <ul className="rows" aria-label="Your predictions this match">
              {recent.slice(0, 5).map((p) => (
                <li key={p._id}>
                  Innings {p.innings}, over {p.over} · {p.bucket} runs{' '}
                  <strong>
                    {p.status === 'settled' ? `${p.points} pts` : p.status}
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function Leaderboard({ id, cycle }) {
  const query = useQuery({
    queryKey: ['leaderboard', id, cycle],
    queryFn: ({ signal }) =>
      api(`/matches/${id}/leaderboard?cycleId=${cycle}`, { signal }),
  });
  return (
    <section className="panel section">
      <h2>Leaderboard</h2>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <Failure error={query.error} retry={query.refetch} />
      ) : query.data.entries.length ? (
        <div className="table-scroll">
          <table>
            <caption className="sr-only">Current match rankings</caption>
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Fan</th>
                <th scope="col">Points</th>
                <th scope="col">Correct</th>
              </tr>
            </thead>
            <tbody>
              {query.data.entries.map((row) => (
                <tr key={row.userId}>
                  <td>{row.rank}</td>
                  <th scope="row">{row.name}</th>
                  <td>{row.points}</td>
                  <td>
                    {row.correctPredictions}/{row.predictionsCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">Rankings appear after predictions settle.</p>
      )}
    </section>
  );
}

function Chat({ id, status }) {
  const token = useSession((state) => state.token);
  const queries = useQueryClient();
  const [text, setText] = useState('');
  const [older, setOlder] = useState([]);
  const [cursor, setCursor] = useState(undefined);
  const base = `/matches/${id}/chat`;
  const history = useQuery({
    queryKey: ['chat', id],
    queryFn: ({ signal }) => api(`${base}?limit=25`, { signal }),
  });
  const load = useMutation({
    mutationFn: (before) => api(`${base}?limit=25&before=${before}`),
    onSuccess: (page) => {
      setOlder((items) => [...items, ...page.messages]);
      setCursor(page.nextCursor);
    },
  });
  const send = useMutation({
    mutationFn: () => api(base, { token, body: { text } }),
    onSuccess: () => {
      setText('');
      return queries.invalidateQueries({ queryKey: ['chat', id] });
    },
  });
  const messages = [
    ...new Map(
      [...(history.data?.messages ?? []), ...older].map((msg) => [msg.id, msg]),
    ).values(),
  ];
  const before = cursor === undefined ? history.data?.nextCursor : cursor;
  return (
    <section id="chat" className="panel section">
      <div className="panel-top">
        <h2>Fan chat</h2>
        <span className="pill">{status}</span>
      </div>
      {history.isPending ? (
        <Loading />
      ) : history.isError ? (
        <Failure error={history.error} retry={history.refetch} />
      ) : messages.length ? (
        <ul className="chat-list" aria-label="Fan messages, newest first">
          {messages.map((msg) => (
            <li key={msg.id}>
              <strong>{msg.user.name}</strong>
              <p>{msg.text}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No messages yet.</p>
      )}
      {before && (
        <button
          className="secondary"
          disabled={load.isPending}
          onClick={() => load.mutate(before)}
        >
          Load older messages
        </button>
      )}
      {load.isError && <Failure error={load.error} />}
      {token ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim() && !send.isPending) send.mutate();
          }}
        >
          <label>
            Message
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={500}
              rows={2}
              aria-describedby="chat-count"
              required
              disabled={send.isPending}
            />
          </label>
          <div className="panel-top">
            <small id="chat-count">{text.length}/500</small>
            <button
              className="primary"
              disabled={send.isPending || !text.trim()}
            >
              {send.isPending ? 'Reviewing…' : 'Send'}
            </button>
          </div>
          {send.isError && (
            <p role="alert">
              {send.error.status === 422
                ? 'Your message was rejected by moderation.'
                : send.error.status === 429
                  ? `Too many messages. Try again in ${send.error.retryAfter ?? 'a few'} seconds.`
                  : send.error.message}
            </p>
          )}
        </form>
      ) : (
        <SignIn />
      )}
    </section>
  );
}

function Ask({ id }) {
  const token = useSession((state) => state.token);
  const [question, setQuestion] = useState('');
  const request = useMutation({
    mutationFn: (text) =>
      api(`/matches/${id}/ask`, { token, body: { question: text } }),
  });
  return (
    <section id="ask" className="panel section">
      <h2>Ask the Match</h2>
      <p className="muted">
        Answers use recorded match facts. AI commentary appears in the delivery
        feed.
      </p>
      <div className="suggestions">
        {suggestions.map((value) => (
          <button
            className="secondary"
            key={value}
            onClick={() => setQuestion(value)}
          >
            {value}
          </button>
        ))}
      </div>
      {token ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (question.trim() && !request.isPending) request.mutate(question);
          }}
        >
          <label>
            Your question
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              required
              maxLength={500}
            />
          </label>
          <button
            className="primary"
            disabled={!question.trim() || request.isPending}
          >
            {request.isPending ? 'Checking match facts…' : 'Ask'}
          </button>
          {request.isError && (
            <Failure
              error={request.error}
              retry={() => request.mutate(request.variables)}
            />
          )}
          {request.isSuccess && (
            <p className="notice" role="status">
              <strong>
                {request.data.answer === noAnswer
                  ? 'Question unavailable'
                  : 'Match facts'}
              </strong>
              <br />
              {request.data.answer}
            </p>
          )}
        </form>
      ) : (
        <SignIn />
      )}
    </section>
  );
}

function MatchScreen({ id }) {
  const match = useQuery({
    queryKey: ['match', id],
    queryFn: ({ signal }) => api(`/matches/${id}`, { signal }),
    refetchInterval: 4000,
  });
  if (match.isPending) return <Loading />;
  if (!match.data) return <Failure error={match.error} retry={match.refetch} />;
  return <LiveMatch id={id} match={match.data.match} stale={match.isError} />;
}

function LiveMatch({ id, match, stale }) {
  const feed = useMatchFeed(id);
  const names = nameMap(match.teams);
  return (
    <>
      <Link className="back-link" to="/">
        ← All matches
      </Link>
      {stale && (
        <p className="notice" role="status">
          Showing the last available scoreboard.
        </p>
      )}
      <Scoreboard match={match} names={names} feed={feed} />
      <nav className="section-links" aria-label="Match sections">
        <a href="#commentary">Commentary</a>
        <a href="#scorecard">Scorecard</a>
        <a href="#predictions">Predictions</a>
        <a href="#chat">Chat</a>
        <a href="#ask">Ask</a>
      </nav>
      <div className="match-grid">
        <div className="stack">
          <section id="commentary" className="panel section">
            <h2>Ball by ball</h2>
            <p className="muted">
              Delivery feed · AI commentary when available
            </p>
            {feed.balls.length ? (
              <ol className="commentary">
                {feed.balls.map((ball) => (
                  <li key={ball.seq}>
                    <span className="ball-number">
                      {ball.over + 1} · {ball.ball ?? ball.delivery}
                    </span>
                    <p>{ball.commentary ?? 'Delivery recorded.'}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted">Waiting for the first delivery.</p>
            )}
          </section>
          <Scorecards cards={match.scorecards ?? [match.score]} names={names} />
          <section className="panel section">
            <h2>Innings summary</h2>
            {match.summaries?.length ? (
              match.summaries.map((summary) => (
                <div key={summary.seq}>
                  <h3>
                    {summary.cycleId === match.cycleId
                      ? 'Current match'
                      : 'Previous match'}{' '}
                    · Innings {summary.innings}
                  </h3>
                  <ul className="highlights">
                    {summary.highlights.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              ))
            ) : (
              <p className="muted">
                Highlights appear when an innings summary is available.
              </p>
            )}
          </section>
        </div>
        <aside className="stack" aria-label="Fan zone">
          <Predictions id={id} match={match} />
          <Leaderboard id={id} cycle={match.cycleId} />
          <Chat id={id} status={feed.status} />
          <Ask id={id} />
        </aside>
      </div>
    </>
  );
}

export function MatchCentre() {
  const { id } = useParams();
  return <MatchScreen key={id} id={encodeURIComponent(id)} />;
}
