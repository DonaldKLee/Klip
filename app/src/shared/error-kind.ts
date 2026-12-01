/**
 * Which error a title or a copied line shows, from a fixed list Klip owns
 * (error-nudge-names-the-error). Klip only says "there's an error" when it can say which one,
 * and says it in these words only, never the page's: a bubble carries no screen content
 * (proactive-mode requirement 13.4), the same rule as {app} and {site} (D83, D84). The bare word
 * "error" is not enough. Pure.
 */

export interface ErrorKind {
  id: string
  words: string
}

const HTTP: Readonly<Record<string, { words: string; near: RegExp }>> = {
  '404': { words: 'a page not found (404) error', near: /not found|error|http|page/ },
  '403': { words: 'an access denied (403) error', near: /forbidden|denied|error|http/ },
  '401': { words: 'a sign-in required (401) error', near: /unauthori[sz]ed|error|http/ },
  '500': { words: 'a server error (500)', near: /internal server|server error|error|http/ },
  '502': { words: 'a bad gateway (502) error', near: /bad gateway|error|http/ },
  '503': { words: 'a service unavailable (503) error', near: /unavailable|error|http/ },
  '504': { words: 'a gateway timeout (504)', near: /timeout|timed out|error|http/ },
}

const CONNECTION = /\berr_(?:connection_\w+|name_not_resolved|internet_disconnected|address_unreachable|timed_out)\b|can['’]t be reached|unable to connect|could not connect to (?:the )?server/

const EXCEPTIONS: readonly (readonly [RegExp, string])[] = [
  [/\btraceback \(most recent call last\)|\btraceback\b/, 'a Python traceback'],
  [/\bsegmentation fault\b|\bsegfault\b/, 'a segmentation fault'],
  ...(
    [
      'TypeError',
      'ReferenceError',
      'SyntaxError',
      'RangeError',
      'KeyError',
      'ValueError',
      'AttributeError',
      'IndexError',
      'ImportError',
      'ModuleNotFoundError',
      'NameError',
      'ZeroDivisionError',
      'FileNotFoundError',
      'PermissionError',
      'NullPointerException',
      'IllegalArgumentException',
      'ClassNotFoundException',
    ] as const
  ).map((name) => [new RegExp(`\\b${name.toLowerCase()}\\b`), `a ${name}`] as const),
]

const ERRNO: readonly (readonly [string, string])[] = [
  ['ENOENT', 'an ENOENT error (file not found)'],
  ['EACCES', 'an EACCES error (permission denied)'],
  ['ECONNREFUSED', 'an ECONNREFUSED error (connection refused)'],
  ['EADDRINUSE', 'an EADDRINUSE error (port in use)'],
  ['ETIMEDOUT', 'an ETIMEDOUT error (timed out)'],
]

const BUILD = /\b(?:build|tests?|compilation|pipeline|deploy(?:ment)?|checks?) (?:has |have )?failed\b|\bfailing checks?\b/

/** Every phrase Klip may put in a bubble for an error. */
export const ERROR_WORDS: ReadonlySet<string> = new Set([
  ...Object.values(HTTP).map((h) => h.words),
  'a connection error',
  ...EXCEPTIONS.map(([, w]) => w),
  ...ERRNO.map(([, w]) => w),
  'a failed build or test run',
])

export function errorKindOf(text: string | null | undefined): ErrorKind | null {
  if (!text) return null
  const t = text.toLowerCase().slice(0, 500)
  for (const [code, h] of Object.entries(HTTP)) {
    if (new RegExp(`(?<![\\d.])${code}(?![\\d.])`).test(t) && h.near.test(t)) return { id: `http_${code}`, words: h.words }
  }
  if (CONNECTION.test(t)) return { id: 'connection', words: 'a connection error' }
  for (const [re, words] of EXCEPTIONS) if (re.test(t)) return { id: words, words }
  for (const [code, words] of ERRNO) if (new RegExp(`\\b${code.toLowerCase()}\\b`).test(t)) return { id: code, words }
  if (BUILD.test(t)) return { id: 'build_failed', words: 'a failed build or test run' }
  return null
}
