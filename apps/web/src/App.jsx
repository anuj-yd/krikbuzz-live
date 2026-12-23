const features = ['Live score', 'Ball-by-ball', 'Predictions', 'Fan chat'];

export function App() {
  return (
    <div className="min-h-screen overflow-hidden bg-ink text-stone-100">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
        <a
          className="text-xl font-black tracking-tight"
          href="/"
          aria-label="Krikbuzz Live home"
        >
          KRIKBUZZ<span className="text-pitch"> LIVE</span>
        </a>
        <span className="rounded-full border border-white/15 px-3 py-1 text-xs font-semibold text-stone-300">
          Phase 1 foundation
        </span>
      </header>
      <main>
        <section className="relative mx-auto grid max-w-6xl gap-12 px-5 pb-20 pt-14 sm:px-8 md:grid-cols-[1.2fr_0.8fr] md:items-center md:pt-24">
          <div className="relative z-10">
            <p className="mb-4 text-sm font-bold uppercase tracking-[0.24em] text-pitch">
              Cricket, as it happens
            </p>
            <h1 className="max-w-3xl text-5xl font-black leading-[0.95] tracking-[-0.045em] sm:text-7xl">
              Every ball. Every roar. <span className="text-pitch">Live.</span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-stone-300">
              A real-time cricket match centre built for fast scores, instant
              insights, and the fans who never miss a delivery.
            </p>
            <ul
              className="mt-8 flex flex-wrap gap-2"
              aria-label="Planned match centre features"
            >
              {features.map((feature) => (
                <li
                  key={feature}
                  className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-stone-300"
                >
                  {feature}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative" aria-label="Demo match preview">
            <div className="absolute -inset-24 rounded-full bg-pitch/10 blur-3xl" />
            <article className="relative rounded-3xl border border-white/10 bg-white/[0.07] p-5 shadow-2xl backdrop-blur sm:p-7">
              <div className="flex items-center justify-between border-b border-white/10 pb-5">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-pitch">
                    Demo match
                  </p>
                  <p className="mt-1 text-sm text-stone-400">
                    Live infrastructure coming next
                  </p>
                </div>
                <span className="flex items-center gap-2 text-xs font-bold text-stone-300">
                  <span className="h-2 w-2 rounded-full bg-pitch" /> READY
                </span>
              </div>
              <div className="space-y-6 py-7">
                <div className="flex items-center justify-between">
                  <span className="text-lg font-bold">Krikbuzz XI</span>
                  <strong className="text-3xl">—</strong>
                </div>
                <div className="flex items-center justify-between text-stone-400">
                  <span className="text-lg font-bold">World XI</span>
                  <strong className="text-3xl">—</strong>
                </div>
              </div>
              <div className="rounded-2xl bg-black/25 p-4 text-sm leading-6 text-stone-300">
                The application foundation is healthy. Match simulation and
                real-time delivery arrive in a later phase.
              </div>
            </article>
          </div>
        </section>
      </main>
    </div>
  );
}
