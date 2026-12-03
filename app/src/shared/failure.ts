/**
 * Turn a raw agent-CLI failure into one plain sentence and, where we can, one fixable action
 * (failure-explanations, audit 4.3). Pure: the controller calls this instead of hand-building
 * "The agent stopped: <raw>", so every failure the user sees is classified and actionable.
 *
 * Nothing here acts. It only names the kind, the words to show, and which action Klip may offer;
 * the user's click (or an automatic retry for a stale session) does the acting elsewhere.
 */

export type BackendId = 'kiro' | 'claude' | 'codex'

export type FailureKind =
  | 'signed_out'
  | 'usage_limit'
  | 'offline'
  | 'stale_session'
  | 'model'
  | 'cli_missing'
  | 'cli_outdated'
  | 'refused'
  | 'too_long'
  | 'permission'
  | 'remote_off'
  | 'desktop_tools'
  | 'crash'
  | 'unknown'

/** What Klip may offer to do about a failure. The user's click runs it; `auto` runs without asking. */
export type FailureAction =
  | { do: 'auto_retry_fresh' } // stale session: reset and re-run once
  | { do: 'sign_in' } // open the CLI's login
  | { do: 'switch_backend' } // use another ready CLI / local model
  | { do: 'retry_when_online' }
  | { do: 'default_model' }
  | { do: 'continue' } // send "continue"
  | { do: 'update_cli' }
  | { do: 'try_again' }
  | { do: 'turn_on_remote' }

export interface RawFailure {
  message?: string
  errors?: string[]
  stderr?: string
  /** A structured stop reason (Kiro end_turn/refusal/max_tokens/max_turn_requests, Claude subtype). */
  stop?: string
}

export interface Classified {
  kind: FailureKind
  words: string
  action?: FailureAction
}

const CLI_NAMES: Record<BackendId, string> = { kiro: 'Kiro CLI', claude: 'Claude Code', codex: 'Codex' }

/**
 * Two channels. `diag` is what the CLI itself reported (stderr, a structured stop reason, the
 * errors array): a sign-out or a 401 here is real. `message` is often the AGENT's prose, where
 * "the page said 401 Unauthorized" is just something it read on screen, not a CLI auth failure.
 * System-error kinds (signed out, offline, bad key) match `diag` only, so agent prose can't trip them.
 */
function diagOf(raw: RawFailure): string {
  return [raw.stderr, raw.stop, ...(raw.errors ?? [])].filter(Boolean).join('\n').toLowerCase()
}
function allOf(raw: RawFailure): string {
  return [raw.message, raw.stderr, raw.stop, ...(raw.errors ?? [])].filter(Boolean).join('\n').toLowerCase()
}

const has = (h: string, ...needles: string[]) => needles.some((n) => h.includes(n))

export function classifyFailure(agent: BackendId, raw: RawFailure): Classified {
  const name = CLI_NAMES[agent]
  const h = allOf(raw)
  const diag = diagOf(raw)
  const stop = (raw.stop ?? '').toLowerCase()

  // Stale resumed conversation: recover silently (reset session, retry once in a fresh conversation).
  // A CLI diagnostic, so match diag (the errors array carries it) — never agent prose.
  if (has(diag, 'no conversation found', 'thread not found', 'session not found', 'conversation not found')) {
    return { kind: 'stale_session', words: `Started a fresh conversation with ${name}; the old one was gone.`, action: { do: 'auto_retry_fresh' } }
  }

  // Signed out / bad key — only the CLI's own auth strings, only in diag, so agent prose that quotes
  // "401 Unauthorized" or "authentication" from a page it read never trips it (audit #2 B4.1).
  if (has(diag, 'please run /login', 'not logged in', 'invalid api key', 'invalid_api_key', 'oauth token has expired', 'kiro-cli login', 'codex login', 'run `claude /login`', 'login status failed')) {
    return { kind: 'signed_out', words: `${name} is signed out.`, action: { do: 'sign_in' } }
  }

  // Usage / rate limit.
  if (has(h, 'usage limit', 'rate limit', 'rate_limit', ' 429', 'quota', 'out of credits', 'insufficient_quota')) {
    return { kind: 'usage_limit', words: `${name} hit its usage limit.`, action: { do: 'switch_backend' } }
  }

  // Offline / DNS — a process-level error, so diag only (agent prose about a site being down is not it).
  if (has(diag, 'enotfound', 'econnrefused', 'eai_again', 'getaddrinfo', 'fetch failed', 'etimedout', 'socket hang up')) {
    return { kind: 'offline', words: `You're offline, so ${name} can't reach its servers.`, action: { do: 'retry_when_online' } }
  }

  // CLI too old: an unknown flag.
  if (has(h, 'unknown option', 'unrecognized option', 'unexpected argument', 'no such option', 'unknown flag')) {
    return { kind: 'cli_outdated', words: `Your ${name} is too old for Klip.`, action: { do: 'update_cli' } }
  }

  // CLI not installed.
  if (has(h, 'command not found', 'enoent', 'no such file or directory', 'is not installed')) {
    return { kind: 'cli_missing', words: `${name} isn't installed.`, action: { do: 'sign_in' } }
  }

  // Bad model name.
  if (has(h, 'model not found', 'unknown model', 'invalid model', 'no such model', 'model_not_found')) {
    return { kind: 'model', words: `That model isn't available.`, action: { do: 'default_model' } }
  }

  // Reply ran too long / too many turns.
  if (has(h, 'max_tokens', 'max_turn', 'error_max_turns', 'maximum context', 'context length') || stop === 'max_tokens' || stop === 'max_turn_requests') {
    return { kind: 'too_long', words: `It stopped because the reply got too long.`, action: { do: 'continue' } }
  }

  // Model refused.
  if (stop === 'refusal' || has(h, 'refused', 'declined this task', 'cannot help with', "can't help with")) {
    return { kind: 'refused', words: `${name} declined this task.` }
  }

  // Missing macOS permission reached the model.
  if (has(h, 'permission_missing', 'screen recording', 'accessibility', 'not granted')) {
    return { kind: 'permission', words: `Klip needs a macOS permission for this.`, action: { do: 'turn_on_remote' } }
  }

  // Remote control off.
  if (has(h, 'remote control is off', 'bridge_unavailable', 'look only', 'look-only')) {
    return { kind: 'remote_off', words: `Remote control is off, so Klip can only look.`, action: { do: 'turn_on_remote' } }
  }

  // Crash with nothing recognizable above. The "may have done part of this" line is added by the
  // caller (endTask) when cause==='crash', so it is NOT repeated here (audit #2 B4.3).
  if (has(diag, 'exited with code', 'crashed', 'sigsegv', 'sigkill', 'killed')) {
    return { kind: 'crash', words: `${name} crashed.`, action: { do: 'try_again' } }
  }

  // Fall back to the raw message if it is a short, human-readable sentence; otherwise a generic line.
  const msg = (raw.message ?? raw.errors?.[0] ?? '').trim()
  const readable = msg.length > 0 && msg.length <= 160 && !msg.includes('{') && !msg.includes('\n')
  return { kind: 'unknown', words: readable ? msg : `${name} stopped unexpectedly.`, action: { do: 'try_again' } }
}
