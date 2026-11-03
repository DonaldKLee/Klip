import { ApprovalDemo } from '@/components/ApprovalDemo'
import { DownloadButton } from '@/components/DownloadButton'
import { Footer } from '@/components/Footer'
import { Ghost } from '@/components/Ghost'
import { HeroDesk } from '@/components/HeroDesk'
import { MenuBar } from '@/components/MenuBar'
import { Roamers } from '@/components/Roamers'
import { TakeOver } from '@/components/TakeOver'
import { REPO_URL, RELEASES_URL, type Badge, type LookId } from '@/lib/site'

const STEPS: { badge: Badge; name: string; text: string }[] = [
  { badge: 'dot-cyan', name: 'Looks', text: 'Reads the screen and the names of the buttons, so it clicks the right thing.' },
  { badge: 'live', name: 'Moves', text: 'Glides to each spot before it acts. You see every click coming.' },
  { badge: 'dot-violet', name: 'Asks', text: 'Stops before Send, Submit, Pay or Delete and waits for you.' },
  { badge: 'check', name: 'Done', text: 'Says what it did. Every step lands in the activity log.' },
]

const LINEUP: { look: LookId; name: string; badge: Badge | null; doing: string; cursor?: boolean }[] = [
  { look: 'frost', name: 'Wisp', badge: 'live', doing: 'Has the mouse', cursor: true },
  { look: 'moss', name: 'Bramble', badge: 'ring-green', doing: 'Chatting' },
  { look: 'ember', name: 'Cinder', badge: 'dot-violet', doing: 'Needs you' },
  { look: 'dusk', name: 'Hollow', badge: 'dot-cyan', doing: 'Looking' },
  { look: 'rose', name: 'Pip', badge: null, doing: 'Napping' },
]

const AGENTS = [
  { img: '/mascots/kiro.png', name: 'Kiro CLI', shape: 'a ghost' },
  { img: '/mascots/claude.png', name: 'Claude Code', shape: 'a pixel crab' },
  { img: '/mascots/codex.png', name: 'Codex', shape: 'a plush friend' },
]

const THEN_NOW: [string, string][] = [
  ['Popped up mid-sentence and stole your typing.', 'The bubble can never take focus. A few times a day at most, never in full screen or a meeting, and it leaves on its own.'],
  ['Guessed from keywords, like typing “Dear”.', 'Tap Look and the agent reads your actual screen, then answers about what’s there.'],
  ['Never learned that you said no.', 'Dismiss the same tip twice and it’s snoozed for a week.'],
  ['On by default, everywhere, and hard to turn off.', 'Tips are off until you read a short pact and switch them on. Off again in one click.'],
  ['Offered help, then left the work to you.', 'Say yes and a ghost does the task: it moves the mouse and types while you watch.'],
]

const FAQ: [string, React.ReactNode][] = [
  ['Does Klip have its own AI?', 'No. It drives the agent app you already use (Kiro CLI, Claude Code or Codex) and gives it hands through ghost-hands, an open-source tool server that ships inside the app. Your agent’s own plan and limits apply.'],
  ['What leaves my Mac?', 'What you ask, plus screenshots when a ghost needs to see, go to your agent’s model provider, the same as when you use that agent in a terminal. Klip itself has no account, no analytics and no telemetry.'],
  ['Can it see my passwords?', 'It never reads or types into password fields, and it can’t touch password managers, Keychain Access, Terminal or System Settings. Those rules are in code, so the model can’t argue its way past them.'],
  ['How do I stop it?', 'Press Esc or move the mouse and it lets go within a second. ⌥⌘. stops every ghost at once. Quitting Klip stops everything.'],
  ['Will it pop up all day?', 'Only if you turn on proactive tips, and then at most three a day by default, with quiet hours from 10 PM to 8 AM. Two dismissals snooze a tip for a week.'],
  ['Which Macs does it run on?', <>The download is for Apple silicon Macs on macOS 14 or later. On an Intel Mac, <a href={REPO_URL}>build it from source</a>.</>],
  ['Why does macOS warn me when I open it?', 'This early build isn’t notarized by Apple yet. Open System Settings → Privacy & Security and click Open Anyway once. The source is public if you’d rather build it yourself.'],
  ['What does it cost?', 'Klip is free and open source under the MIT License. Costumes and hairstyles unlock as you use it and cost nothing.'],
]

export default function Home() {
  return (
    <>
      <MenuBar />
      <Roamers />
      <main id="main">
        <section className="hero" aria-labelledby="hero-title">
          <h1 id="hero-title" className="display">
            Back from the dead.
            <br />
            <span className="hero__now">Now it does the work.</span>
          </h1>
          <div className="hero__grid">
            <div className="hero__copy">
              <p className="lead">
                Remember the paperclip that asked if you were writing a letter? Klip brings the desktop helper back as a crew of friendly ghosts. Give one a task and it clicks and types in your real Mac apps while you watch. Anything risky waits for your OK.
              </p>
              <div className="hero__actions">
                <DownloadButton />
                <a className="btn btn--ghost" href="#how">
                  See how it works
                </a>
              </div>
            </div>
            <HeroDesk />
          </div>
        </section>

        <section className="section" id="how" aria-labelledby="how-title">
          <div className="section__head">
            <h2 id="how-title" className="h2">It looks like you’re filing an expense.</h2>
            <p className="lead">The paperclip would have offered a tutorial. A ghost picks up the receipt and does it, one visible step at a time.</p>
          </div>
          <ol className="steps">
            {STEPS.map((s) => (
              <li key={s.name} className="step">
                <img src={`/icons/${s.badge}.png`} alt="" width={40} height={40} />
                <h3>{s.name}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="section section--split" id="safety" aria-labelledby="wheel-title">
          <div className="section__head">
            <h2 id="wheel-title" className="h2">Move your mouse. It lets go.</h2>
            <p className="lead">
              Press Esc or touch the mouse and the ghost lets go within a second. <span className="keys"><kbd>⌥</kbd><kbd>⌘</kbd><kbd>.</kbd></span> stops every ghost at once. Try it on Cinder.
            </p>
          </div>
          <TakeOver />
        </section>

        <section className="section section--split section--flip" aria-labelledby="ask-title">
          <div className="section__head">
            <h2 id="ask-title" className="h2">Anything risky waits for you.</h2>
            <p className="lead">Sending, submitting, paying and deleting always ask first. Asleep? After 60 seconds the question counts as no.</p>
            <div className="rules">
              <div>
                <h3>Never touched</h3>
                <ul>
                  <li>Terminal and other terminals</li>
                  <li>Keychain Access and password managers</li>
                  <li>Password fields, anywhere</li>
                  <li>System Settings</li>
                </ul>
              </div>
              <div>
                <h3>Limits on every task</h3>
                <ul>
                  <li>120 actions</li>
                  <li>10 minutes</li>
                  <li>5 failures in a row</li>
                </ul>
              </div>
            </div>
            <p className="note">The rules run in Klip’s code, outside the model. Nothing it reads on screen can change them.</p>
          </div>
          <ApprovalDemo />
        </section>

        <section className="section" id="crew" aria-labelledby="crew-title">
          <div className="section__head section__head--center">
            <h2 id="crew-title" className="h2">A crew, not a chatbot.</h2>
            <p className="lead">Up to five ghosts, each with its own name, color and conversation. Any number can chat. Only one uses the mouse at a time; the rest keep talking and wait their turn.</p>
          </div>
          <ul className="lineup">
            {LINEUP.map((g, i) => (
              <li key={g.name} className="lineup__ghost" style={{ '--i': i } as React.CSSProperties}>
                {g.doing === 'Napping' && <span className="lineup__z" aria-hidden="true">z z</span>}
                <Ghost look={g.look} size={104} badge={g.badge} name={g.name} cursor={g.cursor} />
                <span className="lineup__doing">{g.doing}</span>
              </li>
            ))}
          </ul>
          <div className="agents">
            <div className="agents__copy">
              <h3 className="h3">Bring the agent you already use.</h3>
              <p>Klip has no AI of its own. It drives your agent app and gives it hands. Each agent’s ghosts take its shape.</p>
            </div>
            <ul className="agents__list">
              {AGENTS.map((a) => (
                <li key={a.name}>
                  <img src={a.img} alt={`${a.name}’s character, ${a.shape}`} width={88} height={88} />
                  <span>{a.name}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="section" id="clippy" aria-labelledby="clippy-title">
          <div className="section__head">
            <h2 id="clippy-title" className="h2">Everything the paperclip got wrong.</h2>
            <p className="lead">The idea was right: a character on your desktop that notices what you’re doing and offers to help. Klip keeps the idea and fixes the rest.</p>
          </div>
          <div className="versus">
            <figure className="versus__then">
              <div className="retro" aria-hidden="true">
                <div className="retro__bar">Office Assistant</div>
                <div className="retro__body">
                  <p>It looks like you’re writing a letter. Would you like help?</p>
                  <p className="retro__opt">● Get help with writing the letter</p>
                  <p className="retro__opt">○ Just type the letter without help</p>
                  <span className="retro__ok">OK</span>
                </div>
              </div>
              <figcaption>1997. Took your focus, every time.</figcaption>
            </figure>
            <figure className="versus__now">
              <div className="bubble-card" aria-hidden="true">
                <p>Your agent finished. Want ideas for what’s next?</p>
                <div className="bubble-card__actions">
                  <span>Look at my screen</span>
                  <span>Not now</span>
                </div>
              </div>
              <Ghost look="dusk" size={84} badge="ring-green" />
              <figcaption>Now. Never takes focus, and leaves on its own.</figcaption>
            </figure>
          </div>
          <dl className="thennow">
            {THEN_NOW.map(([then, now]) => (
              <div key={then} className="thennow__row">
                <dt>{then}</dt>
                <dd>{now}</dd>
              </div>
            ))}
          </dl>
          <p className="note note--wide">What a ghost notices about your day lives in memory and is wiped when you close the lid, lock the screen or quit. Quiet hours run 10 PM to 8 AM by default, which is why the clock up top has been quiet.</p>
        </section>

        <section className="section morning" id="download" aria-labelledby="download-title">
          <div className="morning__head">
            <div className="morning__ghosts" aria-hidden="true">
              <Ghost look="mist" size={72} />
              <Ghost look="frost" size={88} />
              <Ghost look="rose" size={72} />
            </div>
            <h2 id="download-title" className="h2">Good morning. Your crew is ready.</h2>
            <p className="lead">Free and open source. Download it, give one ghost a small task, and watch.</p>
            <DownloadButton size="l" />
          </div>
          <div className="install">
            <div>
              <h3 className="h3">You’ll need</h3>
              <ul className="install__list">
                <li>A Mac with Apple silicon, on macOS 14 or later</li>
                <li>
                  <a href="https://docs.astral.sh/uv/">uv</a>, which runs Klip’s screen tools: <code>brew install uv</code>
                </li>
                <li>One agent app, signed in: Kiro CLI, Claude Code or Codex</li>
              </ul>
            </div>
            <div>
              <h3 className="h3">First launch</h3>
              <ol className="install__steps">
                <li>Open the .dmg and drag Klip to Applications.</li>
                <li>This early build isn’t notarized yet. The first time, open System Settings → Privacy &amp; Security and click Open Anyway.</li>
                <li>The setup checklist asks for Accessibility and Screen Recording. Switch both on.</li>
                <li>
                  Click a ghost or press <span className="keys"><kbd>⌥</kbd><kbd>⌘</kbd><kbd>G</kbd></span>, type a task, and press Return.
                </li>
              </ol>
            </div>
          </div>
          <p className="morning__more">
            Intel Mac, or rather build it yourself? <a href={REPO_URL}>Get the source</a>. Older versions are on the <a href={RELEASES_URL}>releases page</a>.
          </p>
        </section>

        <section className="section faq" id="faq" aria-labelledby="faq-title">
          <h2 id="faq-title" className="h2">Questions</h2>
          <div className="faq__list">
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
        </section>
      </main>
      <Footer />
    </>
  )
}
