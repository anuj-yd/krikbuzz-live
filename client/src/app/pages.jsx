/* eslint-disable react/prop-types -- Route-local components consume API view models. */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api } from './api.js';
import { useSession } from './session.js';
import { usePredictions } from './use-predictions.js';

function useAccount() {
  const token = useSession((state) => state.token);
  return useQuery({
    queryKey: ['account', token],
    queryFn: ({ signal }) => api('/auth/me', { token, signal }),
    enabled: Boolean(token),
    retry: false,
  });
}

export function Loading() {
  return (
    <div role="status" className="skeleton">
      <span className="sr-only">Loading…</span>
    </div>
  );
}

export function Failure({ error, retry }) {
  return (
    <div className="notice" role="alert">
      <p>{error?.message || 'Something went wrong.'}</p>
      {retry && (
        <button className="secondary" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Layout() {
  const token = useSession((state) => state.token);
  const setToken = useSession((state) => state.setToken);
  const queries = useQueryClient();
  const account = useAccount();
  const [theme, setTheme] = useState(() =>
    localStorage.getItem('krikbuzz.theme') === 'dark' ? 'dark' : 'light',
  );
  const [online, setOnline] = useState(navigator.onLine);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('krikbuzz.theme', theme);
  }, [theme]);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="frame header-inner">
          <Link className="brand" to="/" aria-label="Krikbuzz Live home">
            <span className="brand-mark" aria-hidden="true">
              ↗
            </span>
            <span>
              Krikbuzz <em>Live</em>
            </span>
          </Link>
          <button
            className="secondary menu-toggle"
            aria-expanded={menu}
            aria-controls="primary-nav"
            onClick={() => setMenu(!menu)}
          >
            Menu
          </button>
          <nav
            id="primary-nav"
            className={menu ? 'nav expanded' : 'nav'}
            aria-label="Main"
          >
            <NavLink to="/" onClick={() => setMenu(false)}>
              Matches
            </NavLink>
            {token ? (
              <NavLink to="/profile" onClick={() => setMenu(false)}>
                My profile
              </NavLink>
            ) : (
              <NavLink to="/login" onClick={() => setMenu(false)}>
                Log in
              </NavLink>
            )}
            {account.data?.user.role === 'admin' && (
              <NavLink to="/admin" onClick={() => setMenu(false)}>
                Simulator
              </NavLink>
            )}
            {token && (
              <button
                className="secondary"
                onClick={() => {
                  setToken(null);
                  queries.removeQueries({ queryKey: ['account'] });
                  queries.removeQueries({ queryKey: ['predictions'] });
                }}
              >
                Log out
              </button>
            )}
          </nav>
          <button
            className="secondary theme-toggle"
            aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>
        </div>
      </header>
      {!online && (
        <div className="offline" role="status">
          You’re offline. Live updates will resume when you reconnect.
        </div>
      )}
      <main id="main" className="frame page">
        <Outlet />
      </main>
      <footer className="frame footer">
        Krikbuzz Live · Fictional cricket simulation
      </footer>
    </>
  );
}

export function Home() {
  const matches = useQuery({
    queryKey: ['matches'],
    queryFn: ({ signal }) => api('/matches', { signal }),
    refetchInterval: 5000,
  });
  return (
    <>
      <div className="page-heading">
        <p className="eyebrow">Match centre</p>
        <h1>Matches</h1>
        <p>Follow the score, every delivery, and the fan conversation.</p>
      </div>
      {matches.isPending ? (
        <Loading />
      ) : matches.isError ? (
        <Failure error={matches.error} retry={matches.refetch} />
      ) : matches.data.matches.length ? (
        <div className="match-list">
          {matches.data.matches.map((match) => (
            <article className="panel match-card" key={match.id}>
              <div className="panel-top">
                <span className="pill">{match.format}</span>
                <span className="status">
                  <i />
                  {match.status === 'live' ? 'Live' : match.status}
                </span>
              </div>
              <h2>{match.name}</h2>
              <p className="muted">
                {match.simulated ? 'Simulated fixture · ' : ''}Innings{' '}
                {match.score.innings}
              </p>
              <div className="card-score">
                <strong>
                  {match.score.runs}/{match.score.wickets}
                </strong>
                <span>{match.score.overs} overs</span>
              </div>
              <Link
                className="primary"
                to={`/matches/${encodeURIComponent(match.id)}`}
              >
                Open match centre <span aria-hidden="true">→</span>
              </Link>
            </article>
          ))}
        </div>
      ) : (
        <p className="panel">No matches are available.</p>
      )}
    </>
  );
}

export function AuthPage({ signup = false }) {
  const setToken = useSession((state) => state.setToken);
  const navigate = useNavigate();
  const mutation = useMutation({
    mutationFn: (body) =>
      api(signup ? '/auth/signup' : '/auth/login', { body }),
    onSuccess: ({ token }) => {
      setToken(token);
      navigate('/matches/demo');
    },
  });
  return (
    <section className="panel auth-panel">
      <h1>{signup ? 'Create your account' : 'Log in'}</h1>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending)
            mutation.mutate(
              Object.fromEntries(new FormData(event.currentTarget)),
            );
        }}
      >
        {signup && (
          <label>
            Name
            <input name="name" autoComplete="name" maxLength={80} required />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={signup ? 'new-password' : 'current-password'}
            minLength={signup ? 8 : undefined}
            required
          />
        </label>
        {mutation.isError && <Failure error={mutation.error} />}
        <button className="primary" disabled={mutation.isPending}>
          {mutation.isPending ? 'Please wait…' : signup ? 'Sign up' : 'Log in'}
        </button>
      </form>
      <p>
        {signup ? (
          <Link to="/login">Already have an account? Log in</Link>
        ) : (
          <Link to="/signup">New here? Create an account</Link>
        )}
      </p>
    </section>
  );
}

export function Profile() {
  const account = useAccount();
  const token = useSession((state) => state.token);
  const matches = useQuery({
    queryKey: ['matches'],
    queryFn: ({ signal }) => api('/matches', { signal }),
    enabled: Boolean(token),
  });
  if (!token) return <SignIn />;
  if (account.isPending || matches.isPending) return <Loading />;
  if (account.isError || matches.isError)
    return (
      <Failure
        error={account.error || matches.error}
        retry={account.isError ? account.refetch : matches.refetch}
      />
    );
  return (
    <>
      <div className="page-heading">
        <h1>{account.data.user.name}</h1>
        <p>{account.data.user.email}</p>
      </div>
      <section className="panel">
        <h2>Prediction history</h2>
        {matches.data.matches.map((match) => (
          <History key={match.id} match={match} />
        ))}
      </section>
    </>
  );
}

function History({ match }) {
  const history = usePredictions(match.id);
  return (
    <div>
      <h3>{match.name}</h3>
      {history.isPending ? (
        <Loading />
      ) : history.isError ? (
        <Failure error={history.error} retry={history.refetch} />
      ) : history.data.predictions.length ? (
        <ul className="rows">
          {history.data.predictions.map((p) => (
            <li key={p._id}>
              Innings {p.innings} · Over {p.over} · {p.bucket} runs ·{' '}
              {p.status === 'settled' ? `${p.points} pts` : p.status}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">You haven’t made a prediction for this match.</p>
      )}
    </div>
  );
}

export function SignIn() {
  return (
    <p className="notice">
      <Link to="/login">Log in</Link> to use this feature.
    </p>
  );
}

export function Admin() {
  const token = useSession((state) => state.token);
  const account = useAccount();
  const mutation = useMutation({
    mutationFn: () =>
      api('/matches/demo/simulate', { token, body: { operation: 'delivery' } }),
  });
  if (!token) return <SignIn />;
  if (account.isPending) return <Loading />;
  if (account.isError)
    return <Failure error={account.error} retry={account.refetch} />;
  if (account.data.user.role !== 'admin')
    return (
      <div className="panel">
        <h1>Administrator access required</h1>
        <Link to="/">Back to matches</Link>
      </div>
    );
  return (
    <section className="panel auth-panel">
      <h1>Simulator controls</h1>
      <p>Commit one delivery to the demo match.</p>
      <button
        className="primary"
        disabled={mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        {mutation.isPending ? 'Committing…' : 'Simulate one delivery'}
      </button>
      {mutation.isSuccess && (
        <p role="status">Delivery #{mutation.data.ball.seq} committed.</p>
      )}
      {mutation.isError && <Failure error={mutation.error} />}
    </section>
  );
}

export function NotFound() {
  return (
    <div className="panel">
      <h1>Page not found</h1>
      <Link to="/">Browse matches</Link>
    </div>
  );
}
