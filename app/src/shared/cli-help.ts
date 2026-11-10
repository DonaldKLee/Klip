/**
 * Where to install each agent CLI and how to sign in, for the first-run checklist. The links were
 * opened and read on Nov 9, 2026. A command here is only ever copied to the clipboard, never run by Klip.
 */

import type { BackendId } from './ipc'

export interface CliHelp {
  installUrl: string
  /** Typed in Terminal to sign in. */
  signIn: string
}

export const CLI_HELP: Readonly<Record<BackendId, CliHelp>> = {
  kiro: { installUrl: 'https://kiro.dev/docs/cli/setup/', signIn: 'kiro-cli login' },
  claude: { installUrl: 'https://code.claude.com/docs/en/quickstart', signIn: 'claude auth login' },
  codex: { installUrl: 'https://learn.chatgpt.com/docs/codex/cli', signIn: 'codex login' },
}
