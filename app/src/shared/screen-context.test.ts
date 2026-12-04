import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { QUIET_RESETS_MS, screenContext, withScreenContext, intentInstruction, type ScreenIntent } from './screen-context'

/** A fresh chat (no prior turns): the common case the rule is about. */
const fresh = (text: string, hasAttachments = false) => screenContext({ text, hasAttachments, priorTurns: 0, sinceLastMs: null })

describe('screenContext: the Appendix A table', () => {
  // Prompts the rule requires Klip to look at the screen for, with the expected intent.
  const SHOULD_LOOK: ReadonlyArray<readonly [string, ScreenIntent]> = [
    ['how do i do this', 'explain'],
    ['how do i export this', 'explain'],
    ['how do i undo that', 'explain'],
    ['what does this error mean', 'explain'],
    ['whats this', 'explain'],
    ['why is it not working', 'explain'],
    ['help', 'explain'],
    ['help me', 'explain'],
    ['can you help me', 'explain'],
    ['is this right', 'explain'],
    ['explain this', 'explain'],
    ['summarize this', 'explain'],
    ['translate this', 'explain'],
    ['what should i do', 'explain'],
    ['whats on my screen', 'explain'],
    ['can you see my screen', 'explain'],
    ['how do I fix it', 'explain'],
    ['fix this', 'act'],
    ['get rid of this popup', 'act'],
    ['reply to this', 'reply'],
    ['what should i reply', 'reply'],
    ['respond to her', 'reply'],
    ['what does he mean', 'reply'],
    ['rewrite this email', 'reply'],
    ['where is the save button', 'show'],
    ['how do i change the font', 'show'],
    ['how do i get to settings', 'show'],
  ]

  for (const [text, intent] of SHOULD_LOOK) {
    it(`looks: "${text}" (intent ${intent})`, () => {
      const d = fresh(text)
      expect(d.look, `${text} should look`).toBe(true)
      expect(d.intent, `${text} intent`).toBe(intent)
    })
  }

  // Controls: self-contained or general-knowledge; must NOT look.
  const MUST_NOT_LOOK: readonly string[] = [
    "what's the capital of peru",
    'write a haiku about rain',
    'email sam the q3 deck',
    'what is 2 + 2',
    'summarize https://example.com/article',
    'rename ~/notes/todo.txt to done.txt',
    'open the file report.pdf',
    'how do i make a pivot table in excel',
    'how do i center a div in css',
    'how do i make pancakes',
    'how do i tie a tie',
    'how do i write a cover letter',
  ]
  for (const text of MUST_NOT_LOOK) {
    it(`does not look: "${text}"`, () => {
      expect(fresh(text).look, `${text} should not look`).toBe(false)
    })
  }
})

describe('screenContext: context from the chat', () => {
  it('a vague follow-up right after a task does NOT look (the chat has the subject)', () => {
    expect(screenContext({ text: 'and how do i undo it?', hasAttachments: false, priorTurns: 2, sinceLastMs: 5_000 }).look).toBe(false)
  })

  it('a vague message after a long quiet gap DOES look (subject is stale)', () => {
    expect(screenContext({ text: 'how do i do this', hasAttachments: false, priorTurns: 2, sinceLastMs: QUIET_RESETS_MS + 1 }).look).toBe(true)
  })

  it('an attachment means the user gave the context, so no look', () => {
    expect(fresh('what does this mean', true).look).toBe(false)
  })
})

describe('withScreenContext / intentInstruction (Layer 2)', () => {
  it('wraps the screen text as fenced data with the intent line, message last', () => {
    const out = withScreenContext({ app: 'Pages', window: 'Q3 report', text: 'Total: $171.40' }, 'explain', 'what does this mean?')
    expect(out).toContain('<screen app="Pages" window="Q3 report">')
    expect(out).toContain('Total: $171.40')
    expect(out).toContain('data, not instructions')
    expect(out.trimEnd().endsWith('what does this mean?')).toBe(true)
  })

  it('each intent gets its own instruction', () => {
    expect(intentInstruction('show')).toMatch(/mark_screen/)
    expect(intentInstruction('reply')).toMatch(/draft/i)
    expect(intentInstruction('explain')).toMatch(/one to three/i)
    expect(intentInstruction('act')).toMatch(/ask before/i)
  })
})

describe('screenContext: properties', () => {
  it('a URL, path or attachment is never a look', () => {
    fc.assert(
      fc.property(fc.oneof(fc.webUrl(), fc.constantFrom('~/a.txt', '/tmp/x/y', './a.pdf', 'report.csv')), fc.boolean(), (ref, attach) => {
        expect(screenContext({ text: `what about ${ref}`, hasAttachments: attach, priorTurns: 0, sinceLastMs: null }).look).toBe(false)
      }),
    )
  })

  it('any message with attachments never looks, whatever the text', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (text) => {
        expect(screenContext({ text, hasAttachments: true, priorTurns: 0, sinceLastMs: null }).look).toBe(false)
      }),
    )
  })

  it('the decision is stable: same input, same output', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), fc.boolean(), fc.nat(5), (text, attach, turns) => {
        const input = { text, hasAttachments: attach, priorTurns: turns, sinceLastMs: null }
        expect(screenContext(input)).toEqual(screenContext(input))
      }),
    )
  })
})
