import type { Metadata } from 'next'

import { LegalPage } from '@/components/LegalPage'
import { ISSUES_URL, REPO_URL } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Terms of Use',
  description: 'The terms for downloading and using Klip, a free, open-source app for macOS.',
}

export default function Terms() {
  return (
    <LegalPage
      look="ember"
      title="Terms of Use"
      summary="Klip is free, open-source software that acts on your Mac at your request. You stay in charge of what you ask it to do, and it comes without a warranty."
    >
      <h2>1. What these terms cover</h2>
      <p>
        These terms cover this website and the Klip app for macOS (“Klip”), made by Donald Lee (“we”). By downloading or using Klip you agree to them. If you don’t agree, don’t use it.
      </p>

      <h2>2. The license</h2>
      <p>
        Klip’s source code is published under the <a href={`${REPO_URL}/blob/main/LICENSE`}>MIT License</a>. You may use, copy, change and share it under that license. Where these terms and the MIT License differ about the software itself, the MIT License wins.
      </p>

      <h2>3. What Klip does on your Mac</h2>
      <p>
        Klip moves the mouse, types, takes screenshots and reads the names of on-screen controls so its ghosts can carry out tasks you give them. It needs the macOS Accessibility and Screen Recording permissions to do this. You can revoke both at any time in System Settings.
      </p>
      <p>
        Klip asks before steps it treats as important, such as pressing Send, Submit, Pay or Delete, and it refuses to touch terminals, Keychain Access, password managers, password fields and System Settings. These safeguards reduce risk; they don’t remove it. Software that controls your computer can make mistakes, and AI models can misread a screen.
      </p>

      <h2>4. Your responsibilities</h2>
      <ul>
        <li>You decide what tasks to give, and you’re responsible for what is done on your accounts and in your apps as a result, including anything you approve.</li>
        <li>Watch what a ghost is doing, and stop it (Esc, moving the mouse, or ⌥⌘.) if something looks wrong.</li>
        <li>Don’t use Klip to break the law, to break the terms of another service, or to access accounts or data you aren’t allowed to.</li>
        <li>Keep backups of anything important. Don’t rely on Klip for work where a mistake could cause serious harm.</li>
      </ul>

      <h2>5. Agent apps and model providers</h2>
      <p>
        Klip has no AI of its own. It runs an agent app you install and sign in to yourself, such as Kiro CLI, Claude Code or Codex. Your use of those apps, and of the AI models behind them, is governed by their own terms, pricing and usage limits. We don’t control those services and aren’t responsible for them.
      </p>

      <h2>6. Early software</h2>
      <p>
        Klip is an early release built for the Kiroween 2026 hackathon. Features may change or stop working. This build isn’t notarized by Apple, so macOS asks you to confirm before opening it the first time.
      </p>

      <h2>7. No warranty</h2>
      <p>
        Klip is provided “as is”, without warranty of any kind, express or implied, including warranties of merchantability, fitness for a particular purpose and non-infringement.
      </p>

      <h2>8. Limitation of liability</h2>
      <p>
        To the fullest extent the law allows, we aren’t liable for any claim, damages or other liability, whether in contract, tort or otherwise, arising from or in connection with Klip or your use of it. That includes lost data, lost profits, and actions taken on your computer or accounts. Some places don’t allow these limits, so they may not all apply to you.
      </p>

      <h2>9. Trademarks</h2>
      <p>
        Clippy is a trademark of Microsoft. Kiro, Claude Code and Codex are the property of their owners. Klip is an independent project and isn’t affiliated with, sponsored by or endorsed by any of them. The ghost characters and the Klip name belong to their creator.
      </p>

      <h2>10. Changes</h2>
      <p>
        We may update these terms. The date at the top shows the latest version, and changes are visible in the project’s public history. Using Klip after a change means you accept the new terms.
      </p>

      <h2>11. Contact</h2>
      <p>
        Questions about these terms? <a href={ISSUES_URL}>Open an issue on GitHub</a>.
      </p>
    </LegalPage>
  )
}
