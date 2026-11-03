import type { Metadata } from 'next'

import { LegalPage } from '@/components/LegalPage'
import { ISSUES_URL } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Privacy',
  description: 'What Klip and this website collect, what stays on your Mac, and what goes to your agent’s model provider.',
}

export default function Privacy() {
  return (
    <LegalPage
      look="frost"
      title="Privacy"
      summary="Klip has no accounts, no analytics and no telemetry. It keeps its data on your Mac. What a ghost sees and what you ask goes to the model provider of the agent app you chose."
    >
      <h2>The short version</h2>
      <ul>
        <li>We don’t run servers for Klip, and we don’t receive any of your data.</li>
        <li>Your chats, settings and task history are stored on your Mac.</li>
        <li>When a ghost works, your request and the screenshots it needs go to your agent app’s model provider, under that provider’s privacy policy.</li>
        <li>Proactive tips are off until you turn them on. What they notice is kept in memory only and wiped when you close the lid.</li>
      </ul>

      <h2>What stays on your Mac</h2>
      <p>Klip stores these in its app data folder on your Mac:</p>
      <ul>
        <li>Your ghosts: names, colors, outfits and settings.</li>
        <li>Conversations with each ghost. Files you attach are saved in that ghost’s working folder.</li>
        <li>An activity log of the steps ghosts took, so you can review what happened.</li>
        <li>Achievements and counters, such as how many proactive tips you’ve seen today.</li>
      </ul>
      <p>Deleting Klip and its app data folder removes all of it. We have no copy.</p>

      <h2>What goes to your model provider</h2>
      <p>
        Klip runs an agent app you install yourself, such as Kiro CLI, Claude Code or Codex. When you give a ghost a task, that agent sends your request to its AI model. When the ghost needs to see, the agent also sends screenshots of your screen and the names of on-screen controls. Klip leaves its own windows out of those screenshots.
      </p>
      <p>
        What the provider does with that data is set by the agent app’s and the provider’s own terms and privacy policy, not by us. Avoid giving tasks that show sensitive information on screen if you don’t want it sent.
      </p>

      <h2>What Klip never does</h2>
      <ul>
        <li>Read or type into password fields, or open password managers or Keychain Access.</li>
        <li>Send analytics, crash reports or usage data to us or anyone else.</li>
        <li>Record your keystrokes, page text or screen for proactive tips.</li>
      </ul>

      <h2>Proactive tips</h2>
      <p>
        If you turn on proactive tips, Klip watches a few facts on your Mac: which app is in front and for how long, how long you’ve been idle, whether an app is full screen, whether your microphone is in use, and, if you allow it, the times of your calendar events. Window titles are matched in memory and never stored.
      </p>
      <p>
        All of this lives in memory and is wiped when you close the lid, the Mac sleeps, the screen locks, you log out, you quit Klip, or you turn tips off. Only today’s tip count, snoozes and your settings survive a wipe, so Klip doesn’t nag you again after every lid close. A task you start by tapping a tip runs off the record: its chat isn’t saved by Klip or the agent app, and its temporary folder is deleted with the rest.
      </p>

      <h2>Permissions Klip asks for</h2>
      <ul>
        <li><strong>Accessibility</strong>, to move the mouse, type, and read the names of buttons.</li>
        <li><strong>Screen Recording</strong>, to see the screen.</li>
        <li><strong>Microphone and Speech Recognition</strong>, only if you use dictation. Transcription happens on your Mac.</li>
        <li><strong>Calendars</strong>, only if you turn on meeting reminders. Klip reads event times, never titles or notes.</li>
      </ul>

      <h2>This website</h2>
      <p>
        This site sets no cookies and runs no analytics or trackers. Its fonts and images are served from the site itself. The download comes from GitHub, which handles that request under <a href="https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement">GitHub’s privacy statement</a>. Whoever hosts this site may keep standard server logs, such as IP addresses and the pages requested.
      </p>

      <h2>Children</h2>
      <p>Klip isn’t directed at children under 13, and we don’t knowingly collect anyone’s data, children included.</p>

      <h2>Changes and contact</h2>
      <p>
        If this policy changes, the date at the top changes too, and the edit is visible in the project’s public history. Questions? <a href={ISSUES_URL}>Open an issue on GitHub</a>.
      </p>
    </LegalPage>
  )
}
