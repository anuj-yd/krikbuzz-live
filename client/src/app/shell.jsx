import { useEffect, useRef, useState } from 'react';
import { environment } from '../config/environment.js';
import { BallFeed } from './ball-feed.jsx';
import { FanChat } from './fan-chat.jsx';
import { loadLastKnownMatch, saveLastKnownMatch } from './offline-store.js';

const MAIN_TABS = ['Commentary', 'Scorecard', 'Stats'];
const PREDICTION_RANGES = ['0-5', '6-10', '11+'];
const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'Who has taken the most wickets?',
  'What happened on the last ball?',
];

function getBallRuns(ball) {
  return typeof ball.runs === 'number'
    ? ball.runs
    : (ball.runs?.total ?? ball.totalRuns ?? 0);
}

function ballBadgeClass(ball) {
  if (ball.wicket || ball.isWicket) return 'bg-red-600 text-white';
  const runs = getBallRuns(ball);
  if (runs === 4 || runs === 6) return 'bg-emerald-600 text-white';
  return 'bg-slate-700 text-slate-100';
}

function ballBadgeLabel(ball) {
  if (ball.wicket || ball.isWicket) return 'W';
  return String(getBallRuns(ball));
}

function formatCrr(runs, legalBalls) {
  if (!legalBalls) return '0.00';
  return ((runs * 6) / legalBalls).toFixed(2);
}

export function AppShell() {
  const [theme, setTheme] = useState(() => {
    if (typeof window === 'undefined') return 'dark';
    return localStorage.getItem('kb-theme') || 'dark';
  });
  const [mainTab, setMainTab] = useState('Commentary');
  const [mobileSection, setMobileSection] = useState('Live');
  const [match, setMatch] = useState(null);
  const [recentBalls, setRecentBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [selectedRange, setSelectedRange] = useState('6-10');
  const [predictionStatus, setPredictionStatus] = useState('');
  const [predictionSubmitting, setPredictionSubmitting] = useState(false);
  const [askInput, setAskInput] = useState('');
  const [askAnswer, setAskAnswer] = useState('');
  const [askLoading, setAskLoading] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [lastUpdated, setLastUpdated] = useState(null);
  const [pushStatus, setPushStatus] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authUser, setAuthUser] = useState(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem('kb-user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [authToken, setAuthToken] = useState(() =>
    typeof window !== 'undefined' ? localStorage.getItem('kb-token') || '' : '',
  );
  const recognitionRef = useRef(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('kb-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    const controller = new AbortController();
    let socket;
    let timer;

    async function loadAndConnect() {
      try {
        const [matchRes, lbRes] = await Promise.all([
          fetch(`${environment.apiUrl}/matches/demo`, {
            signal: controller.signal,
          }),
          fetch(`${environment.apiUrl}/matches/demo/leaderboard`, {
            signal: controller.signal,
          }).catch(() => null),
        ]);
        if (!matchRes.ok) throw new Error('Match unavailable');
        const data = await matchRes.json();
        if (controller.signal.aborted) return;
        setMatch(data.match);
        setIsOffline(false);
        setLastUpdated(new Date().toISOString());
        void saveLastKnownMatch(data.match);

        if (lbRes?.ok) {
          const lbData = await lbRes.json();
          if (!controller.signal.aborted) {
            setLeaderboard(lbData.leaderboard ?? lbData.entries ?? []);
          }
        }

        const since = Math.max(0, (data.match?.lastSeq ?? 0) - 6);
        const ballsRes = await fetch(
          `${environment.apiUrl}/matches/demo/balls?since=${since}`,
          { signal: controller.signal },
        );
        if (ballsRes.ok) {
          const ballsData = await ballsRes.json();
          if (!controller.signal.aborted) {
            setRecentBalls((ballsData.balls ?? []).slice(-6));
          }
        }

        const wsUrl = new URL(environment.webSocketUrl);
        wsUrl.search = new URLSearchParams({
          matchId: 'demo',
          since: String(data.match?.lastSeq ?? 0),
        });
        socket = new WebSocket(wsUrl);
        socket.onmessage = ({ data: raw }) => {
          const event = JSON.parse(raw);
          if (event.type === 'ball') {
            setRecentBalls((prev) => [...prev.slice(-5), event]);
            if (event.score) {
              setMatch((prev) =>
                prev
                  ? { ...prev, score: event.score, lastSeq: event.seq }
                  : prev,
              );
            }
          }
        };
        socket.onclose = () => {
          if (!controller.signal.aborted) {
            timer = setTimeout(loadAndConnect, 2000);
          }
        };
      } catch {
        const cached = await loadLastKnownMatch();
        if (cached?.match && !controller.signal.aborted) {
          setMatch(cached.match);
          setLastUpdated(cached.updatedAt);
          setIsOffline(true);
        }
        if (!controller.signal.aborted) {
          timer = setTimeout(loadAndConnect, 2000);
        }
      }
    }

    const handleOnline = () => {
      setIsOffline(false);
      void loadAndConnect();
    };
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    void loadAndConnect();
    return () => {
      controller.abort();
      clearTimeout(timer);
      socket?.close();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const score = match?.score;
  const battingTeam = match?.teams?.find(
    (t) => t.teamId === score?.battingTeamId,
  );
  const bowlingTeam = match?.teams?.find(
    (t) => t.teamId === score?.bowlingTeamId,
  );
  const currentOver = score ? Math.floor((score.legalBalls ?? 0) / 6) + 1 : 1;
  const targetOver = currentOver + 1;

  async function handleAskSubmit(e, overrideQuestion) {
    if (e) e.preventDefault();
    const question = (overrideQuestion ?? askInput).trim();
    if (!question || askLoading) return;
    if (overrideQuestion) setAskInput(overrideQuestion);
    setAskLoading(true);
    setAskAnswer('');
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch(`${environment.apiUrl}/matches/demo/ask`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      setAskAnswer(
        data.answer ??
          data.error?.message ??
          data.message ??
          'Sign in to ask match questions.',
      );
    } catch {
      setAskAnswer('Unable to reach match assistant right now.');
    } finally {
      setAskLoading(false);
    }
  }

  async function handlePredictionSubmit() {
    if (predictionSubmitting) return;
    if (!authToken) {
      setAuthModalOpen(true);
      setPredictionStatus('Please sign in to submit a prediction.');
      return;
    }
    setPredictionSubmitting(true);
    setPredictionStatus('');
    try {
      const res = await fetch(
        `${environment.apiUrl}/matches/demo/predictions`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            innings: score?.innings ?? 1,
            over: targetOver,
            bucket: selectedRange,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setPredictionStatus(
          data.error?.message ?? data.message ?? 'Prediction rejected.',
        );
      } else {
        setPredictionStatus(
          `Locked "${selectedRange}" for Over ${targetOver}.`,
        );
      }
    } catch {
      setPredictionStatus('Unable to submit prediction right now.');
    } finally {
      setPredictionSubmitting(false);
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    const endpoint =
      authMode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
    const payload =
      authMode === 'signup'
        ? { name: authName, email: authEmail, password: authPassword }
        : { email: authEmail, password: authPassword };
    try {
      const base = environment.apiUrl.replace(/\/api$/, '');
      const res = await fetch(`${base}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error?.message ?? data.message ?? 'Auth failed.');
        return;
      }
      setAuthToken(data.token);
      setAuthUser(data.user);
      localStorage.setItem('kb-token', data.token);
      localStorage.setItem('kb-user', JSON.stringify(data.user));
      setAuthModalOpen(false);
      setAuthPassword('');
    } catch {
      setAuthError('Network error during authentication.');
    }
  }

  function handleLogout() {
    setAuthToken('');
    setAuthUser(null);
    localStorage.removeItem('kb-token');
    localStorage.removeItem('kb-user');
  }

  async function handlePushToggle() {
    if (typeof Notification === 'undefined') {
      setPushStatus('Push notifications are not supported in this browser.');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      setPushStatus('Notification permission denied.');
      return;
    }
    setPushStatus('Wicket notifications enabled.');
  }

  function handleVoiceToggle() {
    setVoiceError('');
    if (!speechSupported) {
      setVoiceError(
        'Voice input is not supported in this browser. Please type your question.',
      );
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setAskInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => {
      setVoiceError('Microphone access denied or unavailable.');
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  function handleReadAloud() {
    if (typeof window !== 'undefined' && window.speechSynthesis && askAnswer) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(askAnswer));
    }
  }

  const surfaceStyle = {
    backgroundColor: 'var(--kb-surface)',
    borderColor: 'var(--kb-border)',
  };

  return (
    <div className="min-h-screen pb-20 lg:pb-8">
      {/* Header */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur"
        style={{
          backgroundColor: 'var(--kb-surface)',
          borderColor: 'var(--kb-border)',
        }}
      >
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-4 sm:px-6">
          <a
            className="flex items-center gap-2 text-base font-bold tracking-tight"
            href="/"
            aria-label="Krikbuzz Live home"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
              >
                <path d="M3 17l6-6 4 4 8-8" />
              </svg>
            </span>
            <span>
              Krikbuzz <span className="text-emerald-500">Live</span>
            </span>
          </a>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden text-xs font-medium text-emerald-500 sm:inline">
              Live Matches
            </span>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label="Toggle theme"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors hover:opacity-80"
              style={{ borderColor: 'var(--kb-border)' }}
            >
              {theme === 'dark' ? '☀' : '☾'}
            </button>
            <button
              type="button"
              onClick={handlePushToggle}
              aria-label="Wicket notifications"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors hover:opacity-80"
              style={{ borderColor: 'var(--kb-border)' }}
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
            </button>
            {authUser ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-xs font-semibold"
                style={{ borderColor: 'var(--kb-border)' }}
              >
                <span className="max-w-[90px] truncate">{authUser.name}</span>
                <span className="text-emerald-500">Logout</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                aria-label="Sign in"
                className="inline-flex h-10 items-center rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-4 px-4 pt-4 sm:px-6">
        {/* Full-Width Scoreboard */}
        <section
          aria-label="Live match scoreboard"
          className="rounded-xl border p-4 sm:p-5"
          style={surfaceStyle}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--kb-muted)' }}
            >
              DEMO MATCH · {match?.format ?? 'T20'}
            </span>
            {isOffline ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-400">
                OFFLINE ·{' '}
                {lastUpdated
                  ? `Last updated ${new Date(lastUpdated).toLocaleTimeString()}`
                  : 'Cached'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                LIVE
              </span>
            )}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-4 border-b pb-4" style={{ borderColor: 'var(--kb-border)' }}>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium" style={{ color: 'var(--kb-muted)' }}>
                {battingTeam?.name ?? 'Aurora Comets'}
              </p>
              <p className="tabular-nums mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
                {score ? `${score.runs}/${score.wickets}` : '0/0'}
              </p>
              <p className="tabular-nums mt-1 text-xs" style={{ color: 'var(--kb-muted)' }}>
                {score?.overs ?? '0.0'} overs
              </p>
            </div>

            <div className="min-w-0 text-right">
              <p className="truncate text-sm font-medium" style={{ color: 'var(--kb-muted)' }}>
                {bowlingTeam?.name ?? 'Harbor Meteors'}
              </p>
              <p className="mt-1 text-xl font-semibold sm:text-2xl">
                {score?.target ? `Target ${score.target}` : 'Yet to bat'}
              </p>
              <p className="mt-1 text-xs" style={{ color: 'var(--kb-muted)' }}>
                {score?.innings === 2 ? '2nd innings' : '1st innings'}
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4 text-sm">
              <span className="tabular-nums font-semibold">
                CRR {formatCrr(score?.runs ?? 0, score?.legalBalls ?? 0)}
              </span>
              {pushStatus && (
                <span className="text-xs text-emerald-500">{pushStatus}</span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {recentBalls.length === 0 ? (
                <span className="text-xs" style={{ color: 'var(--kb-muted)' }}>
                  Waiting for deliveries
                </span>
              ) : (
                recentBalls.map((b) => (
                  <span
                    key={b.seq}
                    className={`tabular-nums inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${ballBadgeClass(b)}`}
                  >
                    {ballBadgeLabel(b)}
                  </span>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Desktop 2-Column Layout / Mobile Sectioned Layout */}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
          {/* Left Main Column */}
          <div
            className={`min-w-0 space-y-4 ${
              mobileSection === 'Live' || mobileSection === 'Scores'
                ? 'block'
                : 'hidden lg:block'
            }`}
          >
            <div
              className="flex gap-6 border-b px-1"
              style={{ borderColor: 'var(--kb-border)' }}
            >
              {MAIN_TABS.map((tab) => {
                const active = mainTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setMainTab(tab)}
                    className={`border-b-2 pb-2.5 text-sm font-semibold transition-colors ${
                      active
                        ? 'border-emerald-500 text-emerald-500'
                        : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                  >
                    {tab}
                  </button>
                );
              })}
            </div>

            {mainTab === 'Commentary' && (
              <div className="rounded-xl border p-4 sm:p-5" style={surfaceStyle}>
                <BallFeed />
              </div>
            )}

            {mainTab === 'Scorecard' && (
              <div className="rounded-xl border p-4 sm:p-5" style={surfaceStyle}>
                <h2 className="text-base font-bold">Scorecard</h2>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs" style={{ borderColor: 'var(--kb-border)', color: 'var(--kb-muted)' }}>
                        <th className="py-2 pr-3">Batter</th>
                        <th className="py-2 px-2 text-right">R</th>
                        <th className="py-2 px-2 text-right">B</th>
                        <th className="py-2 px-2 text-right">4s</th>
                        <th className="py-2 pl-2 text-right">6s</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--kb-border)' }}>
                      {Object.values(score?.batters ?? {})
                        .filter((b) => b.balls > 0 || b.playerId === score?.strikerId || b.playerId === score?.nonStrikerId)
                        .map((b) => {
                          const player = battingTeam?.players?.find((p) => p.playerId === b.playerId);
                          return (
                            <tr key={b.playerId} className="tabular-nums">
                              <td className="py-2 pr-3 font-medium">
                                {player?.name ?? b.playerId}
                                {b.playerId === score?.strikerId ? ' *' : ''}
                              </td>
                              <td className="py-2 px-2 text-right font-semibold">{b.runs}</td>
                              <td className="py-2 px-2 text-right">{b.balls}</td>
                              <td className="py-2 px-2 text-right">{b.fours}</td>
                              <td className="py-2 pl-2 text-right">{b.sixes}</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {mainTab === 'Stats' && (
              <div className="rounded-xl border p-4 sm:p-5" style={surfaceStyle}>
                <h2 className="text-base font-bold">Match Stats</h2>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs" style={{ color: 'var(--kb-muted)' }}>Total Runs</dt>
                    <dd className="tabular-nums font-bold">{score?.runs ?? 0}</dd>
                  </div>
                  <div>
                    <dt className="text-xs" style={{ color: 'var(--kb-muted)' }}>Legal Balls</dt>
                    <dd className="tabular-nums font-bold">{score?.legalBalls ?? 0}</dd>
                  </div>
                  <div>
                    <dt className="text-xs" style={{ color: 'var(--kb-muted)' }}>Cycle</dt>
                    <dd className="tabular-nums font-bold">#{match?.cycleNumber ?? 1}</dd>
                  </div>
                </dl>
              </div>
            )}
          </div>

          {/* Right Secondary Column */}
          <div className="min-w-0 space-y-4">
            {/* Predict Next Over */}
            <section
              className={`rounded-xl border p-4 ${
                mobileSection === 'Predict' ? 'block' : 'hidden lg:block'
              }`}
              style={surfaceStyle}
            >
              <h2 className="text-base font-bold">Predict next over</h2>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--kb-muted)' }}>
                Over {targetOver} · Exact: 10 pts · Adjacent: 3 pts
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {PREDICTION_RANGES.map((range) => {
                  const selected = selectedRange === range;
                  return (
                    <button
                      key={range}
                      type="button"
                      onClick={() => setSelectedRange(range)}
                      className={`h-10 rounded-lg border text-sm font-semibold transition-colors ${
                        selected
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400'
                          : 'hover:opacity-80'
                      }`}
                      style={selected ? undefined : { borderColor: 'var(--kb-border)' }}
                    >
                      {range}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={predictionSubmitting}
                onClick={handlePredictionSubmit}
                className="mt-3 h-11 w-full rounded-lg bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {predictionSubmitting ? 'Submitting...' : 'Submit prediction'}
              </button>
              {predictionStatus && (
                <p className="mt-2 text-xs text-emerald-400">{predictionStatus}</p>
              )}
            </section>

            {/* Leaderboard */}
            <section
              className={`rounded-xl border p-4 ${
                mobileSection === 'Predict' ? 'block' : 'hidden lg:block'
              }`}
              style={surfaceStyle}
            >
              <h2 className="text-base font-bold">Leaderboard</h2>
              {leaderboard.length === 0 ? (
                <p className="mt-2 text-xs" style={{ color: 'var(--kb-muted)' }}>
                  No settled predictions yet in this cycle.
                </p>
              ) : (
                <ol className="mt-2 divide-y text-sm" style={{ borderColor: 'var(--kb-border)' }}>
                  {leaderboard.slice(0, 5).map((entry, idx) => (
                    <li key={entry.userId ?? idx} className="flex items-center justify-between py-2">
                      <span className="truncate">
                        <span className="mr-2 font-bold text-emerald-500">{idx + 1}</span>
                        {entry.name ?? entry.userName ?? 'Fan'}
                      </span>
                      <span className="tabular-nums font-bold text-emerald-400">
                        {entry.points ?? entry.totalPoints ?? 0}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {/* Ask the Match */}
            <section
              className={`rounded-xl border p-4 ${
                mobileSection === 'Ask AI' ? 'block' : 'hidden lg:block'
              }`}
              style={surfaceStyle}
            >
              <div className="flex items-center gap-2">
                <span className="text-emerald-500">✦</span>
                <h2 className="text-base font-bold">Ask the Match</h2>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void handleAskSubmit(null, q)}
                    className="rounded-md border px-2 py-1 text-xs hover:opacity-80"
                    style={{ borderColor: 'var(--kb-border)', color: 'var(--kb-muted)' }}
                  >
                    {q}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => void handleAskSubmit(e)}
                className="mt-3 flex items-center gap-2 rounded-lg border px-3 py-1.5"
                style={{ borderColor: 'var(--kb-border)' }}
              >
                <input
                  type="text"
                  value={askInput}
                  onChange={(e) => setAskInput(e.target.value)}
                  placeholder="Ask about this match..."
                  className="h-9 w-full bg-transparent text-sm focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleVoiceToggle}
                  aria-label={listening ? 'Stop listening' : 'Voice question'}
                  className={`rounded px-2 py-1 text-xs font-semibold ${
                    listening ? 'bg-red-500/20 text-red-400' : 'text-emerald-500'
                  }`}
                >
                  {listening ? 'Stop' : 'Mic'}
                </button>
                <button
                  type="submit"
                  disabled={askLoading}
                  aria-label="Send question"
                  className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  Ask
                </button>
              </form>
              {voiceError && (
                <p className="mt-2 text-xs text-amber-400">{voiceError}</p>
              )}
              {askAnswer && (
                <div className="mt-3 flex items-start justify-between gap-2 text-sm">
                  <p className="break-words">{askAnswer}</p>
                  <button
                    type="button"
                    onClick={handleReadAloud}
                    className="shrink-0 text-xs font-semibold text-emerald-500 hover:underline"
                  >
                    Read aloud
                  </button>
                </div>
              )}
            </section>

            {/* Fan Chat */}
            <section
              className={`rounded-xl border p-4 ${
                mobileSection === 'Chat' ? 'block' : 'hidden lg:block'
              }`}
              style={surfaceStyle}
            >
              <FanChat />
            </section>
          </div>
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t pb-[env(safe-area-inset-bottom)] lg:hidden"
        style={{
          backgroundColor: 'var(--kb-surface)',
          borderColor: 'var(--kb-border)',
        }}
      >
        {['Live', 'Scores', 'Predict', 'Chat', 'Ask AI'].map((item) => {
          const active = mobileSection === item;
          return (
            <button
              key={item}
              type="button"
              onClick={() => {
                setMobileSection(item);
                if (item === 'Scores') setMainTab('Scorecard');
                if (item === 'Live') setMainTab('Commentary');
              }}
              className={`flex h-14 flex-col items-center justify-center text-xs font-semibold ${
                active ? 'text-emerald-500' : 'opacity-70'
              }`}
            >
              {item}
            </button>
          );
        })}
      </nav>

      {/* Auth Modal */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Authentication"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div
            className="w-full max-w-sm rounded-xl border p-5 shadow-2xl"
            style={surfaceStyle}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">
                {authMode === 'login' ? 'Sign in' : 'Create account'}
              </h2>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                aria-label="Close dialog"
                className="text-sm opacity-70 hover:opacity-100"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleAuthSubmit} className="mt-4 space-y-3">
              {authMode === 'signup' && (
                <div>
                  <label className="block text-xs font-semibold">Name</label>
                  <input
                    type="text"
                    required
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border bg-transparent px-3 text-sm"
                    style={{ borderColor: 'var(--kb-border)' }}
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold">Email</label>
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border bg-transparent px-3 text-sm"
                  style={{ borderColor: 'var(--kb-border)' }}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Password</label>
                <input
                  type="password"
                  required
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border bg-transparent px-3 text-sm"
                  style={{ borderColor: 'var(--kb-border)' }}
                />
              </div>
              {authError && <p className="text-xs text-red-400">{authError}</p>}
              <button
                type="submit"
                className="h-10 w-full rounded-lg bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                {authMode === 'login' ? 'Sign in' : 'Sign up'}
              </button>
            </form>
            <button
              type="button"
              onClick={() =>
                setAuthMode((m) => (m === 'login' ? 'signup' : 'login'))
              }
              className="mt-3 w-full text-center text-xs text-emerald-500 hover:underline"
            >
              {authMode === 'login'
                ? 'Need an account? Sign up'
                : 'Already have an account? Sign in'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
