/**
 * Web domains for proactive mode (brief: proactive wellbeing). Pure.
 *
 * The sensor sends only the bare host of a watched browser's front tab (ghost-hands
 * core/sensing.clean_domain): no path, query or page text, and only after the user accepted
 * the pact that names it. Here a host is checked again, sorted into feeds (doomscroll) and
 * publishing or news sites (a TL;DR offer), and never stored. No model is asked.
 */

export const MAX_DOMAIN = 253

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/
/** Names that only mean something on this Mac or this network. */
const PRIVATE_SUFFIXES = ['localhost', 'local', 'internal', 'lan', 'home', 'home.arpa', 'localdomain', 'intranet', 'corp'] as const

/**
 * A bare lowercase host, or null. Takes a host or an http(s) address and keeps the host alone:
 * no scheme, user info, port, path, query or fragment. IP addresses, localhost, single-label and
 * private names (.local, .internal) become null, as does anything not plain ASCII (the sensor
 * sends punycode). normaliseHost(normaliseHost(x)) === normaliseHost(x).
 */
export function normaliseHost(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 4096) return null
  let host = raw.trim()
  const sep = host.indexOf('://')
  if (sep >= 0) {
    const scheme = host.slice(0, sep).toLowerCase()
    if (scheme !== 'http' && scheme !== 'https') return null
    host = host.slice(sep + 3).split(/[/?#\\]/, 1)[0]!
    host = host.slice(host.lastIndexOf('@') + 1)
    if (host.startsWith('[')) return null
    host = host.split(':', 1)[0]!
  }
  host = host.toLowerCase().replace(/\.+$/, '')
  if (host.length === 0 || host.length > MAX_DOMAIN) return null
  const labels = host.split('.')
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) return null
  if (/^\d+$/.test(labels.at(-1)!)) return null
  if (PRIVATE_SUFFIXES.some((p) => host === p || host.endsWith(`.${p}`))) return null
  return host
}

/** `host` is `rule` or one of its subdomains. Both are bare hosts. */
export function domainMatches(host: string, rule: string): boolean {
  return host === rule || host.endsWith(`.${rule}`)
}

const matchesAny = (host: string, list: readonly string[]) => list.some((d) => domainMatches(host, d))

/**
 * Feeds built to keep you scrolling. YouTube Shorts can't be told from the domain, so the title
 * keyword rule stays for it (activity.ts DEFAULT_RULES).
 */
export const FEED_DOMAINS: readonly string[] = ['x.com', 'twitter.com', 'reddit.com', 'tiktok.com', 'instagram.com', 'facebook.com', 'threads.net', 'youtube.com']

/** Sites made of posts and articles. A blog subdomain (`blog.`, `engineering.`) counts too. */
export const PUBLISHING_DOMAINS: readonly string[] = [
  'medium.com', 'substack.com', 'dev.to', 'hashnode.dev', 'hashnode.com', 'ghost.io', 'wordpress.com', 'blogspot.com', 'mirror.xyz', 'hackernoon.com', 'freecodecamp.org',
  'smashingmagazine.com', 'css-tricks.com', 'quantamagazine.org', 'aeon.co', 'lesswrong.com', 'paulgraham.com', 'martinfowler.com', 'stratechery.com', 'every.to',
]

/**
 * News sites. On the TL;DR side by default: a news home page reads like a feed, but its domain
 * looks the same as an article's. A user who doomscrolls news adds the site to their own
 * distracting list (`feeds`), and then it is a feed and never an article.
 */
export const NEWS_DOMAINS: readonly string[] = [
  'nytimes.com', 'washingtonpost.com', 'theguardian.com', 'bbc.com', 'bbc.co.uk', 'cnn.com', 'reuters.com', 'apnews.com', 'bloomberg.com', 'economist.com', 'theatlantic.com',
  'newyorker.com', 'vox.com', 'axios.com', 'npr.org', 'wsj.com', 'ft.com', 'arstechnica.com', 'theverge.com', 'wired.com', 'techcrunch.com', 'politico.com', 'latimes.com',
  'nbcnews.com', 'cbsnews.com', 'abcnews.go.com', 'aljazeera.com', 'theinformation.com', '404media.co', 'semafor.com',
]

/** Places you work, not read: never a TL;DR offer, whatever the title says. */
export const APP_DOMAINS: readonly string[] = [
  'google.com', 'github.com', 'gitlab.com', 'bitbucket.org', 'notion.so', 'notion.site', 'figma.com', 'linear.app', 'atlassian.net', 'slack.com', 'zoom.us', 'office.com',
  'live.com', 'microsoft.com', 'apple.com', 'icloud.com', 'amazon.com', 'vercel.com', 'netlify.app', 'chatgpt.com', 'claude.ai',
]

/**
 * Where coursework lives: learning platforms and homework sites (D84). Seeing one in front during
 * study is when Klip may offer to explain what an assignment asks. Bare domains, matched on the host.
 */
export const ASSIGNMENT_DOMAINS: readonly string[] = [
  'instructure.com', // Canvas
  'classroom.google.com',
  'blackboard.com',
  'brightspace.com',
  'desire2learn.com',
  'd2l.com',
  'moodle.org',
  'moodlecloud.com',
  'gradescope.com',
  'schoology.com',
  'edstem.org',
  'piazza.com',
  'webassign.net',
  'mylab.pearson.com',
  'mathxl.com',
  'wileyplus.com',
  'mheducation.com',
  'khanacademy.org',
  'prairielearn.com',
  'prairielearn.org',
  'expertta.com',
  'masteringphysics.com',
  'achieve.macmillanlearning.com',
]

/** The site names to show for them, by domain. */
const ASSIGNMENT_NAMES: Readonly<Record<string, string>> = {
  'instructure.com': 'Canvas',
  'classroom.google.com': 'Google Classroom',
  'blackboard.com': 'Blackboard',
  'brightspace.com': 'Brightspace',
  'desire2learn.com': 'Brightspace',
  'd2l.com': 'Brightspace',
  'moodle.org': 'Moodle',
  'moodlecloud.com': 'Moodle',
  'gradescope.com': 'Gradescope',
  'schoology.com': 'Schoology',
  'edstem.org': 'Ed',
  'piazza.com': 'Piazza',
  'webassign.net': 'WebAssign',
  'mylab.pearson.com': 'MyLab',
  'mathxl.com': 'MathXL',
  'wileyplus.com': 'WileyPLUS',
  'mheducation.com': 'McGraw Hill',
  'khanacademy.org': 'Khan Academy',
  'prairielearn.com': 'PrairieLearn',
  'prairielearn.org': 'PrairieLearn',
  'expertta.com': 'Expert TA',
  'masteringphysics.com': 'Mastering',
  'achieve.macmillanlearning.com': 'Achieve',
}

/**
 * The coursework site in front, by name ("Canvas"), or null. A school's own Moodle or Canvas
 * (moodle.myschool.edu, canvas.myschool.edu) counts too, by its first label. Pure.
 */
export function assignmentSite(domain: string | null | undefined): string | null {
  const host = normaliseHost(domain)
  if (host === null) return null
  const rule = ASSIGNMENT_DOMAINS.find((d) => domainMatches(host, d))
  if (rule) return ASSIGNMENT_NAMES[rule] ?? null
  const first = host.split('.')[0]!
  if (first === 'canvas') return 'Canvas'
  if (first === 'moodle') return 'Moodle'
  if (first === 'blackboard' || first === 'learn') return host.endsWith('.edu') ? 'your course site' : null
  return null
}

/** A feed: a built-in one, or one the user added to their distracting list. */
export function isFeed(domain: string | null | undefined, feeds: readonly string[] = []): boolean {
  const host = normaliseHost(domain)
  if (host === null) return false
  return matchesAny(host, FEED_DOMAINS) || feeds.some((f) => {
    const d = normaliseHost(f)
    return d !== null && domainMatches(host, d)
  })
}

const BLOG_LABELS = new Set(['blog', 'blogs', 'engineering', 'eng', 'magazine', 'journal'])

const TITLE_HINTS: readonly RegExp[] = [
  /\b\d{1,2}\s*(?:min|minute)s?\s+read\b/,
  /\s[|–—·-]\s*(?:medium|substack|dev community|hashnode)\b/,
  /\s[|–—·-]\s*(?:[\w&.' ]{1,40}\s)?blog\s*$/,
  /^(?:how|why|what|when|the case for|a guide to|introducing|lessons from)\s.{12,}/,
]

/** The title alone looks like an article's. Lowercased match, never kept. */
export function articleTitle(title: string | null | undefined): boolean {
  if (typeof title !== 'string' || title.length === 0) return false
  const t = title.toLowerCase().slice(0, 256)
  return TITLE_HINTS.some((r) => r.test(t))
}

/**
 * The front tab probably shows an article worth a TL;DR. Local and cheap: the bare domain and
 * the title, never the page. A feed (built-in or the user's) is never an article, nor is a place
 * you work (`APP_DOMAINS`), nor a tab with no domain.
 */
export function isArticle(domain: string | null | undefined, title: string | null | undefined, feeds: readonly string[] = []): boolean {
  const host = normaliseHost(domain)
  if (host === null || isFeed(host, feeds) || matchesAny(host, APP_DOMAINS)) return false
  if (matchesAny(host, PUBLISHING_DOMAINS) || matchesAny(host, NEWS_DOMAINS)) return true
  const labels = host.split('.')
  if (labels.length > 2 && BLOG_LABELS.has(labels[0]!)) return true
  return articleTitle(title)
}
