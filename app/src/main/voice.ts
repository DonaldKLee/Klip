/**
 * Talking with Klip (docs/14-voice-conversation.md): says approvals, tips and finished
 * replies out loud, then listens a few seconds for the answer. One thing at a time, most
 * important first: an approval interrupts a tip, a tip interrupts a reply.
 *
 * Every answer goes through the same entry points a click uses (resolveApproval,
 * proactive.choose/dismiss, sendPrompt), so the policy engine, the 60-second expiry and the
 * look-only rules all still apply. Side effects are injected, so this is tested with fakes.
 */

import type { DictationEvent, NudgeView, VoiceView } from '@shared/ipc'
import { EMPTY_WATCH, FOLLOW_UP_WAIT_S, parseAnswer, parseVoiceSettings, spokenSummary, voiceCues, type Cue, type VoiceOption, type VoiceSettings, type VoiceWatch, type WatchedSession } from '@shared/voice'
import type { HeyView } from '@shared/hey-klip'
import type { ListenOptions } from './dictation'

export interface Speaker {
  /** Resolves when the line has been said, or was stopped. */
  say(text: string, voice: string | null, rate: number): Promise<void>
  stop(): void
}

export interface Listener {
  listen(options: ListenOptions): void
  cancel(): void
  /** The microphone is in use (push to talk). */
  busy(): boolean
}

export interface VoiceActions {
  approvalPending(approvalId: string): boolean
  approve(approvalId: string, approved: boolean): void
  nudgeShown(nudgeId: string): boolean
  chooseNudge(nudgeId: string, choice: number): void
  /** The "what would you like?" box a tip may open after a yes. */
  nudgeDetails(): { id: string } | null
  submitDetails(id: string, text: string): void
  dismissNudge(nudgeId: string): void
  send(sessionId: string, text: string): void
}

const PRIORITY: Record<Exclude<Cue['kind'], 'resolved'>, number> = { approval: 0, nudge: 1, reply: 2 }
type SpokenCue = Exclude<Cue, { kind: 'resolved' }>

/** How much of a reply Read aloud says: `say` takes at most this much in one go. */
export const READ_ALOUD_MAX = 2000

export const TEST_LINE = 'Hi, I’m Klip. Ask me something, or answer me with yes or no.'

export class VoiceHost {
  private settings: VoiceSettings
  private watch: VoiceWatch = EMPTY_WATCH
  private queue: SpokenCue[] = []
  private current: { cue: SpokenCue | null; phase: 'speaking' | 'listening' | 'thinking'; token: number } | null = null
  private token = 0
  private line: string | null = null
  private heard = ''
  private level = 0
  private problem: string | null = null
  private voices: VoiceOption[] = []
  private hey: HeyView = { on: false, phase: 'off', problem: null }
  /** Read aloud on request: whose reply, and which one. */
  private reading: { sessionId: string; messageId: string } | null = null

  constructor(
    saved: unknown,
    private speaker: Speaker,
    private listener: Listener,
    private actions: VoiceActions,
    private onChange: () => void,
    private save: (s: VoiceSettings) => void,
  ) {
    this.settings = parseVoiceSettings(saved)
  }

  view(): VoiceView {
    const c = this.current
    return {
      settings: this.settings,
      state: c ? c.phase : 'idle',
      sessionId: c?.cue ? (c.cue.kind === 'nudge' ? c.cue.helperId : c.cue.sessionId) : (this.reading?.sessionId ?? null),
      line: this.line,
      heard: this.heard,
      level: this.level,
      voices: this.voices,
      problem: this.problem,
      reading: this.reading?.messageId ?? null,
      hey: this.hey,
    }
  }

  /** The "Hey Klip" loop's state, for the screens. Set by whoever owns the loop. */
  setHey(view: HeyView): void {
    this.hey = view
  }

  /**
   * Say one short line ("Yes?", "Let me look.") whether or not voice is on, never listen
   * afterwards. Resolves when it is said or cut off. It gives way to anything more important.
   */
  say(line: string): Promise<void> {
    if (this.current && this.current.phase !== 'speaking') return Promise.resolve()
    this.hush()
    const token = ++this.token
    this.current = { cue: null, phase: 'speaking', token }
    this.line = line
    this.problem = null
    this.onChange()
    return this.speaker.say(line, this.settings.voice, this.settings.rate).finally(() => {
      if (this.current?.token === token) this.done()
    })
  }

  setVoices(voices: VoiceOption[]): void {
    this.voices = voices
    // A voice picked before the list left out the robotic ones goes back to the system voice.
    if (voices.length && this.settings.voice && !voices.some((v) => v.name === this.settings.voice)) {
      this.settings = { ...this.settings, voice: null }
      this.save(this.settings)
    }
    this.onChange()
  }

  setSettings(patch: unknown): void {
    const before = this.settings
    this.settings = parseVoiceSettings(patch, before)
    if (before.voice !== this.settings.voice && this.settings.voice && this.voices.length && !this.voices.some((v) => v.name === this.settings.voice)) this.settings = { ...this.settings, voice: before.voice }
    if (!this.settings.on) this.hush()
    if (this.settings.on && !before.on) this.problem = null
    this.save(this.settings)
    this.onChange()
  }

  /** Watch the snapshot for things to say. Called after each snapshot is built. */
  observe(sessions: readonly WatchedSession[], nudge: NudgeView | null): void {
    const { next, cues } = voiceCues(this.watch, sessions, nudge, this.settings.voiceFirst ? { ...this.settings, speakReplies: true } : this.settings)
    this.watch = next
    for (const cue of cues) this.enqueue(cue)
  }

  /** Say the sample line, whether or not voice is on. */
  test(): void {
    this.hush()
    const token = ++this.token
    this.current = { cue: null, phase: 'speaking', token }
    this.line = TEST_LINE
    this.onChange()
    void this.speaker.say(TEST_LINE, this.settings.voice, this.settings.rate).finally(() => {
      if (this.current?.token === token) this.done()
    })
  }

  /**
   * Read one reply aloud because the user asked, whether or not voice is on. It never
   * listens afterwards. Asking again for the same reply stops it.
   */
  read(sessionId: string, messageId: string, markdown: string): void {
    const again = this.reading?.messageId === messageId
    this.hush()
    if (again) return
    const line = spokenSummary(markdown, READ_ALOUD_MAX)
    if (!line) return
    const token = ++this.token
    this.current = { cue: null, phase: 'speaking', token }
    this.reading = { sessionId, messageId }
    this.line = line
    this.problem = null
    this.onChange()
    void this.speaker.say(line, this.settings.voice, this.settings.rate).finally(() => {
      if (this.current?.token === token) this.done()
    })
  }

  /** Stop talking and listening, and forget what was waiting to be said. */
  hush(): void {
    this.queue = []
    this.reading = null
    const c = this.current
    this.current = null
    this.token++
    if (c?.phase === 'speaking') this.speaker.stop()
    if (c?.phase === 'listening') this.listener.cancel()
    this.heard = ''
    this.level = 0
    if (c) this.onChange()
  }

  /** The user started push to talk: stop talking over them. */
  userTalking(): void {
    if (this.current?.phase === 'speaking') this.hush()
    else if (this.current?.phase === 'listening') {
      // The microphone went to push to talk; the answer will come that way instead.
      this.current = null
      this.token++
      this.onChange()
      this.next()
    }
  }

  /** Dictation events that belong to Klip's own listening. */
  onDictation(e: DictationEvent): void {
    const c = this.current
    if (!c || c.phase !== 'listening') return
    if (e.error) {
      this.problem = e.error
      this.done()
      return
    }
    if (e.final) {
      const cue = c.cue
      this.heard = e.text
      this.current = { ...c, phase: 'thinking' }
      this.onChange()
      if (cue) this.answer(cue, e.text)
      if (this.current?.token === c.token) this.done()
      return
    }
    this.heard = e.text
    this.level = e.level
    if (e.state === 'idle' && !e.text) return this.done()
    this.onChange()
  }

  // ---- queue -------------------------------------------------------------------------

  private enqueue(cue: Cue): void {
    if (cue.kind === 'resolved') {
      this.queue = this.queue.filter((q) => !(q.kind === 'approval' && q.approvalId === cue.approvalId))
      const c = this.current?.cue
      if (c?.kind === 'approval' && c.approvalId === cue.approvalId) this.interrupt()
      return
    }
    const c = this.current?.cue
    // Something more important cuts in. What it cut off stays readable in the chat.
    if (c && PRIORITY[cue.kind] < PRIORITY[c.kind]) this.interrupt()
    // A reply read aloud on request gives way to a question or a tip; a new reply waits for it.
    else if (this.reading && cue.kind !== 'reply' && this.settings.on) this.interrupt()
    const at = this.queue.findIndex((q) => PRIORITY[q.kind] > PRIORITY[cue.kind])
    this.queue.splice(at < 0 ? this.queue.length : at, 0, cue)
    // Only the newest reply per helper is worth saying.
    if (cue.kind === 'reply') this.queue = this.queue.filter((q) => q === cue || !(q.kind === 'reply' && q.sessionId === cue.sessionId))
    this.next()
  }

  private interrupt(): void {
    const c = this.current
    if (!c) return
    this.current = null
    this.reading = null
    this.token++
    if (c.phase === 'speaking') this.speaker.stop()
    if (c.phase === 'listening') this.listener.cancel()
    this.onChange()
  }

  private next(): void {
    if (this.current || !this.settings.on) return
    const cue = this.queue.shift()
    if (!cue) return
    if (cue.kind === 'approval' && !this.actions.approvalPending(cue.approvalId)) return this.next()
    if (cue.kind === 'nudge' && !this.actions.nudgeShown(cue.nudgeId)) return this.next()
    const token = ++this.token
    this.current = { cue, phase: 'speaking', token }
    this.line = cue.line
    this.heard = ''
    this.problem = null
    this.onChange()
    void this.speaker.say(cue.line, this.settings.voice, this.settings.rate).finally(() => {
      if (this.current?.token === token) this.afterSpeaking(cue, token)
    })
  }

  private afterSpeaking(cue: SpokenCue, token: number): void {
    const listens = this.settings.listenAfter || (this.settings.voiceFirst && cue.kind === 'reply')
    const wants = cue.kind === 'approval' ? cue.mayAnswer : cue.kind === 'nudge' ? this.settings.listenAfter && cue.choice !== null : listens
    if (!wants || this.listener.busy()) return this.done()
    this.current = { cue, phase: 'listening', token }
    this.level = 0
    this.onChange()
    this.listener.listen({ endpoint: true, waitS: cue.kind === 'approval' ? 10 : cue.kind === 'reply' && this.settings.voiceFirst ? FOLLOW_UP_WAIT_S : 6, maxS: cue.kind === 'reply' ? 30 : 12 })
  }

  private done(): void {
    this.current = null
    this.reading = null
    this.level = 0
    this.onChange()
    this.next()
  }

  // ---- answers -----------------------------------------------------------------------

  private answer(cue: SpokenCue, text: string): void {
    switch (cue.kind) {
      case 'approval': {
        // A clear yes or no only. Anything else leaves the card for a click.
        const a = parseAnswer(text, true)
        if (a.kind === 'stop') return this.hush()
        if ((a.kind === 'yes' || a.kind === 'no') && this.actions.approvalPending(cue.approvalId)) this.actions.approve(cue.approvalId, a.kind === 'yes')
        return
      }
      case 'nudge': {
        const a = parseAnswer(text)
        if (a.kind === 'stop') return this.hush()
        if (!this.actions.nudgeShown(cue.nudgeId)) return
        if (a.kind === 'no') return this.actions.dismissNudge(cue.nudgeId)
        if (a.kind === 'yes' && cue.choice !== null) {
          this.actions.chooseNudge(cue.nudgeId, cue.choice)
          // "Yes, file it in Receipts": the rest is the direction for the box the tip opens.
          const box = this.actions.nudgeDetails()
          if (box) this.actions.submitDetails(box.id, a.rest)
        }
        return
      }
      case 'reply': {
        const a = parseAnswer(text)
        if (a.kind === 'stop' || a.kind === 'none') return
        // A plain "no" to a statement means nothing more; to a question, it is the answer.
        if (a.kind === 'no' && !/\?\s*$/.test(cue.line)) return
        this.actions.send(cue.sessionId, text.trim())
        return
      }
    }
  }
}
