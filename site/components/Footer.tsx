import Link from 'next/link'

import { Logo } from './Brand'
import { RELEASES_URL, REPO_URL } from '@/lib/site'

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer__inner">
        <div className="footer__brand">
          <Logo size={36} />
          <p>Free and open source under the MIT License. © 2026 Donald Lee.</p>
        </div>
        <nav aria-label="Footer">
          <ul className="footer__links">
            <li><Link href="/terms/">Terms of Use</Link></li>
            <li><Link href="/privacy/">Privacy</Link></li>
            <li><a href={REPO_URL}>Source code</a></li>
            <li><a href={RELEASES_URL}>Releases</a></li>
          </ul>
        </nav>
      </div>
      <p className="footer__fine">
        Clippy is a trademark of Microsoft. Kiro, Claude Code and Codex belong to their owners. Klip is an independent project, not affiliated with or endorsed by any of them. Made for Kiroween 2026.
      </p>
    </footer>
  )
}
