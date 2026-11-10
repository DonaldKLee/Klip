/**
 * A small Markdown parser for ghost replies. Model output is untrusted, so this builds a
 * plain tree that the renderer turns into React elements; it never produces HTML strings.
 * Links are kept only for http, https and mailto URLs. Nesting is capped so hostile input
 * cannot blow the stack.
 *
 * Supported: paragraphs (single newlines are line breaks), headings, **bold**, *italic*,
 * ~~strikethrough~~, `code`, fenced code blocks, bullet and numbered lists (nested),
 * task list items, block quotes, tables, horizontal rules, links and bare URLs.
 */

export type Inline =
  | { type: 'text'; text: string }
  /** A line break; `gap` asks the renderer for a little space after it (see startsLabel). */
  | { type: 'br'; gap?: true }
  | { type: 'strong' | 'em' | 'del'; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'link'; href: string; children: Inline[] }
  /** Inline math between $...$ or \(...\); `tex` is raw LaTeX, rendered by KaTeX. */
  | { type: 'math'; tex: string }

export type Align = 'left' | 'center' | 'right' | null

export interface ListItem {
  checked: boolean | null
  blocks: Block[]
}

export type Block =
  | { type: 'p'; children: Inline[] }
  | { type: 'h'; level: 1 | 2 | 3; children: Inline[] }
  | { type: 'code'; lang: string; text: string }
  | { type: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { type: 'quote'; blocks: Block[] }
  | { type: 'hr' }
  | { type: 'table'; align: Align[]; head: Inline[][]; rows: Inline[][][] }
  /** Display math between $$...$$ or \[...\]; `tex` is raw LaTeX, rendered centered by KaTeX. */
  | { type: 'math'; tex: string }

const MAX_DEPTH = 8

// ---- inline ----------------------------------------------------------------

export function safeHref(raw: string): string | null {
  const href = raw.trim().replace(/^<|>$/g, '')
  return /^(https?:\/\/|mailto:)[^\s<>"']+$/i.test(href) ? href : null
}

const PUNCT = /[!-/:-@[-`{-~]/
const URL_RE = /^https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"*_~`\]]/

function pushText(out: Inline[], text: string): void {
  if (!text) return
  const last = out[out.length - 1]
  if (last?.type === 'text') last.text += text
  else out.push({ type: 'text', text })
}

/** Whether the text after a line break starts with a bold run or a short "Label:" or "Q5:". */
export function startsLabel(after: string): boolean {
  const line = after.split('\n', 1)[0]!.trimStart()
  return /^(\*\*|__)\S/.test(line) || /^[A-Za-z][\w ()-]{0,23}:(\s|$)/.test(line)
}

/** Index of a closing delimiter, requiring non-empty content that doesn't hug whitespace. */
function findClose(s: string, delim: string, from: number): number {
  let i = from
  while (i < s.length) {
    const j = s.indexOf(delim, i)
    if (j < 0) return -1
    if (s[j - 1] === '\\') {
      i = j + 1
      continue
    }
    // `**` must not be read as the closing `*` of italic.
    if (delim.length === 1 && (s[j + 1] === delim || s[j - 1] === delim)) {
      i = j + 2
      continue
    }
    if (j > from && !/\s/.test(s[j - 1]!)) return j
    i = j + 1
  }
  return -1
}

export function parseInline(s: string, depth = 0): Inline[] {
  const out: Inline[] = []
  if (depth > MAX_DEPTH) {
    pushText(out, s)
    return out
  }
  let i = 0
  while (i < s.length) {
    const c = s[i]!
    const rest = s.slice(i)

    // Inline math: \( ... \) (LaTeX) or $ ... $ (TeX). Checked before the \ escape below
    // so \( is read as a math open, not an escaped parenthesis.
    if (rest.startsWith('\\(')) {
      const end = s.indexOf('\\)', i + 2)
      if (end > i + 2) {
        out.push({ type: 'math', tex: s.slice(i + 2, end).trim() })
        i = end + 2
        continue
      }
    }
    // A single $ with non-space content and no newline, not a price like "$5". The closing
    // $ must not be followed by a digit, so "$5 and $10" stays plain text.
    if (c === '$' && s[i + 1] !== '$' && s[i + 1] && !/\s/.test(s[i + 1]!)) {
      const end = mathDollarClose(s, i + 1)
      if (end > i + 1) {
        out.push({ type: 'math', tex: s.slice(i + 1, end) })
        i = end + 1
        continue
      }
    }
    if (c === '\\' && i + 1 < s.length && PUNCT.test(s[i + 1]!)) {
      pushText(out, s[i + 1]!)
      i += 2
      continue
    }
    if (c === '\n') {
      // A line that starts with a bold or "Label:" prefix gets a small gap above it, so label
      // lines ("Method:", "Q5:") don't read as one dense block. Display only; no parsing change.
      out.push(startsLabel(s.slice(i + 1)) ? { type: 'br', gap: true } : { type: 'br' })
      i += 1
      continue
    }
    if (c === '`') {
      const run = /^`+/.exec(rest)![0]
      const end = s.indexOf(run, i + run.length)
      if (end > i + run.length - 1 && end >= 0) {
        out.push({ type: 'code', text: s.slice(i + run.length, end).replace(/^ (.+) $/, '$1') })
        i = end + run.length
        continue
      }
      pushText(out, run)
      i += run.length
      continue
    }
    const pair = rest.startsWith('~~') ? '~~' : rest.startsWith('**') ? '**' : rest.startsWith('__') ? '__' : null
    if (pair && s[i + 2] && !/\s/.test(s[i + 2]!)) {
      const end = s.indexOf(pair, i + 2)
      if (end > i + 2 && !/\s/.test(s[end - 1]!)) {
        out.push({ type: pair === '~~' ? 'del' : 'strong', children: parseInline(s.slice(i + 2, end), depth + 1) })
        i = end + 2
        continue
      }
    }
    if ((c === '*' || c === '_') && s[i + 1] && !/\s/.test(s[i + 1]!) && s[i + 1] !== c) {
      // Underscores inside words (snake_case) are not emphasis.
      const wordBefore = i > 0 && /[A-Za-z0-9]/.test(s[i - 1]!)
      if (!(c === '_' && wordBefore)) {
        const end = findClose(s, c, i + 1)
        const wordAfter = end >= 0 && /[A-Za-z0-9]/.test(s[end + 1] ?? '')
        if (end > i + 1 && !(c === '_' && wordAfter)) {
          out.push({ type: 'em', children: parseInline(s.slice(i + 1, end), depth + 1) })
          i = end + 1
          continue
        }
      }
    }
    if (c === '[') {
      // One level of balanced parentheses in the target, as in Wikipedia URLs.
      const m = /^\[([^\]\n]{1,500})\]\(((?:[^()\s]|\([^()\s]*\)){1,2000})\)/.exec(rest)
      if (m) {
        const href = safeHref(m[2]!)
        if (href) out.push({ type: 'link', href, children: parseInline(m[1]!, depth + 1) })
        else pushText(out, m[1]!)
        i += m[0].length
        continue
      }
    }
    if (c === 'h' && (i === 0 || /[\s(]/.test(s[i - 1]!))) {
      const m = URL_RE.exec(rest)
      if (m) {
        out.push({ type: 'link', href: m[0], children: [{ type: 'text', text: m[0] }] })
        i += m[0].length
        continue
      }
    }
    // Plain run up to the next character that could start markup.
    const next = rest.slice(1).search(/[\\`*_~[\nh$]/)
    const len = next < 0 ? rest.length : next + 1
    pushText(out, rest.slice(0, len))
    i += len
  }
  return out
}

/**
 * The closing $ of inline math starting at `from`, on the same line, with non-space
 * content, and not followed by a digit (so "$5" and "$3 to $4" read as plain text, not
 * math). Returns -1 if there's no valid close.
 */
function mathDollarClose(s: string, from: number): number {
  let i = from + 1
  while (i < s.length) {
    const c = s[i]!
    if (c === '\n') return -1
    if (c === '\\') {
      i += 2
      continue
    }
    if (c === '$') return /\s/.test(s[i - 1]!) || /\d/.test(s[i + 1] ?? '') ? -1 : i
    i += 1
  }
  return -1
}

// ---- blocks ----------------------------------------------------------------

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/
/** A display-math block opens with $$ or \[ at the start of a line. */
const MATH_OPEN = /^ {0,3}(\$\$|\\\[)\s*$/
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const HR = /^ {0,3}([-*_])(\s*\1){2,}\s*$/
const BULLET = /^(\s*)([-*+])\s+(.*)$/
const ORDERED = /^(\s*)(\d{1,9})[.)]\s+(.*)$/
const QUOTE = /^ {0,3}>\s?(.*)$/
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/

function indentOf(line: string): number {
  return /^\s*/.exec(line)![0].replace(/\t/g, '    ').length
}

function splitRow(line: string): string[] {
  let t = line.trim()
  if (t.startsWith('|')) t = t.slice(1)
  if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1)
  return t.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
}

function startsBlock(line: string, next: string | undefined): boolean {
  return FENCE.test(line) || HEADING.test(line) || HR.test(line) || BULLET.test(line) || ORDERED.test(line) || QUOTE.test(line) || (line.includes('|') && next !== undefined && TABLE_RULE.test(next))
}

export function parseBlocks(src: string, depth = 0): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  if (depth > MAX_DEPTH) {
    const text = src.trim()
    if (text) blocks.push({ type: 'p', children: [{ type: 'text', text }] })
    return blocks
  }
  let i = 0
  while (i < lines.length) {
    const line = lines[i]!
    if (!line.trim()) {
      i++
      continue
    }

    const fence = FENCE.exec(line)
    if (fence) {
      const marker = fence[1]!
      const body: string[] = []
      i++
      while (i < lines.length && !new RegExp(`^ {0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`).test(lines[i]!)) body.push(lines[i++]!)
      i++ // closing fence, or past the end while a reply is still streaming
      blocks.push({ type: 'code', lang: fence[2] ?? '', text: body.join('\n') })
      continue
    }

    // Display math. A whole line that is just $$...$$ or \[...\], or a $$ / \[ that opens a
    // block closed by $$ / \] on a later line.
    const oneLine = /^ {0,3}\$\$([\s\S]+?)\$\$\s*$/.exec(line) ?? /^ {0,3}\\\[([\s\S]+?)\\\]\s*$/.exec(line)
    if (oneLine) {
      blocks.push({ type: 'math', tex: oneLine[1]!.trim() })
      i++
      continue
    }
    const mathOpen = MATH_OPEN.exec(line)
    if (mathOpen) {
      const close = mathOpen[1] === '$$' ? '$$' : '\\]'
      const body: string[] = []
      i++
      while (i < lines.length && lines[i]!.trim() !== close) body.push(lines[i++]!)
      i++ // closing delimiter, or past the end while a reply streams in
      blocks.push({ type: 'math', tex: body.join('\n').trim() })
      continue
    }

    const heading = HEADING.exec(line)
    if (heading) {
      const level = Math.min(3, heading[1]!.length) as 1 | 2 | 3
      blocks.push({ type: 'h', level, children: parseInline(heading[2]!) })
      i++
      continue
    }

    if (HR.test(line)) {
      blocks.push({ type: 'hr' })
      i++
      continue
    }

    if (QUOTE.test(line)) {
      const body: string[] = []
      while (i < lines.length && lines[i]!.trim() && (QUOTE.test(lines[i]!) || !startsBlock(lines[i]!, lines[i + 1]))) {
        const m = QUOTE.exec(lines[i]!)
        body.push(m ? m[1]! : lines[i]!)
        i++
      }
      blocks.push({ type: 'quote', blocks: parseBlocks(body.join('\n'), depth + 1) })
      continue
    }

    const bullet = BULLET.exec(line)
    const ordered = ORDERED.exec(line)
    if (bullet || ordered) {
      const isOrdered = !bullet
      const base = indentOf(line)
      const items: ListItem[] = []
      const start = ordered ? Number(ordered[2]) : 1
      while (i < lines.length) {
        const l = lines[i]!
        const m = isOrdered ? ORDERED.exec(l) : BULLET.exec(l)
        if (!m || indentOf(l) !== base) break
        const body = [m[3]!]
        i++
        // The item continues while lines are indented deeper, or are lazy continuations.
        while (i < lines.length) {
          const n = lines[i]!
          if (!n.trim()) {
            const after = lines[i + 1]
            if (after !== undefined && after.trim() && indentOf(after) > base) {
              body.push('')
              i++
              continue
            }
            break
          }
          if (indentOf(n) > base) body.push(n.slice(Math.min(indentOf(n), base + 2)))
          else if (!startsBlock(n, lines[i + 1])) body.push(n)
          else break
          i++
        }
        let checked: boolean | null = null
        const task = /^\[([ xX])\]\s+/.exec(body[0]!)
        if (task) {
          checked = task[1] !== ' '
          body[0] = body[0]!.slice(task[0].length)
        }
        items.push({ checked, blocks: parseBlocks(body.join('\n'), depth + 1) })
        while (i < lines.length && !lines[i]!.trim() && (isOrdered ? ORDERED : BULLET).test(lines[i + 1] ?? '') && indentOf(lines[i + 1]!) === base) i++
      }
      blocks.push({ type: 'list', ordered: isOrdered, start, items })
      continue
    }

    if (line.includes('|') && lines[i + 1] !== undefined && TABLE_RULE.test(lines[i + 1]!)) {
      const head = splitRow(line)
      const align: Align[] = splitRow(lines[i + 1]!).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : null))
      i += 2
      const rows: Inline[][][] = []
      while (i < lines.length && lines[i]!.includes('|') && lines[i]!.trim()) {
        const cells = splitRow(lines[i]!)
        rows.push(head.map((_, k) => parseInline(cells[k] ?? '')))
        i++
      }
      blocks.push({ type: 'table', align: head.map((_, k) => align[k] ?? null), head: head.map((h) => parseInline(h)), rows })
      continue
    }

    const para: string[] = []
    while (i < lines.length && lines[i]!.trim() && (para.length === 0 || !startsBlock(lines[i]!, lines[i + 1]))) para.push(lines[i++]!.trim())
    blocks.push({ type: 'p', children: parseInline(para.join('\n')) })
  }
  return blocks
}

/** All the visible text of a tree, for tests and copy. */
export function plainText(blocks: Block[]): string {
  const inl = (xs: Inline[]): string => xs.map((x) => (x.type === 'text' || x.type === 'code' ? x.text : x.type === 'math' ? x.tex : x.type === 'br' ? '\n' : inl(x.children))).join('')
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'p':
        case 'h':
          return inl(b.children)
        case 'code':
          return b.text
        case 'math':
          return b.tex
        case 'list':
          return b.items.map((it) => plainText(it.blocks)).join('\n')
        case 'quote':
          return plainText(b.blocks)
        case 'hr':
          return ''
        case 'table':
          return [b.head, ...b.rows].map((r) => r.map(inl).join(' ')).join('\n')
      }
    })
    .join('\n')
}
