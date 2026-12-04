/**
 * "Hey Klip" (docs/19-hey-klip.md). Pure: spot the wake phrase at the start of what a speech
 * model heard, and pick which of Klip's abilities a spoken request should use.
 *
 * What was heard is untrusted text from a microphone: it can be a TV, a call or a mishearing.
 * So nothing here grants anything. The router only chooses a mode the user could pick with a
 * click (About my screen, Study this, Break this down, or a plain message). It never turns
 * Remote control on, never changes an approval setting and never answers an approval. When a
 * request needs Remote control and it is off, it says so (`needsRemote`) and the normal
 * look-only path, with its Turn on Remote control button (D61), takes over.
 */

/**
 * `waiting`: listening for the phrase, nothing shown. `hearing`: the phrase was heard mid-sentence
 * and the rest is coming in. `asking`: a bare "hey Klip" got a "Yes?" and the request is coming in.
 * `sending`: the request went to the helper.
 */
export type HeyPhase = 'off' | 'waiting' | 'hearing' | 'asking' | 'sending'

/** What the screens show about the wake-phrase loop. */
export interface HeyView {
  on: boolean
  phase: HeyPhase
  problem: string | null
  /**
   * The words of the request so far, after "hey Klip". Only set once the phrase was heard
   * (`hearing`, `asking`, `sending`); speech before it is never kept or shown.
   */
  heard?: string
}

/**
 * Whether the overlay shows the "Hey Klip" pill. Nothing shows while it waits for the phrase
 * (macOS's microphone dot still shows the mic is open, and Settings → Voice turns it off); the
 * pill appears once the phrase is heard.
 */
export function heyBadgeShows(phase: HeyPhase): boolean {
  return phase === 'hearing' || phase === 'asking' || phase === 'sending'
}

/** The newest words of a long request, so the live line shows what is being said now. */
export function heardTail(heard: string, max = 60): string {
  const t = heard.trim()
  if (t.length <= max) return t
  const cut = t.slice(-max)
  const space = cut.indexOf(' ')
  return '…' + (space > 0 && space < 15 ? cut.slice(space + 1) : cut)
}

/** A request longer than this is cut; a spoken question is never longer in practice. */
export const MAX_SPOKEN_REQUEST = 600

/**
 * The wake phrase, only at the very start: "hey klip", "hi clip", "okay, Klip". The speech
 * model often writes the name as "clip". Needing a greeting keeps "clip the video" and
 * "the clip is long" from waking Klip.
 */
const WAKE = /^[\s"'“‘(\[]*(?:hey|hay|hi|hello|ok|okay)[\s,.!-]*(?:klip|clip|klipp|clipp)(?![a-z0-9])[\s,.!?:;"'”’)\]–—-]*/i

export interface Wake {
  /** The phrase was at the start. */
  woke: boolean
  /** What came after it, trimmed and capped. Empty: Klip should ask what you need. */
  rest: string
}

export function parseWake(heard: string): Wake {
  const text = typeof heard === 'string' ? heard.slice(0, MAX_SPOKEN_REQUEST * 2) : ''
  const m = WAKE.exec(text)
  if (!m) return { woke: false, rest: '' }
  return { woke: true, rest: text.slice(m[0].length).trim().slice(0, MAX_SPOKEN_REQUEST) }
}

// ---- choosing an ability -----------------------------------------------------------------

export type HeyMode =
  /** A plain message to the agent, under its current settings. */
  | { kind: 'chat'; needsRemote: boolean }
  /** About my screen: one look, then an answer. Never acts. */
  | { kind: 'glance' }
  /** Study this: watch for 15, 30 or 60 seconds. */
  | { kind: 'study'; seconds: 15 | 30 | 60 }
  /** Break this down: a specs doc of what is on screen. */
  | { kind: 'breakdown' }
  /** Show me: answer by drawing on the screen (circles, arrows, numbered steps). Needs no Remote control. */
  | { kind: 'show' }
  /** The user changed their mind. */
  | { kind: 'cancel' }
  /** Nothing usable was said. */
  | { kind: 'none' }

const CANCEL = /^(?:never ?mind|forget it|cancel(?: that)?|stop(?: listening| talking)?|be quiet|hush|nothing|no thanks?)\W*$/i
const BREAKDOWN = /\b(?:break (?:this|that|it) down|specs? (?:doc|for)|spec this|how (?:is|was|are) (?:this|that|it) (?:built|made|put together))\b/i
const STUDY = /\b(?:watch|study|observe|keep an eye on|follow)\b[^.?!]{0,40}\b(?:screen|this|what i|me|my)\b/i
/** "Where do I click", "circle the button", "how do I get to Settings": the answer is a drawing. */
const SHOW = /\b(?:where (?:do|should|can|would) i (?:click|tap|press|go|find|start|look)|show me (?:where|how|the way)|point (?:to|at|out)|circle|highlight|mark (?:this|that|it) up|mark up|draw (?:an? )?(?:arrow|circle|box)|how (?:do|can|should) i (?:get to|navigate|find|go to|use)|walk me through|which (?:button|link|menu|tab|icon)(?: do i| should i)?)\b/i
/** Verbs that mean "do it for me", not "tell me about it". */
const ACT = /\b(?:open|launch|click|press|type|enter|fill(?: in| out)?|send|email|message|reply|post|book|buy|order|download|upload|save|move|rename|delete|remove|install|log ?in|sign ?in|submit|schedule|add|create|go to|navigate|scroll|find me|do (?:this|that|it)|for me|take care of|handle (?:this|that|it))\b/i
/** Words that point at what is on the screen. */
const DEICTIC = /\b(?:this|that|these|those|here|on (?:my|the) screen|my screen|the screen|looking at|in front of me|what am i|what s (?:this|that)|what is (?:this|that))\b/i

function studySeconds(t: string): 15 | 30 | 60 {
  const n = /\b(\d{1,3}|a|one|two|half a)\s*(second|sec|minute|min)/i.exec(t)
  if (!n) return 30
  const word = n[1]!.toLowerCase()
  const amount = /^\d/.test(word) ? Number(word) : word === 'a' || word === 'one' ? 1 : word === 'two' ? 2 : 0.5
  const s = amount * (n[2]!.toLowerCase().startsWith('m') ? 60 : 1)
  return s <= 22 ? 15 : s <= 45 ? 30 : 60
}

/** Which ability a spoken request should use. `remoteOn`: the target helper's Remote control is on. */
export function routeRequest(request: string, remoteOn: boolean): HeyMode {
  const t = request.replace(/[’']/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t) return { kind: 'none' }
  if (CANCEL.test(t)) return { kind: 'cancel' }
  if (BREAKDOWN.test(t)) return { kind: 'breakdown' }
  if (STUDY.test(t) && !ACT.test(t.replace(STUDY, ''))) return { kind: 'study', seconds: studySeconds(t) }
  if (SHOW.test(t) && !/\b(?:for me|and (?:click|open|send|type)|then (?:click|open|send|type))\b/i.test(t)) return { kind: 'show' }
  // "Open my email and reply" is a job. "How do I solve this?" is a question about the screen.
  if (ACT.test(t) && !/^(?:how|what|why|where|which|who|when|can you tell|could you tell|explain|is|are|does|do i)\b/i.test(t)) return { kind: 'chat', needsRemote: !remoteOn }
  if (DEICTIC.test(t)) return { kind: 'glance' }
  // "Solve this for me" has both; it is a job, and "for me" is in ACT above.
  return { kind: 'chat', needsRemote: false }
}

/** What Klip says back for a mode, in a few words. Null: say nothing, the answer comes next. */
export function acknowledgement(mode: HeyMode): string | null {
  switch (mode.kind) {
    case 'glance':
      return 'Let me look.'
    case 'study':
      return `Watching for ${mode.seconds} seconds.`
    case 'breakdown':
      return 'Looking at it.'
    case 'show':
      return 'Let me show you.'
    case 'chat':
      return mode.needsRemote ? 'Remote control is off, so I can only look and show you. Tap the button to let me act.' : null
    default:
      return null
  }
}
