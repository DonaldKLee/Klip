import type { NextConfig } from 'next'

// A static site: `npm run build` writes plain HTML to out/, ready for any host.
const config: NextConfig = {
  output: 'export',
  // GitHub Pages serves a project site under /<repo>; the deploy workflow sets this.
  basePath: process.env.NEXT_PUBLIC_BASE_PATH ?? '',
  images: { unoptimized: true },
  trailingSlash: true,
  // Don't write AGENTS.md into the project on `next dev`.
  agentRules: false,
}

export default config
