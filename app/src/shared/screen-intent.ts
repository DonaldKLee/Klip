/**
 * Questions that can only be answered by looking at the screen (quick-bar-fresh-chat). "How do I
 * do this?" and "what did I do wrong?" mean nothing without the screen, so the quick bar sends
 * them as a look-only glance. A task that only says "this" in passing ("rename this file to
 * notes.txt") is still a task. Pure.
 */

const MAX_CHARS = 300

const ASKS: readonly RegExp[] = [
  /\bhow (?:do|can|should) i (?:do|fix|use|change|get|turn|make|undo|set|solve|read|close|open) (?:this|that|it)\b/,
  /\bwhat (?:did|am) i (?:do|doing) wrong\b/,
  /\bwhat(?:'s| is) wrong(?: here| with (?:this|it|that))?\b/,
  /\bwhy (?:isn't|is not|doesn't|does not|won't|will not|can't|cannot|is) (?:this|it|that) (?:work|working|showing|loading|happening)\b/,
  /\bwhat (?:is|does|'s) (?:this|that)(?: mean| say| do| error)?\s*\??$/,
  /\bwhat does (?:this|that|it) (?:mean|say|do)\b/,
  /\bexplain (?:this|that|what i'?m looking at|what i see)\b/,
  /\bis (?:this|that) (?:right|correct|ok|okay)\b/,
  /\bwhat (?:should|do) i (?:click|press|pick|choose|do) (?:here|next|now)\b/,
  /\bwhere do i (?:click|go|find)\b/,
  /\b(?:on|in) (?:my|the) screen\b/,
  /\bi'?m looking at\b/,
  /\bwhat am i looking at\b/,
  /\bhelp me with (?:this|what'?s on)\b/,
]

/** Verbs that make it a task about a file or a message, whatever else it says. */
const TASK_VERB = /\b(?:rename|move|delete|remove|copy|save|create|write|send|email|draft|download|upload|install|run|open the file)\b/
const PATH_OR_URL = /(?:^|\s)(?:~\/|\/[\w.-]+\/|\.\.?\/)|https?:\/\/|\bwww\.|\b[\w-]+\.(?:txt|md|pdf|png|jpe?g|csv|json|js|ts|py|docx?)\b/

export function asksAboutScreen(text: string): boolean {
  const t = text.trim().toLowerCase().replace(/[’‘]/g, "'").slice(0, MAX_CHARS)
  if (!t) return false
  if (PATH_OR_URL.test(t) || TASK_VERB.test(t)) return false
  return ASKS.some((re) => re.test(t))
}
