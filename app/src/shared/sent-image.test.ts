import { describe, expect, it } from 'vitest'
import { sentImageAlt, sentImageCaption } from './sent-image'

const t = (ms: number) => `t${ms}`

describe('sent image words', () => {
  it('says how long a kept copy stays', () => {
    expect(sentImageCaption({ state: 'kept', src: 'data:image/jpeg;base64,/9j/', until: 900 }, 100, t)).toBe('Kept until t900, then deleted')
  })

  it('says plainly why a copy is gone, and when it was sent', () => {
    expect(sentImageCaption({ state: 'gone', why: 'expired' }, 100, t)).toBe('Image deleted after 30 minutes · sent t100')
    expect(sentImageCaption({ state: 'gone', why: 'quit' }, 100, t)).toBe('Image deleted when Klip quit · sent t100')
    expect(sentImageCaption({ state: 'gone', why: 'deleted' }, 100, t)).toBe('Image deleted · sent t100')
    expect(sentImageCaption({ state: 'gone', why: 'off_record' }, 100, t)).toBe('Not kept: this chat is off the record')
  })

  it('alt text names the app and the time', () => {
    expect(sentImageAlt('Sent an image of the screen to Claude Code.', 100, t)).toBe('Image of the screen sent to Claude Code at t100')
  })
})
