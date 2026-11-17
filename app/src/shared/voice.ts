/**
 * Talk with Klip (docs/14-voice-conversation.md). Pure: settings, what Klip says out loud,
 * how a spoken answer is read, and which changes in the snapshot are worth speaking.
 *
 * Voice never decides anything the user couldn't decide with a click. A spoken "yes" to an
 * approval resolves the same 60-second card the bubble shows, only when the user turned that
 * on, never for a firm ask, and only for a clear yes with no "no", "not", "wait" or "stop" in
 * it. Klip says actions from their structured fields (describeAction), so typed text is never
 * read aloud, only its length.
 */

import { describeAction } from './describe-action'
import type { ApprovalRequest, ChatMessage, NudgeView } from './ipc'

export interface VoiceSettings {
  /** The whole feature. Off until the user turns it on. */
  on: boolean
  /** Say a short version of each reply when a task ends. */
  speakReplies: boolean
  /** After Klip says something, listen a few seconds for an answer, hands-free. */
  listenAfter: boolean
  /** A clear spoken yes or no answers an approval card. Off by default. */
  approveByVoice: boolean
  /** Say "Hey Klip" to start a request, hands-free (docs/19-hey-klip.md). Needs `on`. Off by default. */
  hey: boolean
  /**
   * Option+Space talks instead of opening the typing bar: the mic comes on, what is said is sent, the reply is
   * read aloud, and the mic comes on again for 3.5 seconds for a follow-up. Needs `on`. Off by default.
   */
  voiceFirst: boolean
  /** Remove fillers and stutters from what you dictate before it is sent, and polish it with a local model if one is running. */
  tidy: boolean
  /** A macOS voice name, or null for the system voice. */
  voice: string | null
  /** Words per minute for `say`, 120 to 300. */
  rate: number
}

/** After a reply in voice-first mode, how long the mic waits for a follow-up before it turns off. */
export const FOLLOW_UP_WAIT_S = 3.5

export const DEFAULT_VOICE: VoiceSettings = { on: false, speakReplies: true, listenAfter: true, approveByVoice: false, hey: false, voiceFirst: false, tidy: true, voice: null, rate: 195 }

/** A voice name as `say -v` lists it: letters, digits, spaces, parentheses, dots, hyphens, apostrophes. */
export const VOICE_NAME_RE = /^[A-Za-z][A-Za-z0-9 ().'-]{0,47}$/

/** Settings from storage or IPC: unknown or bad fields keep their current value. */
export function parseVoiceSettings(v: unknown, base: VoiceSettings = DEFAULT_VOICE): VoiceSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const out = { ...base }
  for (const k of ['on', 'speakReplies', 'listenAfter', 'approveByVoice', 'hey', 'voiceFirst', 'tidy'] as const) if (typeof o[k] === 'boolean') out[k] = o[k]
  // Hands-free listening is part of talking with Klip: with that off, it is off.
  if (!out.on) {
    out.hey = false
    out.voiceFirst = false
  }
  if (o.voice === null || (typeof o.voice === 'string' && VOICE_NAME_RE.test(o.voice))) out.voice = o.voice as string | null
  if (typeof o.rate === 'number' && Number.isFinite(o.rate)) out.rate = Math.round(Math.min(300, Math.max(120, o.rate)))
  return out
}

// ---- reading a spoken answer -----------------------------------------------------------

export type Answer =
  /** `rest` is what came after the yes: "yes, file it in Receipts" → "file it in Receipts". */
  | { kind: 'yes'; rest: string }
  | { kind: 'no' }
  /** Stop talking and stop listening. */
  | { kind: 'stop' }
  /** Something else: a new request. */
  | { kind: 'say'; text: string }
  /** Nothing, or a yes and a no together. */
  | { kind: 'none' }

const YES = ['yes please', 'yes', 'yeah', 'yep', 'yup', 'yah', 'sure', 'okay', 'ok', 'please do', 'please', 'do it', 'go ahead', 'go for it', 'sounds good', 'alright', 'all right', 'absolutely', 'of course', 'approve', 'approved', 'definitely', 'let s do it', 'lets do it']
const NO = ['no thanks', 'no thank you', 'not now', 'not right now', 'nope', 'nah', 'no', 'don t', 'dont', 'do not', 'skip it', 'skip', 'later', 'maybe later', 'decline', 'deny', 'cancel that']
const STOP = ['stop talking', 'stop listening', 'stop', 'be quiet', 'quiet', 'shut up', 'never mind', 'nevermind', 'forget it', 'cancel', 'shh', 'hush']
/** Any of these anywhere makes a yes unclear. */
const DOUBT = new Set(['no', 'not', 'don', 'dont', 'never', 'wait', 'stop', 'cancel', 'nope', 'nah', 'hold', 'shouldn', 'wouldn', 'isn', 'but'])
/** Little words between a yes and the request. */
const FILLER = new Set(['and', 'then', 'so', 'please', 'just', 'can', 'you', 'could', 'would'])

/** Lowercase words, punctuation gone, apostrophes split ("don't" → "don t"). */
export function words(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
}

function startsWith(w: readonly string[], phrase: string): number {
  const p = phrase.split(' ')
  return p.every((x, i) => w[i] === x) ? p.length : 0
}

function longestPrefix(w: readonly string[], phrases: readonly string[]): number {
  return phrases.reduce((best, p) => Math.max(best, startsWith(w, p)), 0)
}

/**
 * What a spoken reply means. `strict` (for approvals): a yes must be a yes and nothing
 * else, so "yes, actually no" and "yes but wait" are not a yes.
 */
export function parseAnswer(text: string, strict = false): Answer {
  const w = words(text.slice(0, 2000))
  if (w.length === 0) return { kind: 'none' }
  const stop = longestPrefix(w, STOP)
  if (stop && stop === w.length) return { kind: 'stop' }
  if (startsWith(w, 'stop') || startsWith(w, 'cancel')) return { kind: 'stop' }
  if (longestPrefix(w, NO)) return { kind: 'no' }
  const yes = longestPrefix(w, YES)
  if (yes) {
    let rest = w.slice(yes)
    const doubt = rest.some((x) => DOUBT.has(x))
    if (strict && (doubt || rest.length > 3)) return { kind: 'none' }
    if (doubt && rest.findIndex((x) => DOUBT.has(x)) < 2) return { kind: 'none' }
    while (rest.length && FILLER.has(rest[0]!)) rest = rest.slice(1)
    return { kind: 'yes', rest: restOf(text, w.length - rest.length) }
  }
  if (strict) return { kind: 'none' }
  return { kind: 'say', text: text.trim().slice(0, 2000) }
}

/** The text from word number `from` on (as `words` counts them), keeping case and punctuation. */
function restOf(text: string, from: number): string {
  // The same normalization as `words`, so the count lines up; only accents are lost.
  const norm = text.slice(0, 2000).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  const re = /[A-Za-z0-9]+/g
  let m: RegExpExecArray | null
  let i = 0
  while ((m = re.exec(norm))) {
    if (i === from) return norm.slice(m.index).trim().replace(/[.!\s]+$/, '')
    i += 1
  }
  return ''
}

// ---- what Klip says --------------------------------------------------------------------

/** A reply made sayable: no code, no links, no markdown, at most `max` characters, whole sentences when they fit. */
export function spokenSummary(markdown: string, max = 260): string {
  const plain = markdown
    .slice(0, 20_000)
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\b(?:https?|ftp|file):\/\/\S+/gi, 'a link')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/^\s*\|.*\|\s*$/gm, ' ')
    .replace(/[*_~`#|<>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (plain.length <= max) return plain
  const sentences = plain.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [plain]
  let out = ''
  for (const s of sentences) {
    if ((out + s).trim().length > max) break
    out += s
  }
  out = out.trim()
  if (out) return out
  const cut = plain.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, '')}…`
}

function lowerFirst(s: string): string {
  return s ? s[0]!.toLowerCase() + s.slice(1) : s
}

/** Whether a spoken yes may answer this card. */
export function voiceMayAnswer(settings: VoiceSettings, approval: ApprovalRequest): boolean {
  return settings.on && settings.approveByVoice && approval.firm !== true
}

export function approvalLine(who: string, approval: ApprovalRequest, mayAnswer: boolean): string {
  const what = lowerFirst(describeAction(approval.action)).replace(/[“”]/g, '')
  return `${who} wants to ${what}. ${mayAnswer ? 'Yes or no?' : 'It’s on your screen.'}`
}

export function nudgeLine(nudge: NudgeView): string {
  const t = spokenSummary(nudge.text, 200)
  return /\?\s*$/.test(t) ? t : `${t} Want a hand?`
}

// ---- when Klip speaks ------------------------------------------------------------------

/** What Klip watches in the snapshot. Only ids: nothing is kept that isn't already on screen. */
export interface VoiceWatch {
  primed: boolean
  approvals: string[]
  nudge: string | null
  running: Record<string, boolean>
  spoken: string[]
}

export const EMPTY_WATCH: VoiceWatch = { primed: false, approvals: [], nudge: null, running: {}, spoken: [] }

export interface WatchedSession {
  id: string
  name: string
  approval: ApprovalRequest | null
  taskRunning: boolean
  messages: readonly ChatMessage[]
}

export type Cue =
  | { kind: 'approval'; sessionId: string; approvalId: string; line: string; mayAnswer: boolean }
  /** `choice`: the choice a spoken yes taps (the first that isn't a "not now"), or null if none. */
  | { kind: 'nudge'; nudgeId: string; helperId: string; line: string; choice: number | null }
  | { kind: 'reply'; sessionId: string; messageId: string; line: string }
  /** An approval was answered on screen or expired: stop asking about it. */
  | { kind: 'resolved'; approvalId: string }

const KEEP_SPOKEN = 50

/**
 * New things to say, from one snapshot to the next. The first snapshot only primes the watch,
 * so nothing from before is read out at launch. The same snapshot twice says nothing new.
 */
export function voiceCues(prev: VoiceWatch, sessions: readonly WatchedSession[], nudge: NudgeView | null, settings: VoiceSettings): { next: VoiceWatch; cues: Cue[] } {
  const approvals = sessions.flatMap((s) => (s.approval ? [s.approval.id] : []))
  const running = Object.fromEntries(sessions.map((s) => [s.id, s.taskRunning]))
  const next: VoiceWatch = { primed: true, approvals, nudge: nudge?.id ?? null, running, spoken: prev.spoken }
  if (!prev.primed || !settings.on) return { next, cues: [] }

  const cues: Cue[] = []
  for (const id of prev.approvals) if (!approvals.includes(id)) cues.push({ kind: 'resolved', approvalId: id })
  for (const s of sessions) {
    if (s.approval && !prev.approvals.includes(s.approval.id)) {
      const mayAnswer = voiceMayAnswer(settings, s.approval)
      cues.push({ kind: 'approval', sessionId: s.id, approvalId: s.approval.id, line: approvalLine(s.name, s.approval, mayAnswer), mayAnswer })
    }
  }
  if (nudge && nudge.id !== prev.nudge) {
    const i = nudge.choices.findIndex((c) => !/^\s*(not now|later|no\b|dismiss|less often|never)/i.test(c))
    cues.push({ kind: 'nudge', nudgeId: nudge.id, helperId: nudge.helperId, line: nudgeLine(nudge), choice: i < 0 ? null : i })
  }
  if (settings.speakReplies) {
    const spoken = new Set(prev.spoken)
    for (const s of sessions) {
      if (!(prev.running[s.id] && !s.taskRunning)) continue
      const last = s.messages.at(-1)
      if (!last || last.role !== 'ghost' || last.streaming || spoken.has(last.id)) continue
      const line = spokenSummary(last.text)
      if (!line) continue
      spoken.add(last.id)
      cues.push({ kind: 'reply', sessionId: s.id, messageId: last.id, line })
    }
    next.spoken = [...spoken].slice(-KEEP_SPOKEN)
  }
  return { next, cues }
}

// ---- macOS voices ----------------------------------------------------------------------

export interface VoiceOption {
  name: string
  lang: string
}

/**
 * macOS voices that aren't for reading replies: the novelty voices (Zarvox, Bubbles…), the
 * old MacinTalk ones (Fred, Albert…) and the deliberately retro Eloquence family (Eddy,
 * Grandma…). All sound robotic or buzzy, so the picker leaves them out.
 */
const NOT_FOR_REPLIES = new Set([
  'Bad News', 'Bahh', 'Bells', 'Boing', 'Bubbles', 'Cellos', 'Good News', 'Jester', 'Organ', 'Superstar', 'Trinoids', 'Whisper', 'Wobble', 'Zarvox',
  'Albert', 'Fred', 'Junior', 'Kathy', 'Ralph', 'Agnes', 'Bruce', 'Vicki', 'Victoria', 'Princess', 'Deranged', 'Hysterical', 'Pipe Organ',
  'Eddy', 'Flo', 'Grandma', 'Grandpa', 'Reed', 'Rocko', 'Sandy', 'Shelley',
])

/** "Eddy (English (UK))" → "Eddy"; "Ava (Premium)" → "Ava". */
function baseName(name: string): string {
  return name.replace(/\s*\(.*$/, '').trim()
}

/** Premium, then Enhanced, then the rest: the downloadable voices sound far more natural. */
function quality(name: string): number {
  return /\(Premium\)/i.test(name) ? 0 : /\(Enhanced\)/i.test(name) ? 1 : 2
}

/**
 * `say -v '?'` output: "Albert              en_US    # Hello! My name is Albert." per line.
 * English, natural-sounding voices only, best quality first; at most 80.
 */
export function parseSayVoices(output: string): VoiceOption[] {
  const out: VoiceOption[] = []
  const seen = new Set<string>()
  for (const line of output.split('\n').slice(0, 1000)) {
    const m = /^(.+?)\s+([a-z]{2,3}_[A-Z0-9]{2,3})\s+#/.exec(line)
    if (!m) continue
    const name = m[1]!.trim()
    if (!VOICE_NAME_RE.test(name) || seen.has(name) || !m[2]!.startsWith('en_') || NOT_FOR_REPLIES.has(baseName(name))) continue
    seen.add(name)
    out.push({ name, lang: m[2]! })
  }
  return out.sort((a, b) => quality(a.name) - quality(b.name)).slice(0, 80)
}

/** No Premium or Enhanced voice is installed: Settings says how to get one. */
export function onlyCompactVoices(voices: readonly VoiceOption[]): boolean {
  return !voices.some((v) => quality(v.name) < 2)
}
