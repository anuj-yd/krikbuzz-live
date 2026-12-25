import { useEffect, useRef, useState } from 'react';
import { environment } from '../config/environment.js';
import { BallFeed } from './ball-feed.jsx';
import { FanChat } from './fan-chat.jsx';
import { loadLastKnownMatch, saveLastKnownMatch } from './offline-store.js';

const TABS = ['Live', 'Scorecard', 'Predictions', 'Fan chat'];
const PREDICTION_RANGES = ['0–5', '6–10', '11+'];

function ballBadgeClass(ball) {
  if (ball.wicket || ball.isWicket) return 'bg-red-600 text-white';
  const runs = ball.runs?.total ?? 0;
  if (runs === 4 || runs === 6) return 'bg-emerald-600 text-white';
  return 'bg-slate-700 text-slate-200';
}

function ballBadgeLabel(ball) {
  if (ball.wicket || ball.isWicket) return 'W';
  return String(ball.runs?.total ?? 0);
}

function formatCrr(runs, legalBalls) {
  if (!legalBalls) return '0.00';
  return ((runs * 6) / legalBalls).toFixed(2);
}

export function AppShell() {
  const [activeTab, setActiveTab] = useState('Live');
  const [match, setMatch] = useState(null);
  const [recentBalls, setRecentBalls] = useState([]);
  const [selectedRange, setSelectedRange] = useState('6–10');
  const [predictionStatus, setPredictionStatus] = useState('');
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
  const recognitionRef = useRef(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  useEffect(() => {
    const controller = new AbortController();
    let socket;
    let timer;

    async function loadAndConnect() {
      try {
        const res = await fetch(`${environment.apiUrl}/matches/demo`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Match unavailable');
        const data = await res.json();
        if (controller.signal.aborted) return;
        setMatch(data.match);
        setIsOffline(false);
        setLastUpdated(new Date().toISOString());
        void saveLastKnownMatch(data.match);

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

  async function handleAskSubmit(e) {
    e.preventDefault();
    const question = askInput.trim();
    if (!question || askLoading) return;
    setAskLoading(true);
    setAskAnswer('');
    try {
      const res = await fetch(`${environment.apiUrl}/matches/demo/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      setAskAnswer(
        data.answer ??
          data.message ??
          'Sign in or enable AI to ask match questions.',
      );
    } catch {
      setAskAnswer('Unable to reach match assistant right now.');
    } finally {
      setAskLoading(false);
    }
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

  function handlePredictionSubmit() {
    setPredictionStatus(
      `Prediction "${selectedRange}" saved for Over ${currentOver + 1}.`,
    );
  }

  return (
    <div className="min-h-screen bg-[#0c1218] text-slate-100">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
        <a
          className="flex items-center gap-2 text-lg font-bold tracking-tight"
          href="/"
          aria-label="Krikbuzz Live home"
        >
          <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-emerald-500/20 text-emerald-400">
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
            <span className="text-emerald-400">Krikbuzz</span>{' '}
            <span className="text-white">LIVE</span>
          </span>
        </a>
        <div className="flex items-center gap-3 text-slate-400">
          <button
            type="button"
            onClick={handlePushToggle}
            aria-label="Wicket notifications"
            className="rounded-full p-1.5 hover:bg-white/5 hover:text-white"
          >
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Account"
            className="rounded-full p-1.5 hover:bg-white/5 hover:text-white"
          >
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M20 21a8 8 0 0 0-16 0" />
            </svg>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 pb-16 sm:px-6">
        {/* Live Scoreboard Card */}
        <section
          aria-label="Live match scoreboard"
          className="rounded-2xl border border-white/10 bg-[#131b24] p-5 shadow-xl"
        >
          <div className="flex items-center justify-between">
            {isOffline ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-400">
                OFFLINE ·{' '}
                {lastUpdated
                  ? `Last updated ${new Date(lastUpdated).toLocaleTimeString()}`
                  : 'Cached'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-0.5 text-xs font-semibold text-red-400">
                <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                LIVE
              </span>
            )}
            <span className="text-xs text-slate-400">
              Demo {match?.format ?? 'T20'} ·{' '}
              {score?.innings === 2 ? '2nd innings' : '1st innings'}
            </span>
          </div>

          <div className="mt-4 flex items-center justify-between gap-4 border-b border-white/10 pb-5">
            <div>
              <p className="text-xs font-medium text-slate-400">
                {battingTeam?.shortName ?? 'COM'}
              </p>
              <p className="mt-0.5 text-3xl font-bold tracking-tight text-white">
                {score ? `${score.runs}/${score.wickets}` : '0/0'}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {score?.overs ?? '0.0'} overs
              </p>
            </div>

            <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">
              VS
            </span>

            <div className="text-right">
              <p className="text-xs font-medium text-slate-400">
                {bowlingTeam?.shortName ?? 'MET'}
              </p>
              <p className="mt-0.5 text-xl font-semibold text-slate-200">
                {score?.target ? `Target ${score.target}` : 'Yet to bat'}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2">
              <span className="text-xs text-slate-400">CRR</span>
              <span className="text-base font-bold text-white">
                {formatCrr(score?.runs ?? 0, score?.legalBalls ?? 0)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Last 6 balls</span>
              <div className="flex items-center gap-1.5">
                {recentBalls.length === 0 ? (
                  <span className="text-xs text-slate-500">—</span>
                ) : (
                  recentBalls.map((b) => (
                    <span
                      key={b.seq}
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${ballBadgeClass(b)}`}
                    >
                      {ballBadgeLabel(b)}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Navigation Tabs */}
        <nav
          aria-label="Match sections"
          className="flex items-center justify-between border-b border-white/10 px-1"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`border-b-2 pb-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'border-emerald-400 text-emerald-400'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </nav>

        {/* Tab Content */}
        {activeTab === 'Live' && (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-[#131b24] p-5">
                <BallFeed />
              </div>

              <section className="rounded-2xl border border-white/10 bg-[#131b24] p-5">
                <h2 className="text-base font-bold text-white">
                  Predict next over
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Over {currentOver + 1} · Runs
                </p>
                <div className="mt-4 grid grid-cols-3 gap-2.5">
                  {PREDICTION_RANGES.map((range) => {
                    const selected = selectedRange === range;
                    return (
                      <button
                        key={range}
                        type="button"
                        onClick={() => setSelectedRange(range)}
                        className={`rounded-lg border py-2.5 text-sm font-medium transition-colors ${
                          selected
                            ? 'border-emerald-500 bg-emerald-500/15 text-white'
                            : 'border-white/10 bg-[#19232e] text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {range}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={handlePredictionSubmit}
                  className="mt-4 w-full rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-400"
                >
                  Submit prediction
                </button>
                {predictionStatus && (
                  <p className="mt-2.5 text-xs text-emerald-400">
                    {predictionStatus}
                  </p>
                )}
              </section>
            </div>

            {/* Ask the match */}
            <section className="rounded-2xl border border-white/10 bg-[#131b24] p-5">
              <div className="flex items-center gap-2">
                <span className="text-emerald-400">✦</span>
                <h2 className="text-base font-bold text-white">
                  Ask the match
                </h2>
              </div>
              <form
                onSubmit={handleAskSubmit}
                className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-[#19232e] px-3.5 py-2.5"
              >
                <input
                  type="text"
                  value={askInput}
                  onChange={(e) => setAskInput(e.target.value)}
                  placeholder="Who is the top scorer?"
                  className="w-full bg-transparent text-sm text-white placeholder-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleVoiceToggle}
                  aria-label={listening ? 'Stop listening' : 'Voice question'}
                  className={`rounded px-2 py-1 text-xs font-medium ${
                    listening
                      ? 'bg-red-500/20 text-red-400'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {listening ? 'Stop' : 'Mic'}
                </button>
                <button
                  type="submit"
                  disabled={askLoading}
                  aria-label="Send question"
                  className="text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
                >
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M22 2L11 13" />
                    <path d="M22 2l-7 20-4-9-9-4 20-7z" />
                  </svg>
                </button>
              </form>
              {voiceError && (
                <p className="mt-2 text-xs text-amber-400">{voiceError}</p>
              )}
              {pushStatus && (
                <p className="mt-2 text-xs text-emerald-400">{pushStatus}</p>
              )}
              {askAnswer && (
                <div className="mt-3 flex items-center justify-between gap-2">
                  <p className="text-sm text-slate-300">{askAnswer}</p>
                  <button
                    type="button"
                    onClick={handleReadAloud}
                    className="shrink-0 text-xs text-emerald-400 hover:underline"
                  >
                    Read aloud
                  </button>
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === 'Scorecard' && (
          <section className="rounded-2xl border border-white/10 bg-[#131b24] p-5">
            <h2 className="text-base font-bold text-white">Scorecard</h2>
            {!score ? (
              <p className="mt-2 text-sm text-slate-400">
                Loading scorecard...
              </p>
            ) : (
              <div className="mt-4 space-y-6">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Batters ({battingTeam?.name ?? 'Batting'})
                  </h3>
                  <div className="mt-2 divide-y divide-white/5 text-sm">
                    {Object.values(score.batters ?? {})
                      .filter(
                        (b) =>
                          b.balls > 0 ||
                          b.playerId === score.strikerId ||
                          b.playerId === score.nonStrikerId,
                      )
                      .map((b) => {
                        const player = battingTeam?.players?.find(
                          (p) => p.playerId === b.playerId,
                        );
                        return (
                          <div
                            key={b.playerId}
                            className="flex items-center justify-between py-2"
                          >
                            <span className="text-slate-200">
                              {player?.name ?? b.playerId}
                              {b.playerId === score.strikerId ? ' *' : ''}
                            </span>
                            <span className="font-mono text-slate-300">
                              {b.runs} ({b.balls})
                            </span>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {activeTab === 'Predictions' && (
          <section className="rounded-2xl border border-white/10 bg-[#131b24] p-5">
            <h2 className="text-base font-bold text-white">
              Predict next over
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Over {currentOver + 1} · Runs
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2.5">
              {PREDICTION_RANGES.map((range) => {
                const selected = selectedRange === range;
                return (
                  <button
                    key={range}
                    type="button"
                    onClick={() => setSelectedRange(range)}
                    className={`rounded-lg border py-2.5 text-sm font-medium transition-colors ${
                      selected
                        ? 'border-emerald-500 bg-emerald-500/15 text-white'
                        : 'border-white/10 bg-[#19232e] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {range}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={handlePredictionSubmit}
              className="mt-4 w-full rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-400"
            >
              Submit prediction
            </button>
            {predictionStatus && (
              <p className="mt-2.5 text-xs text-emerald-400">
                {predictionStatus}
              </p>
            )}
          </section>
        )}

        {activeTab === 'Fan chat' && (
          <div className="rounded-2xl border border-white/10 bg-[#131b24] p-5">
            <FanChat />
          </div>
        )}
      </main>
    </div>
  );
}
