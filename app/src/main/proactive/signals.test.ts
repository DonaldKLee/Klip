import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { SIGNAL_SCRIPT } from './hooks'
import { MAX_SIGNAL_BYTES, parseSignal } from '@shared/signals'

// Requirement 7.7: watching agents never reads their prompts, replies or tool input.
// A signal is five fixed fields; anything else is refused, so content has no way in.
describe('agent signals carry no content (proactive-mode 6.6)', () => {
  const NOW = 1_800_000_000
  const good = { v: 1, agent: 'claude', event: 'waiting', pid: 4242, at: NOW }

  it('accepts a well-formed signal and keeps only the five fields', () => {
    const r = parseSignal(JSON.stringify(good), NOW)
    expect(r.ok).toBe(true)
    if (r.ok) expect(Object.keys(r.value).sort()).toEqual(['agent', 'at', 'event', 'pid'])
  })

  it('refuses any signal that carries one more field, whatever its name or value', () => {
    const extraKey = fc.oneof(fc.constantFrom('prompt', 'reply', 'tool_input', 'transcript', 'message', 'cwd', 'text'), fc.string({ minLength: 1, maxLength: 20 }))
    fc.assert(
      fc.property(extraKey.filter((k) => !(k in good)), fc.jsonValue(), (key, value) => {
        expect(parseSignal(JSON.stringify({ ...good, [key]: value }), NOW).ok).toBe(false)
      }),
    )
  })

  it('refuses anything too big to be one of ours', () => {
    expect(parseSignal(' '.repeat(MAX_SIGNAL_BYTES + 1), NOW).ok).toBe(false)
  })

  it('the hook script throws away what the agent sends it and writes only the five fields', () => {
    // The agent CLI hands hooks a JSON payload on stdin, which can hold the prompt. The script discards it unread.
    expect(SIGNAL_SCRIPT).toContain('cat >/dev/null')
    const writes = SIGNAL_SCRIPT.split('\n').filter((l) => l.startsWith('printf'))
    expect(writes).toHaveLength(1)
    expect(writes[0]).toBe(`printf '{"v":1,"agent":"%s","event":"%s","pid":%d,"at":%d}\\n' "$1" "$2" "$PPID" "$(date +%s)" > "$tmp"`)
  })
})
