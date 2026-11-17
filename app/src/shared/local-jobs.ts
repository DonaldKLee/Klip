/**
 * Small, direct local-model jobs (docs/22-local-models.md, section 3, "Direct"; D75). Pure.
 *
 * An agent run through Claude Code or Codex sends the CLI's own long instructions and tool list on
 * every turn, so it needs a 32k window and several GB of memory beyond the weights. Most of what a
 * local model is for here (a TL;DR, a yes/no, one line of wording) needs none of that. These jobs
 * go straight to Ollama with:
 * - the input cut down by code first (whitespace, boilerplate, a length budget), never by a model;
 * - a one-sentence instruction and no tools;
 * - a window sized to the input, not 32k, and a hard cap on the answer;
 * - a short keep-alive, so the model leaves memory soon after.
 */

export const DIRECT_JOBS = ['summarize', 'classify', 'word', 'tidy'] as const
export type DirectJob = (typeof DIRECT_JOBS)[number]

/** One sentence each. Small models follow short instructions best. */
export const JOB_PROMPTS: Readonly<Record<DirectJob, string>> = {
  summarize: 'Summarize the text in 3 short bullet points, plain words, no preamble.',
  classify: 'Answer with one word from the list given, nothing else.',
  word: 'Rewrite the line in under 15 plain words. Reply with the line only.',
  tidy: 'Clean up this dictated message: remove filler words and false starts, fix grammar and punctuation, keep the meaning, the wording and every detail. Do not answer it. Reply with the cleaned message only.',
}

/** Tokens of input each job may send at most. */
export const INPUT_BUDGET: Readonly<Record<DirectJob, number>> = { summarize: 3000, classify: 400, word: 120, tidy: 600 }
/** Tokens of answer at most. */
export const OUTPUT_CAP: Readonly<Record<DirectJob, number>> = { summarize: 180, classify: 4, word: 40, tidy: 400 }

export const MIN_WINDOW = 2048
export const MAX_DIRECT_WINDOW = 8192
/** The model leaves memory this long after its last job (Ollama's own default is 5 minutes). */
export const KEEP_ALIVE = '30s'

/** A rough token count: about 4 characters a token for English. Over-counts rather than under. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5)
}

/** Lines that are page furniture, not content. Lowercase prefixes. */
const BOILERPLATE = ['cookie', 'accept all', 'sign in', 'sign up', 'subscribe', 'share this', 'follow us', 'advertisement', 'skip to', 'menu', 'privacy policy', 'terms of', '©', 'all rights reserved', 'read more', 'related posts', 'newsletter']

/**
 * The text a job sends: collapsed whitespace, boilerplate and one- or two-word lines (menus,
 * buttons) dropped, duplicates dropped, then cut at a paragraph boundary to fit the budget.
 * Never adds anything that wasn't in the input.
 */
export function trimForJob(text: string, job: DirectJob): string {
  const budgetChars = Math.floor(INPUT_BUDGET[job] * 3.5)
  const seen = new Set<string>()
  const kept: string[] = []
  let used = 0
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.replace(/[\t ]+/g, ' ').trim()
    if (!line) continue
    const lower = line.toLowerCase()
    if (BOILERPLATE.some((b) => lower.startsWith(b))) continue
    if (job === 'summarize' && line.split(' ').length < 3 && !/[.!?:]$/.test(line)) continue
    if (seen.has(lower)) continue
    seen.add(lower)
    if (used + line.length + 1 > budgetChars) {
      // The first line alone too long: keep its start, cut at a word.
      if (kept.length === 0) kept.push(line.slice(0, budgetChars).replace(/\s+\S*$/, ''))
      break
    }
    kept.push(line)
    used += line.length + 1
  }
  return kept.join('\n')
}

export interface JobOptions {
  num_ctx: number
  num_predict: number
  temperature: number
}

/** The smallest window that holds the instruction, the input and the answer: a power of two in [2048, 8192]. */
export function jobOptions(job: DirectJob, input: string): JobOptions {
  const need = estimateTokens(JOB_PROMPTS[job]) + estimateTokens(input) + OUTPUT_CAP[job] + 64
  let ctx = MIN_WINDOW
  while (ctx < need && ctx < MAX_DIRECT_WINDOW) ctx *= 2
  return { num_ctx: ctx, num_predict: OUTPUT_CAP[job], temperature: 0.2 }
}

/**
 * Whether a local run fits this Mac without crowding everything else out. Weights plus a rough
 * memory window (about 0.15 MB per token of window for the 7-14B models Klip suggests) must stay
 * under 60% of the Mac's memory. An estimate, on purpose cautious: past it, Klip uses the AI app
 * (or, for Local only, says why) instead of making the Mac swap.
 */
export const MEMORY_SHARE = 0.6
export const WINDOW_BYTES_PER_TOKEN = 150_000

export function fitsInMemory(modelBytes: number | null, window: number, totalBytes: number): boolean {
  if (modelBytes === null || !(modelBytes > 0) || !(totalBytes > 0)) return true
  return modelBytes + window * WINDOW_BYTES_PER_TOKEN <= MEMORY_SHARE * totalBytes
}

/** The reply from a job: trimmed, without a leading "Sure," or a code fence, capped in length. */
export function cleanReply(job: DirectJob, reply: string): string {
  let r = reply.replace(/^```[a-z]*\n?|```$/gm, '').trim()
  // Strip "Sure," and "Here is the summary:" openers, in either order.
  for (let i = 0; i < 2; i++) r = r.replace(/^(sure|okay|ok|here(?:'s| is| are)[^:\n]*)[,:.!]\s*/i, '')
  if (job === 'classify') r = (r.split(/\s+/)[0] ?? '').replace(/[^\p{L}\p{N}_-]/gu, '').toLowerCase()
  return r.slice(0, job === 'summarize' || job === 'tidy' ? 1200 : 200)
}
