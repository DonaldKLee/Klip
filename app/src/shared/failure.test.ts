import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { classifyFailure, type BackendId, type FailureKind, type RawFailure } from './failure'

const CASES: ReadonlyArray<{ kind: FailureKind; agent: BackendId; raw: RawFailure; action?: string }> = [
  // The stale-resume line from the audit's Appendix B.
  {
    kind: 'stale_session',
    agent: 'claude',
    raw: { errors: ['No conversation found with session ID: 11111111-2222-3333-4444-555555555555'], message: 'Claude Code stopped (error_during_execution).' },
    action: 'auto_retry_fresh',
  },
  { kind: 'stale_session', agent: 'codex', raw: { stderr: 'Error: thread not found' }, action: 'auto_retry_fresh' },
  { kind: 'signed_out', agent: 'kiro', raw: { stderr: 'not logged in; run kiro-cli login' }, action: 'sign_in' },
  { kind: 'signed_out', agent: 'claude', raw: { stderr: 'Please run /login' }, action: 'sign_in' },
  { kind: 'signed_out', agent: 'codex', raw: { stderr: 'invalid api key' }, action: 'sign_in' },
  { kind: 'usage_limit', agent: 'claude', raw: { message: 'usage limit reached' }, action: 'switch_backend' },
  { kind: 'usage_limit', agent: 'codex', raw: { stderr: 'status 429 rate_limit' }, action: 'switch_backend' },
  { kind: 'offline', agent: 'kiro', raw: { stderr: 'getaddrinfo ENOTFOUND api.example.com' }, action: 'retry_when_online' },
  { kind: 'offline', agent: 'claude', raw: { stderr: 'fetch failed' }, action: 'retry_when_online' },
  { kind: 'cli_outdated', agent: 'claude', raw: { stderr: "error: unknown option '--include-partial-messages'" }, action: 'update_cli' },
  { kind: 'cli_missing', agent: 'codex', raw: { stderr: 'spawn codex ENOENT' }, action: 'sign_in' },
  { kind: 'model', agent: 'kiro', raw: { stderr: 'model not found: gpt-9' }, action: 'default_model' },
  { kind: 'too_long', agent: 'claude', raw: { stop: 'max_tokens' }, action: 'continue' },
  { kind: 'too_long', agent: 'kiro', raw: { stop: 'max_turn_requests' }, action: 'continue' },
  { kind: 'refused', agent: 'kiro', raw: { stop: 'refusal' } },
  { kind: 'permission', agent: 'codex', raw: { message: 'PERMISSION_MISSING: Screen Recording not granted' }, action: 'turn_on_remote' },
  { kind: 'remote_off', agent: 'claude', raw: { message: 'BRIDGE_UNAVAILABLE' }, action: 'turn_on_remote' },
  { kind: 'crash', agent: 'codex', raw: { stderr: 'Codex exited with code 139 (SIGSEGV)' }, action: 'try_again' },
  { kind: 'unknown', agent: 'kiro', raw: { message: 'Something odd happened.' }, action: 'try_again' },
]

describe('classifyFailure', () => {
  for (const c of CASES) {
    it(`${c.kind} (${c.agent})`, () => {
      const got = classifyFailure(c.agent, c.raw)
      expect(got.kind).toBe(c.kind)
      expect(got.words.length).toBeGreaterThan(0)
      if (c.action) expect(got.action?.do).toBe(c.action)
    })
  }

  it('does not treat agent prose as a CLI error (B4.1)', () => {
    // The agent read these off a page or said them; they are not the CLI signing out or going offline.
    expect(classifyFailure('claude', { message: 'Could not open the authentication settings page in Safari' }).kind).not.toBe('signed_out')
    expect(classifyFailure('claude', { message: 'The page said 401 Unauthorized when I tried to load it' }).kind).not.toBe('signed_out')
    expect(classifyFailure('kiro', { message: 'The site returned a network error, so I could not read it' }).kind).not.toBe('offline')
  })

  it('does not repeat the crash sentence (B4.3)', () => {
    // endTask adds "It may already have done part of this" on a crash; the classifier must not also.
    const c = classifyFailure('claude', { stderr: 'Claude exited with code 139 (SIGSEGV)' })
    expect(c.kind).toBe('crash')
    expect(c.words.toLowerCase()).not.toContain('done part of this')
  })

  it('uses a short readable raw message verbatim, but hides JSON / long noise', () => {
    expect(classifyFailure('kiro', { message: 'Out of credits' }).kind).toBe('usage_limit') // keyword wins first
    expect(classifyFailure('kiro', { message: 'A clear short reason.' }).words).toBe('A clear short reason.')
    const jsonish = classifyFailure('kiro', { message: '{"error":{"deep":"blob"}}' })
    expect(jsonish.words).toBe('Kiro CLI stopped unexpectedly.')
  })

  it('never throws and always returns a non-empty sentence, for any input', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<BackendId>('kiro', 'claude', 'codex'),
        fc.record({ message: fc.option(fc.string({ maxLength: 200 }), { nil: undefined }), stderr: fc.option(fc.string({ maxLength: 200 }), { nil: undefined }), stop: fc.option(fc.string({ maxLength: 40 }), { nil: undefined }) }),
        (agent, raw) => {
          const c = classifyFailure(agent, raw)
          expect(typeof c.words).toBe('string')
          expect(c.words.length).toBeGreaterThan(0)
        },
      ),
    )
  })
})
