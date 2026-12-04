import { DemoVideo } from '@/components/DemoVideo'
import { DownloadButton } from '@/components/DownloadButton'
import { FeatureIcon, type IconId } from '@/components/FeatureIcon'
import { Footer } from '@/components/Footer'
import { HeroScene } from '@/components/HeroScene'
import { Klip } from '@/components/Klip'
import { Playground } from '@/components/Playground'
import { Reel } from '@/components/Reel'
import { TakeOver } from '@/components/TakeOver'
import { TopBar } from '@/components/TopBar'
import { Cursor, Nametag, StatusBadge, type Badge, type Status } from '@/components/Ui'
import { UseCases } from '@/components/UseCases'
import { Wardrobe } from '@/components/Wardrobe'
import { AGENTS, ISSUES_URL, LATEST_URL, REPO_URL, hasVideo, type AgentId, type CostumeId, type HairId, type LookId } from '@/lib/site'

/** What happens in the hero demo, in order. */
const BEATS: { icon: IconId; text: string }[] = [
  { icon: 'notice', text: 'Notices' },
  { icon: 'ask', text: 'Offers once' },
  { icon: 'hand', text: 'Does it while you watch' },
  { icon: 'receipt', text: 'Asks before Submit' },
]

/** Everything Klip does, one line each. */
const FEATURES: { icon: IconId; look: LookId; name: string; text: string }[] = [
  { icon: 'hand', look: 'frost', name: 'Works your real apps', text: 'Clicks, types and opens apps while you watch.' },
  { icon: 'ask', look: 'dusk', name: 'Asks first', text: 'Send, Submit, Pay and Delete wait for your OK.' },
  { icon: 'esc', look: 'ember', name: 'Esc stops it', text: 'It lets go of your Mac within a second.' },
  { icon: 'mark', look: 'rose', name: 'Shows, doesn’t click', text: 'Circles, arrows and numbered steps on your screen.' },
  { icon: 'notice', look: 'moss', name: 'Notices when you’re stuck', text: 'Offers once. Say no and it rests a day, 3 days, a week, then a month.' },
  { icon: 'read', look: 'frost', name: 'Reads for you', text: 'Long pages and PDFs, boiled down to the point.' },
  { icon: 'voice', look: 'dusk', name: 'Talk to it', text: 'Just say “Hey Klip.” Your voice becomes text on your Mac.' },
  { icon: 'routine', look: 'moss', name: 'Saved routines', text: 'Teach it work you repeat. Run it now, or set a time.' },
  { icon: 'agent', look: 'ember', name: 'Bring your own AI', text: 'Works with Kiro CLI, Claude Code or Codex.' },
  { icon: 'local', look: 'rose', name: 'Keep it private', text: 'Use a free AI on your own Mac. Nothing you do leaves it.' },
  { icon: 'receipt', look: 'frost', name: 'See what it did', text: 'A plain, step-by-step record of every move.' },
  { icon: 'crew', look: 'dusk', name: 'Up to five Klips', text: 'Each with its own chat, color and job.' },
]

const LINEUP: { look: LookId; name: string; agent: AgentId; status: Status; badge: Badge | null; costume?: CostumeId; hair?: HairId }[] = [
  { look: 'frost', name: 'Wisp', agent: 'claude', status: 'acting', badge: 'live', costume: 'baseball-cap' },
  { look: 'moss', name: 'Bramble', agent: 'kiro', status: 'chatting', badge: null, costume: 'lab-coat', hair: 'sprout' },
  { look: 'ember', name: 'Cinder', agent: 'codex', status: 'asking', badge: 'ask', costume: 'witch-hat' },
  { look: 'mist', name: 'Moth', agent: 'codex', status: 'looking', badge: 'look', costume: 'mustache', hair: 'afro' },
  { look: 'rose', name: 'Mallow', agent: 'kiro', status: 'napping', badge: null, costume: 'santa-hat', hair: 'middle-perm' },
]

const FAQ: [string, React.ReactNode][] = [
  ['Does Klip come with its own AI?', 'No, and that’s on purpose. Klip uses the AI you already have — Kiro CLI, Claude Code or Codex — or a free one that runs on your own Mac.'],
  ['Is it watching my screen all the time?', 'No. It looks only when you ask, or while it works on a task you gave it.'],
  ['Can it see my passwords?', 'No. It never touches password fields, password managers, Keychain, Terminal or System Settings.'],
  ['Why did my Mac warn me when I opened it?', <>Klip is new and not yet signed with Apple, so your Mac asks first. Open it once from System Settings → Privacy &amp; Security → Open Anyway. Apple’s guide walks you through it: <a href="https://support.apple.com/en-us/102445" target="_blank" rel="noopener">Open an app from an unknown developer</a>.</>],
  ['What does it cost?', 'Nothing. Klip is free and open source under the MIT License.'],
  ['Intel Mac?', <>The download is for Apple silicon. On Intel, <a href={REPO_URL}>build it from source</a>.</>],
]

export default function Home() {
  return (
    <>
      <TopBar />
      <Playground />
      <main id="main">
        {/* ---- Hero: Klip, the line, the button ---- */}
        <section className="hero2" aria-labelledby="hero-title">
          <div className="hero2__klip" aria-hidden="true">
            <Klip look="dusk" size={132} float wave costume="bow-tie" />
          </div>
          <h1 id="hero-title" className="display hero2__title" data-roam="That’s us. Hi!">
            It looks like you’re{' '}
            <span className="sel" style={{ '--c': '#9877ee' } as React.CSSProperties}>
              busy
              <span className="sel__tag" aria-hidden="true">
                <Cursor look="frost" label="Wisp" />
              </span>
            </span>
            .<br />
            <span className="display__two">Want a hand?</span>
          </h1>
          <p className="lead hero2__lead">A friendly ghost that does the boring work on your Mac while you watch.</p>
          <DownloadButton source />
        </section>

        {/* ---- The live demo, on a tinted stage ---- */}
        <section className="showcase" id="demo" aria-label="Live demo: a Klip files your receipts">
          <div className="showcase__stage">
            <HeroScene />
          </div>
          <ol className="beats">
            {BEATS.map((b) => (
              <li key={b.text}>
                <FeatureIcon id={b.icon} />
                {b.text}
              </li>
            ))}
          </ol>
          <p className="showcase__caption">Live demo. Answer Wisp, or let it go. The receipts are made up.</p>
        </section>

        {/* ---- Use cases: everyday asks ---- */}
        <section className="section" id="uses" aria-labelledby="uses-title">
          <div className="section__head section__head--center">
            <h2 id="uses-title" className="h2">Useful from day one.</h2>
            <p className="lead">Press <span className="keys"><kbd>⌥</kbd><kbd>Space</kbd></span> from any app, type what you want, and press Return.</p>
          </div>
          <UseCases />
        </section>

        {/* ---- Every feature, one line each ---- */}
        <section className="section" id="features" aria-labelledby="features-title">
          <div className="section__head section__head--split">
            <h2 id="features-title" className="h2">
              Everything it does.
              <br />
              <span className="h2__soft">In a line each.</span>
            </h2>
          </div>
          <ul className="feats" data-roam="Told you there was more.">
            {FEATURES.map((f) => (
              <li key={f.name} className="feat" style={{ '--look': `var(--${f.look})` } as React.CSSProperties}>
                <span className="feat__icon">
                  <FeatureIcon id={f.icon} />
                </span>
                <h3 className="feat__name">{f.name}</h3>
                <p>{f.text}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* ---- The trailer (only when a video is set) ---- */}
        {hasVideo() && (
          <section className="section" id="trailer" aria-labelledby="trailer-title">
            <div className="section__head section__head--center">
              <h2 id="trailer-title" className="h2">Watch the trailer.</h2>
              <p className="lead">Ninety seconds of Klip working, start to finish.</p>
            </div>
            <DemoVideo />
          </section>
        )}

        {/* ---- Watch it work ---- */}
        <section className="section" id="watch" aria-labelledby="watch-title">
          <div className="section__head section__head--center">
            <h2 id="watch-title" className="h2">See it work.</h2>
            <p className="lead">Pick one. Each scene is drawn from what the app really does.</p>
          </div>
          <Reel />
        </section>

        {/* ---- The crew ---- */}
        <section className="section" id="crew" aria-labelledby="crew-title">
          <div className="crew">
            <div className="crew__head">
              <h2 id="crew-title" className="h2">A crew, not a chatbot.</h2>
              <p className="lead">Every job well done earns a new look. Thirty to unlock.</p>
            </div>
            <div data-roam="Try the witch hat. Trust me.">
              <Wardrobe />
            </div>
            <ul className="lineup">
              {LINEUP.map((g, i) => (
                <li key={g.name} className="lineup__one" style={{ '--i': i } as React.CSSProperties}>
                  <Nametag name={g.name} agent={g.agent} status={g.status} look={g.look} />
                  <span className="actor__klip">
                    <Klip look={g.look} size={96} costume={g.costume} hair={g.hair} eyes={g.status === 'napping' ? 'asleep' : 'open'} mark={g.status === 'napping' ? 'sleep' : null} />
                    {g.badge && <StatusBadge kind={g.badge} />}
                  </span>
                </li>
              ))}
            </ul>
            <p className="agents2">
              Runs on
              {(Object.keys(AGENTS) as AgentId[]).map((a) => (
                <span key={a} className="agents2__one">
                  {AGENTS[a].name}
                </span>
              ))}
            </p>
          </div>
        </section>

        {/* ---- Safety ---- */}
        <section className="section" id="safety" aria-labelledby="safety-title">
          <div className="safety">
            <div className="safety__copy">
              <h2 id="safety-title" className="h2">Press Esc. It lets go.</h2>
              <p className="lead">
                You’re always in charge. <span className="keys"><kbd>⌥</kbd><kbd>⌘</kbd><kbd>.</kbd></span> stops every Klip at once. Try it on Cinder.
              </p>
              <ul className="rules2" data-roam="These rules are in code. I can’t talk my way past them either.">
                <li>
                  <b>Asks first</b>Before Send, Submit, Pay or Delete. No answer in 60 seconds counts as no.
                </li>
                <li>
                  <b>Never touches</b>Passwords, Keychain, Terminal or System Settings.
                </li>
                <li>
                  <b>Rules in code</b>The AI suggests. Klip decides what’s safe.
                </li>
                <li>
                  <b>Limits on every task</b>
                  <ul className="limits2">
                    <li>200 actions</li>
                    <li>15 minutes</li>
                    <li>8 failures in a row</li>
                    <li>10 sends</li>
                  </ul>
                </li>
              </ul>
            </div>
            <div data-roam="Go on, press Esc on Cinder.">
              <TakeOver />
            </div>
          </div>
        </section>

        {/* ---- Download ---- */}
        <section className="section" id="download" aria-labelledby="download-title">
          <div className="get">
            <div className="get__crowd" aria-hidden="true">
              <Klip look="frost" size={92} costume="headphones" wave />
              <Klip look="moss" size={112} costume="crown" float />
              <Klip look="dusk" size={92} costume="halo" wave flip />
            </div>
            <h2 id="download-title" className="h2">Your crew is ready.</h2>
            <DownloadButton size="l" source />
            <ol className="steps2" data-roam="Bring a Mac with Apple silicon.">
              <li>
                <b>1</b>
                <span>
                  Open the .dmg from <a href={LATEST_URL}>the latest release</a>
                </span>
              </li>
              <li>
                <b>2</b>
                <span>Drag Klip to Applications</span>
              </li>
              <li>
                <b>3</b>
                <span>Turn on Accessibility and Screen Recording</span>
              </li>
            </ol>
          </div>
        </section>

        {/* ---- FAQ ---- */}
        <section className="section faq faq2" id="faq" aria-labelledby="faq-title">
          <h2 id="faq-title" className="h2">Questions</h2>
          <div className="faq__list" data-roam="Ask me anything. Well, ask GitHub.">
            {FAQ.map(([q, a]) => (
              <details key={q} className="faq__item">
                <summary>
                  {q}
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
          <p className="faq__more">
            Something else? <a href={ISSUES_URL}>Ask on GitHub</a>.
          </p>
        </section>
      </main>
      <Footer />
    </>
  )
}
