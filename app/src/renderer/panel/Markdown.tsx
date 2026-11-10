/**
 * Renders the Markdown tree from @shared/markdown as React elements. Never uses
 * dangerouslySetInnerHTML: model output only ever becomes text nodes.
 */

import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { parseBlocks, type Block, type Inline } from '@shared/markdown'
import { CheckIcon, CopyIcon } from '../shared/icons'

/**
 * Renders LaTeX with KaTeX into a DOM node (never dangerouslySetInnerHTML with model
 * output). KaTeX's own sanitized output is written to a ref'd span; on a parse error it
 * shows the raw source in red (throwOnError: false) instead of breaking the reply.
 */
function Math({ tex, display }: { tex: string; display: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (ref.current) katex.render(tex, ref.current, { displayMode: display, throwOnError: false, errorColor: 'var(--danger-text, #d33)', output: 'htmlAndMathml' })
  }, [tex, display])
  // The fallback text shows while rendering and if scripts are blocked; KaTeX replaces it.
  return <span ref={ref} className={display ? 'md-math md-math--block' : 'md-math'}>{tex}</span>
}

function inlines(nodes: Inline[]): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.type) {
      case 'text':
        return n.text
      case 'br':
        return n.gap ? (
          <span key={i}>
            <br />
            <span className="md-gap" aria-hidden="true" />
          </span>
        ) : (
          <br key={i} />
        )
      case 'strong':
        return <strong key={i}>{inlines(n.children)}</strong>
      case 'em':
        return <em key={i}>{inlines(n.children)}</em>
      case 'del':
        return <del key={i}>{inlines(n.children)}</del>
      case 'code':
        return (
          <code key={i} className="md-code">
            {n.text}
          </code>
        )
      case 'math':
        return <Math key={i} tex={n.tex} display={false} />
      case 'link':
        // The main process opens http(s) links in the browser; see will-navigate in index.ts.
        return (
          <a key={i} href={n.href} target="_blank" rel="noreferrer noopener">
            {inlines(n.children)}
          </a>
        )
    }
  })
}

function CodeBlock({ lang, text }: { lang: string; text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard can be unavailable; the text is still selectable.
    }
  }
  return (
    <figure className="md-pre">
      <figcaption className="md-pre__bar">
        <span>{lang || 'text'}</span>
        <button type="button" className="md-pre__copy" onClick={() => void copy()} aria-label={copied ? 'Copied' : 'Copy code'}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </figcaption>
      <pre tabIndex={0}>
        <code>{text}</code>
      </pre>
    </figure>
  )
}

function blocks(nodes: Block[]): ReactNode[] {
  return nodes.map((b, i) => {
    switch (b.type) {
      case 'p':
        return <p key={i}>{inlines(b.children)}</p>
      case 'h': {
        const Tag = (['h3', 'h4', 'h5'] as const)[b.level - 1]!
        return (
          <Tag key={i} className="md-h">
            {inlines(b.children)}
          </Tag>
        )
      }
      case 'code':
        return <CodeBlock key={i} lang={b.lang} text={b.text} />
      case 'math':
        return (
          <div key={i} className="md-math-block" tabIndex={0}>
            <Math tex={b.tex} display />
          </div>
        )
      case 'list': {
        const items = b.items.map((it, k) => (
          <li key={k} data-task={it.checked === null ? undefined : it.checked ? 'done' : 'open'}>
            {it.checked !== null && (
              <span className="md-task" aria-label={it.checked ? 'Done' : 'Not done'}>
                {it.checked && <CheckIcon />}
              </span>
            )}
            {blocks(it.blocks)}
          </li>
        ))
        return b.ordered ? (
          <ol key={i} start={b.start}>
            {items}
          </ol>
        ) : (
          <ul key={i}>{items}</ul>
        )
      }
      case 'quote':
        return <blockquote key={i}>{blocks(b.blocks)}</blockquote>
      case 'hr':
        return <hr key={i} />
      case 'table':
        return (
          <div key={i} className="md-table" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  {b.head.map((c, k) => (
                    <th key={k} style={{ textAlign: b.align[k] ?? undefined }}>
                      {inlines(c)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r, k) => (
                  <tr key={k}>
                    {r.map((c, j) => (
                      <td key={j} style={{ textAlign: b.align[j] ?? undefined }}>
                        {inlines(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
    }
  })
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  const tree = useMemo(() => parseBlocks(text), [text])
  return <div className="md">{blocks(tree)}</div>
})
