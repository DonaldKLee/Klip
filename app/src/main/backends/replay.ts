/** Test support: replay a fixture through a backend's pure parser and collect what it would do. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { kiroPermissionReply, newClaudeParseState, parseClaudeEvent, parseCodexEvent, parseJsonLine, parseKiroUpdate } from './events'

const DIR = join(__dirname, '../__fixtures__/backends')

export const fixtureLines = (name: string): string[] => readFileSync(join(DIR, name), 'utf8').split('\n').filter((l) => l.trim())
export const expectedFor = (name: string): unknown => JSON.parse(readFileSync(join(DIR, name.replace(/\.jsonl$/, '.expected.json')), 'utf8'))
export const fixtureNames = (prefix: string): string[] => ['text', 'tool', 'error', 'nopermission', 'stream', 'text-after-tool'].map((k) => `${prefix}-${k}.jsonl`).filter((n) => { try { readFileSync(join(DIR, n)); return true } catch { return false } })

let n = 0
const newId = () => `gen${n++}`

export function replayClaude(lines: string[]) {
  // One state across the whole turn, as the real backend does, so a streamed message's final
  // assistant text is recognised as a repeat and skipped.
  const state = newClaudeParseState()
  return lines.flatMap((l) => {
    const ev = parseJsonLine(l)
    return ev ? parseClaudeEvent(ev, newId, state) : []
  })
}

export function replayCodex(lines: string[]) {
  let lastError = ''
  return lines.flatMap((l) => {
    const ev = parseJsonLine(l)
    if (!ev) return []
    const r = parseCodexEvent(ev, lastError, newId)
    lastError = r.lastError
    return r.steps
  })
}

/** Kiro: updates become steps; permission requests become the reply Klip would write, and the notice it would show. */
export function replayKiro(lines: string[]) {
  let segment = 'seg0'
  const out: unknown[] = []
  for (const l of lines) {
    const msg = parseJsonLine(l)
    if (!msg) continue
    if (msg.method === 'session/update') {
      for (const step of parseKiroUpdate(msg.params?.update ?? {}, segment, (id) => `seg-${id}`)) {
        if (step.type === 'segment') segment = step.id
        out.push(step)
      }
    } else if (msg.method === 'session/request_permission' && 'id' in msg) {
      const { result, notice } = kiroPermissionReply(msg.params ?? {})
      out.push({ reply: { id: msg.id, result }, notice })
    }
  }
  return out
}
