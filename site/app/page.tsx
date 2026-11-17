import { DownloadButton } from '@/components/DownloadButton'
import { Footer } from '@/components/Footer'
import { HeroScene } from '@/components/HeroScene'
import { Closet } from '@/components/Closet'
import { Klip } from '@/components/Klip'
import { Playground } from '@/components/Playground'
import { Reel } from '@/components/Reel'
import { TakeOver } from '@/components/TakeOver'
import { TopBar } from '@/components/TopBar'
import { ApprovalCard, Cursor, FrameLabel, Nametag, NudgeCard, StatusBadge, type Badge, type Status } from '@/components/Ui'
import { Wardrobe } from '@/components/Wardrobe'
import { AGENTS, REPO_URL, RELEASES_URL, type AgentId, type CostumeId, type HairId, type LookId } from '@/lib/site'

const THEN_NOW: [string, string][] = [
  ['Popped up mid-sentence and stole your typing.', 'The bubble never takes focus. A few times a day at most, never during a meeting, and it leaves on its own.'],
  ['Guessed from keywords, like typing “Dear”.', 'Tap Look and your agent reads your actual screen, then answers about what’s there.'],
  ['Never learned that you said no.', 'Each time you say less often, a tip rests longer: a day, 3 days, a week, then a month.'],
  ['On by default, everywhere, and hard to turn off.', 'Tips stay off until you read a short pact and switch them on. Off again in one click.'],
  ['Offered help, then left the work to you.', 'Say yes and a Klip does the task. With Remote control on, it clicks and types while you watch.'],
]

const CAN: [string, string][] = [
  ['Remote control', 'Clicks, types and opens apps while you watch. Off, it only looks and points.'],
  ['About my screen', 'One look at your screen, then an answer. It never clicks.'],
  ['Break this down', 'Looks at a website or design and writes up how it’s built.'],
  ['Study this', 'Watches your screen for up to a minute, then explains what it saw.'],
  ['Reads pages and PDFs', 'Reads a whole page or document, so it doesn’t have to scroll through it.'],
  ['Helps when you’re stuck', 'Spots a dialog left open, a half-filled form, or a copied tracking number or error, and offers one step.'],
]

const LINEUP: { look: LookId; name: string; agent: AgentId; status: Status; badge: Badge | null; costume?: CostumeId; hair?: HairId }[] = [
  { look: 'frost', name: 'Wisp', agent: 'claude', status: 'acting', badge: 'live', costume: 'baseball-cap' },
  { look: 'moss', name: 'Bramble', agent: 'kiro', status: 'chatting', badge: null, costume: 'lab-coat', hair: 'sprout' },
  { look: 'ember', name: 'Cinder', agent: 'codex', status: 'asking', badge: 'ask', costume: 'witch-hat' },
  { look: 'mist', name: 'Moth', agent: 'codex', status: 'looking', badge: 'look', costume: 'mustache', hair: 'afro' },
  { look: 'rose', name: 'Mallow', agent: 'kiro', status: 'napping', badge: null, costume: 'santa-hat', hair: 'middle-perm' },
]

/** Everything else Klip does, grouped, in one line each. `opt`: off until you turn it on. */
const INDEX: { title: string; items: { name: string; text: string; opt?: boolean }[] }[] = [
  {
    title: 'Ask and look',
    items: [
      { name: 'Show me', text: 'Say “where do I click?” and Klip answers by marking your screen: circles, arrows, numbered steps. It never clicks.' },
      { name: 'Break this down', text: 'Looks at a site, design or app and writes how it’s built, marking what it only guessed.' },
      { name: 'Study help', text: 'Spots a coursework site and offers to explain what the assignment asks. It explains; it doesn’t do the work.', opt: true },
      { name: 'Follow-up questions', text: 'Asks with two or three answers to tap, then carries on with the same task.' },
      { name: 'Attachments and math', text: 'Drop up to 6 files into a message. Replies show Markdown and math.' },
    ],
  },
  {
    title: 'Do it, visibly',
    items: [
      { name: 'Remote control', text: 'Clicks, types and opens apps while you watch. Send, Submit, Pay and Delete ask first.' },
      { name: 'A plan you can see', text: 'For a longer task it writes a short checklist with a “done when”, and checks it before saying it’s done.' },
      { name: 'Receipts and History', text: 'Every task that used your apps keeps a receipt of what it really did, step by step. Typed text shows only as a length.' },
      { name: 'Your skills and connections', text: 'Call the skills you already have with /name. Add your own MCP servers; each call asks until you say otherwise.' },
    ],
  },
  {
    title: 'Notice and remember',
    items: [
      { name: 'Tips', text: 'A stuck dialog, a half-filled form, a copied tracking number, a stack of unread mail, a break after 50 minutes, a TL;DR for a long read.', opt: true },
      { name: 'Habit memory', text: 'Learns when you run a Routine and offers it then. It writes down the time and the app, never what you typed or read, in a file you can edit.', opt: true },
      { name: 'Routines and Scheduled', text: 'Repeated work as a short Markdown file. It runs only after you approve that exact text, now or at the time you pick.' },
    ],
  },
  {
    title: 'Talk',
    items: [
      { name: 'Talk with Klip', text: '⌥⇧Space to talk. Klip reads replies aloud and can listen for your answer. Speech becomes text on your Mac.', opt: true },
      { name: 'Option+Space talks', text: 'A setting that makes ⌥Space start the mic. A 3 second pause sends it, Klip replies, then listens 3.5 seconds more.', opt: true },
      { name: 'Tidy what I say', text: 'Takes out the ums and repeats before it’s sent. A model on your Mac, if you run one, fixes the grammar.' },
      { name: 'Hey Klip', text: 'Say the phrase to start a request hands-free.', opt: true },
    ],
  },
  {
    title: 'Crew and Mac',
    items: [
      { name: 'Up to five Klips', text: 'Each its own chat, color and agent. Templates: Job Hunter, Inbox, Outreach, Design Critic, Site Detective, Reading Notes, Errands.' },
      { name: 'Local models', text: 'With Ollama, the private kinds of work run on a model on your Mac and never leave it.', opt: true },
      { name: 'Moods', text: 'A Klip looks energetic or worn out by how much of its agent’s usage limit is left, and naps when idle.' },
      { name: 'Out of your screenshots', text: 'Klip hides itself from the screenshots you take and from the ones it sends the model.' },
    ],
  },
]

/** Questions people ask, in the order they ask them: what it is, whether it's safe, then how to use it. */
const FAQ: Array<{ title: string; items: [string, React.ReactNode][] }> = [
  {
    title: 'Getting started',
    items: [
      ['What is Klip?', 'A small ghost that lives on your Mac’s desktop. Ask it something about what’s on your screen and it answers; give it a task and it does it in your apps, moving the real mouse while you watch. Up to five Klips can work for you, each its own conversation.'],
      ['Does Klip have its own AI?', 'No. It drives the agent app you already use (Kiro CLI, Claude Code or Codex) and gives it hands through ghost-hands, an open-source tool server that ships inside the app. Your agent’s own plan and limits apply. With Ollama installed, the private kinds of work can run on a model on your Mac instead.'],
      ['Which apps does it work with?', 'Anything on your screen that macOS can describe: browsers, Mail, Notes, Finder, Slack, most Mac apps. No plugins. It reads web pages and documents as text, and asks for a screenshot only when the text isn’t enough.'],
      ['Which Macs does it run on?', <>The download is for Apple silicon Macs on macOS 14 or later. On an Intel Mac, <a href={REPO_URL}>build it from source</a>.</>],
      ['Why does macOS warn me when I open it?', 'This early build isn’t notarized by Apple yet. Open System Settings → Privacy & Security and click Open Anyway once. The source is public if you’d rather build it yourself.'],
      ['What does it cost?', 'Klip is free and open source under the MIT License. Costumes and hairstyles unlock as you use it and cost nothing. Your agent app’s own plan is what you pay for, if anything.'],
    ],
  },
  {
    title: 'Privacy and safety',
    items: [
      ['Is it watching my screen all the time?', 'No. A Klip looks at your screen when you ask it to, or while it works on a task you gave it. Proactive tips, if you turn them on, notice a few facts on your Mac (which app is in front, how long since you typed) and send nothing until you tap one.'],
      ['What leaves my Mac?', 'What you ask, plus screenshots when a Klip needs to see, go to your agent’s model provider, the same as when you use that agent in a terminal. Klip itself has no account, no analytics and no telemetry. Screenshots are never saved, and typed text is logged only as a character count.'],
      ['Can it see my passwords?', 'It never reads or types into password fields, and it can’t touch password managers, Keychain Access, Terminal or System Settings. Those rules are in code, so the model can’t argue its way past them.'],
      ['Will it send a message or buy something on its own?', 'Not unless you say yes. Send, Submit, Pay, Delete, pressing Return and anything in Mail, Messages, Slack, Teams or Discord show a card first, and no answer within 60 seconds counts as no.'],
      ['How do I stop it?', 'Press Esc, or Stop in the top right corner, and it lets go within a second. Moving your mouse does not end a task, so you can approve a card. ⌥⌘. stops every agent at once. Quitting Klip stops everything.'],
    ],
  },
  {
    title: 'Using it',
    items: [
      ['What’s the difference between asking and doing?', 'Asking is a conversation: “what does this error mean?”, “which of these flights is cheapest?”. A Klip can look, read and draw on your screen to point the way. Doing is Remote control: it clicks, types and opens apps for you, with the same approvals.'],
      ['Can I let it only look?', 'Yes. With Remote control off, a Klip can read your screen and point at what to click, but it can’t click, type or open anything. If a task needs more, it asks whether you want to turn Remote control on.'],
      ['What if it isn’t sure what I want?', 'It asks one short question with two or three answers to tap, or you type your own, and then carries on with the same task.'],
      ['Can I talk to it?', 'Yes. Turn on Talk with Klip in Settings → Voice and press ⌥⇧Space, or say “Hey Klip”. Your voice is turned into text on your Mac. A 3 second pause sends what you said, with the ums taken out. Klip can read the reply and listen a moment for your answer, and a setting makes ⌥Space start the mic. You can also hold the mic button, talk, and let go to send.'],
      ['Can it draw on my screen?', 'It can mark it: circles, arrows, numbered steps, highlights and sticky notes laid over the real window, to show you where to click. Marks are display only, make no clicks and ask for no approval. They stay until you clear them. For the first minute they follow the window if it scrolls, and they drop if another app comes to the front. During a call, sticky notes stay off the screen and go to the chat instead.'],
      ['Will it pop up all day?', 'Only if you turn on proactive tips, and then at most three a day by default, with quiet hours from 10 PM to 8 AM. Each “less often” makes a tip rest longer: a day, 3 days, a week, then a month.'],
    ],
  },
]

export default function Home() {
  return (
    <>
      <TopBar />
      <Playground />
      <main id="main">
        {/* ---- Hero: the offer, and the product doing its job beside it ---- */}
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero__copy">
            <h1 id="hero-title" className="display" data-roam="That’s us. Hi!">
              It looks like you’re{' '}
              <span className="sel" style={{ '--c': '#9877ee' } as React.CSSProperties}>
                busy
                <span className="sel__tag" aria-hidden="true">
                  <Cursor look="dusk" label="Hex · Claude" />
                </span>
              </span>
              .<br />
              <span className="display__two">Want a hand?</span>
            </h1>
            <p className="lead">
              Klip brings back the paperclip from 1997, and this time it does the work. Little agents offer help, then click and type in your real Mac apps while you watch. Anything risky waits for your OK.
            </p>
            <div className="hero__actions">
              <DownloadButton />
              <a className="btn btn--quiet" href="#crew">
                Meet the crew
              </a>
            </div>
          </div>
          <div className="hero__demo" id="demo">
            <FrameLabel>Live: Wisp files your receipts</FrameLabel>
            <HeroScene />
            <p className="hero__caption">Answer Wisp yourself, or let your cursor do it. The receipts are made up; the tip, its words and its rules are the app’s own.</p>
          </div>
        </section>

        {/* ---- How it helps: four frames, one per step ---- */}
        <section className="section" id="how" aria-labelledby="how-title">
          <FrameLabel>How it helps</FrameLabel>
          <div className="section__head">
            <h2 id="how-title" className="h2">Proactive, not pushy.</h2>
            <p className="lead">Clippy had the right idea: a character on your desktop that notices what you’re doing. Klip keeps the idea and finishes the job.</p>
          </div>
          <ol className="steps" data-roam="Step 4 is my favorite. I always ask.">
            <li className="step">
              <div className="step__art step__art--frost" aria-hidden="true">
                <div className="mini-win">
                  <i />
                  <i />
                  <i className="mini-win__hot" />
                  <i />
                </div>
                <span className="step__klip step__klip--peek">
                  <Klip look="frost" size={78} eyes="wide" gaze={false} />
                  <StatusBadge kind="look" />
                </span>
              </div>
              <h3 className="h3"><span className="step__n">1</span>Notices</h3>
              <p>With tips on, it notices a dialog left open, a form you stopped filling in, or you copying between apps again and again.</p>
            </li>
            <li className="step">
              <div className="step__art step__art--dusk" aria-hidden="true">
                <NudgeCard className="step__nudge" choices={['Look at my screen', 'Not now']}>
                  Claude Code is done. Want ideas for what’s next?
                </NudgeCard>
                <span className="step__klip step__klip--low">
                  <Klip look="dusk" size={64} wave gaze={false} costume="bow-tie" />
                </span>
              </div>
              <h3 className="h3"><span className="step__n">2</span>Offers once</h3>
              <p>A bubble that never steals your typing. Ignore it and it leaves in 20 seconds.</p>
            </li>
            <li className="step">
              <div className="step__art step__art--moss" aria-hidden="true">
                <div className="mini-field">
                  <span>Amount</span>
                  <b>$214.00<i className="caret" /></b>
                </div>
                <span className="step__klip step__klip--work">
                  <Cursor look="moss" className="step__cursor" />
                  <Nametag name="Bramble" status="typing" look="moss" />
                  <Klip look="moss" size={70} gaze={false} costume="scarf" />
                </span>
              </div>
              <h3 className="h3"><span className="step__n">3</span>Does it, visibly</h3>
              <p>It moves to each spot before it clicks or types, so you see every step coming.</p>
            </li>
            <li className="step">
              <div className="step__art step__art--ember" aria-hidden="true">
                <ApprovalCard className="step__ask" title="Send this email?" reason="To katie@example.com · Sending always asks first." seconds={60} />
                <span className="step__klip step__klip--low">
                  <Klip look="ember" size={64} eyes="wide" gaze={false} />
                  <StatusBadge kind="ask" />
                </span>
              </div>
              <h3 className="h3"><span className="step__n">4</span>Asks first</h3>
              <p>It stops before Send, Submit, Pay or Delete and waits for you. No answer in 60 seconds counts as no.</p>
            </li>
          </ol>
        </section>

        {/* ---- Watch it work: the things a still can't show ---- */}
        <section className="section" id="watch" aria-labelledby="watch-title">
          <FrameLabel>Watch it work</FrameLabel>
          <div className="section__head">
            <h2 id="watch-title" className="h2">See what a Klip actually does.</h2>
            <p className="lead">Pick one. Each is how the app really behaves, including what it won’t do.</p>
          </div>
          <Reel />
        </section>

        {/* ---- What it does ---- */}
        <section className="section" id="tools" aria-labelledby="tools-title">
          <FrameLabel>What it does</FrameLabel>
          <div className="section__head">
            <h2 id="tools-title" className="h2">Ask, look or let it drive.</h2>
            <p className="lead">
              Press <span className="keys"><kbd>⌥</kbd><kbd>Space</kbd></span> in any app for the quick bar. Pick a tool, type, press Return.
            </p>
          </div>
          <ul className="can">
            {CAN.map(([name, text]) => (
              <li key={name} className="can__one">
                <h3 className="h3">{name}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
          <p className="note can__note">Press <span className="keys"><kbd>⌥</kbd><kbd>⇧</kbd><kbd>Space</kbd></span> to talk instead of type. And that’s not all of it:</p>
          <div className="index" data-roam="Told you there was more.">
            {INDEX.map((g) => (
              <section key={g.title} className="index__group" aria-label={g.title}>
                <h3 className="index__title">{g.title}</h3>
                <dl>
                  {g.items.map((it) => (
                    <div key={it.name} className="index__row">
                      <dt>
                        {it.name}
                        {it.opt && <span className="opt">off until you turn it on</span>}
                      </dt>
                      <dd>{it.text}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </section>

        {/* ---- Then and now: a whiteboard of everything the paperclip got wrong ---- */}
        <section className="section" id="clippy" aria-labelledby="clippy-title">
          <FrameLabel>Then and now</FrameLabel>
          <div className="board">
            <div className="board__head">
              <h2 id="clippy-title" className="h2">Everything the paperclip got wrong.</h2>
              <p className="lead">The 1997 assistant interrupted, guessed and never learned. Here’s what changed.</p>
            </div>
            <figure className="retro" data-roam="We don’t talk about 1997.">
              <div className="retro__win" aria-hidden="true">
                <div className="retro__bar">Office Assistant</div>
                <div className="retro__body">
                  <p>It looks like you’re writing a letter. Would you like help?</p>
                  <p className="retro__opt">● Get help with writing the letter</p>
                  <p className="retro__opt">○ Just type the letter without help</p>
                  <span className="retro__ok">OK</span>
                </div>
              </div>
              <svg className="retro__scribble" viewBox="0 0 300 200" preserveAspectRatio="none" aria-hidden="true">
                <path d="M20 40C90 70 170 120 280 170M28 172C110 120 190 80 276 26" fill="none" stroke="#ee7bb0" strokeWidth="10" strokeLinecap="round" />
              </svg>
              <span className="retro__klip" aria-hidden="true">
                <Cursor look="rose" label="Mallow" />
              </span>
              <figcaption>1997: took your focus, every time.</figcaption>
            </figure>
            <ul className="stickies">
              {THEN_NOW.map(([then, now], i) => (
                <li key={then} className="sticky" data-i={i}>
                  <s>{then}</s>
                  <p>{now}</p>
                </li>
              ))}
            </ul>
            <p className="board__note">What a Klip notices about your day lives in memory and is wiped when you close the lid, lock the screen or quit. Quiet hours run 10 PM to 8 AM by default.</p>
          </div>
        </section>

        {/* ---- The crew: dress one up ---- */}
        <section className="section" id="crew" aria-labelledby="crew-title">
          <FrameLabel>The crew</FrameLabel>
          <div className="crew">
            <div className="crew__head">
              <h2 id="crew-title" className="h2">A crew, not a chatbot.</h2>
              <p className="lead">Up to five Klips, each with its own name, color and conversation. Any number can chat; one uses the mouse at a time. Costumes and hairstyles unlock as they work, and there are thirty to earn.</p>
            </div>
            <div data-roam="Try the witch hat. Trust me.">
              <Wardrobe />
            </div>
            <Closet />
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
            <div className="agents">
              <h3 className="h3">Bring the agent you already use.</h3>
              <p>Klip has no AI of its own. It drives your agent app and gives it hands. Every helper is Klip, so its name tag says which agent it runs on.</p>
              <ul className="agents__list">
                {(Object.keys(AGENTS) as AgentId[]).map((a) => (
                  <li key={a}>{AGENTS[a].name}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ---- Safety ---- */}
        <section className="section" id="safety" aria-labelledby="safety-title">
          <FrameLabel>You’re in charge</FrameLabel>
          <div className="safety">
            <div className="safety__copy">
              <h2 id="safety-title" className="h2">Press Esc. It lets go.</h2>
              <p className="lead">
                Press Esc, or click Stop, and the Klip lets go within a second. Your mouse stays yours, so you can still click Approve. <span className="keys"><kbd>⌥</kbd><kbd>⌘</kbd><kbd>.</kbd></span> stops every agent at once. Try it on Cinder.
              </p>
              <div className="rules" data-roam="These rules are in code. I can’t talk my way past them either.">
                <div>
                  <h3 className="h3">Never touched</h3>
                  <ul>
                    <li>Terminal and other terminals</li>
                    <li>Keychain Access and password managers</li>
                    <li>Password fields, anywhere</li>
                    <li>System Settings</li>
                  </ul>
                </div>
                <div>
                  <h3 className="h3">Limits on every task</h3>
                  <ul>
                    <li>200 actions</li>
                    <li>15 minutes</li>
                    <li>8 failures in a row</li>
                    <li>10 sends</li>
                  </ul>
                </div>
              </div>
              <p className="note">The rules run in Klip’s code, outside the model. Nothing it reads on screen can change them.</p>
            </div>
            <div data-roam="Go on, press Esc on Cinder.">
              <TakeOver />
            </div>
          </div>
        </section>

        {/* ---- Download ---- */}
        <section className="section" id="download" aria-labelledby="download-title">
          <FrameLabel>Get Klip</FrameLabel>
          <div className="get">
            <div className="get__crowd" aria-hidden="true">
              <Klip look="frost" size={92} costume="headphones" wave />
              <Klip look="moss" size={112} costume="crown" float />
              <Klip look="dusk" size={92} costume="halo" wave flip />
            </div>
            <h2 id="download-title" className="h2">Your crew is ready.</h2>
            <p className="lead">Free and open source. Download it, give one Klip a small task, and watch.</p>
            <DownloadButton size="l" />
            <div className="install" data-roam="Bring a Mac with Apple silicon.">
              <div>
                <h3 className="h3">You’ll need</h3>
                <ul>
                  <li>A Mac with Apple silicon, on macOS 14 or later</li>
                  <li>
                    <a href="https://docs.astral.sh/uv/">uv</a>, which runs Klip’s screen tools: <code>brew install uv</code>
                  </li>
                  <li>One agent app, signed in: Kiro CLI, Claude Code or Codex</li>
                </ul>
              </div>
              <div>
                <h3 className="h3">First launch</h3>
                <ol>
                  <li>Open the .dmg and drag Klip to Applications.</li>
                  <li>This early build isn’t notarized yet. The first time, open System Settings → Privacy &amp; Security and click Open Anyway.</li>
                  <li>The setup checklist asks for Accessibility and Screen Recording. Switch both on.</li>
                  <li>
                    Click a Klip or press <span className="keys"><kbd>⌥</kbd><kbd>⌘</kbd><kbd>G</kbd></span>, type a task, and press Return.
                  </li>
                </ol>
              </div>
            </div>
            <p className="get__more">
              Intel Mac, or rather build it yourself? <a href={REPO_URL}>Get the source</a>. Older versions are on the <a href={RELEASES_URL}>releases page</a>.
            </p>
          </div>
        </section>

        {/* ---- FAQ ---- */}
        <section className="section faq" id="faq" aria-labelledby="faq-title">
          <FrameLabel>Questions</FrameLabel>
          <h2 id="faq-title" className="h2">Questions</h2>
          {FAQ.map((group) => (
            <div key={group.title} className="faq__group">
              <h3 className="faq__group-title">{group.title}</h3>
              <div className="faq__list" data-roam={group.title === 'Using it' ? 'Ask me anything. Well, ask GitHub.' : undefined}>
                {group.items.map(([q, a]) => (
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
            </div>
          ))}
          <p className="faq__more">
            Something else? <a href={`${REPO_URL}/issues`}>Ask on GitHub</a> and a person will answer.
          </p>
        </section>
      </main>
      <Footer />
    </>
  )
}
