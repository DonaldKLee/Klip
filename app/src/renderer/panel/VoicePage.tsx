/** Settings → Voice: talk with Klip and hear it answer (docs/14-voice-conversation.md). */

import type { AppSnapshot } from '@shared/ipc'
import { onlyCompactVoices, type VoiceSettings } from '@shared/voice'
import { formatAccelerator } from '../shared/describe'

export function VoicePage({ snap }: { snap: AppSnapshot }) {
  const v = snap.voice
  const s = v.settings
  const set = (patch: Partial<VoiceSettings>) => void window.kirogo.setVoice(patch)
  const talkKey = snap.shortcuts.dictate ? formatAccelerator(snap.shortcuts.dictate) : null
  return (
    <>
      <ul className="ilist">
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Talk with Klip</span>
              <span className="irow__help">
                Klip says when an agent finishes, needs your OK or has a tip, then listens a few seconds for your answer. Say “yes”, “no”, “yes, file it in Receipts”, or ask for something new.
                {talkKey ? ` Press ${talkKey} to talk any time.` : ''}
              </span>
            </span>
            <input type="checkbox" role="switch" checked={s.on} onChange={(e) => set({ on: e.target.checked })} />
          </label>
        </li>
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Hey Klip</span>
              <span className="irow__help">
                Say “Hey Klip, how do I solve this?” and Klip picks what to use: it looks at your screen for questions about it, watches for “watch my screen”, or just answers. It never turns on Remote control by itself. While this is on the microphone is open and a small badge shows it; speech that doesn’t start with “Hey Klip” is thrown away on the spot.
              </span>
            </span>
            <input type="checkbox" role="switch" disabled={!s.on} checked={s.hey} onChange={(e) => set({ hey: e.target.checked })} />
          </label>
        </li>
        {(v.problem || v.hey.problem) && (
          <li className="irow">
            <span className="irow__text">
              <span className="irow__label">Voice can’t listen</span>
              <span className="irow__help" role="alert">
                {v.problem ?? v.hey.problem}
              </span>
            </span>
          </li>
        )}
      </ul>

      <h3 className="ihead ihead--section">What Klip says</h3>
      <ul className="ilist" aria-disabled={!s.on}>
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Read replies aloud</span>
              <span className="irow__help">A sentence or two when a task ends. Code and links stay in the chat.</span>
            </span>
            <input type="checkbox" role="switch" disabled={!s.on} checked={s.speakReplies} onChange={(e) => set({ speakReplies: e.target.checked })} />
          </label>
        </li>
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Listen for my answer</span>
              <span className="irow__help">After Klip speaks, the microphone stays on for about 6 seconds, then turns off by itself. A pill on screen shows whenever it’s listening.</span>
            </span>
            <input type="checkbox" role="switch" disabled={!s.on} checked={s.listenAfter} onChange={(e) => set({ listenAfter: e.target.checked })} />
          </label>
        </li>
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Answer approvals by voice</span>
              <span className="irow__help">A clear “yes” or “no” answers the card, the same as clicking it. Anything unclear leaves the card for you to click. Password-field and terminal checks always need a click.</span>
            </span>
            <input type="checkbox" role="switch" disabled={!s.on} checked={s.approveByVoice} onChange={(e) => set({ approveByVoice: e.target.checked })} />
          </label>
        </li>
        <li className="irow">
          <span className="irow__label">Voice</span>
          <select className="select" disabled={!s.on} value={s.voice && v.voices.some((o) => o.name === s.voice) ? s.voice : ''} onChange={(e) => set({ voice: e.target.value || null })} aria-label="Voice">
            <option value="">System voice</option>
            {v.voices.map((o) => (
              <option key={o.name} value={o.name}>
                {o.name} ({o.lang.replace('_', '-')})
              </option>
            ))}
          </select>
        </li>
        <li className="irow">
          <label className="irow__label" htmlFor="voice-rate">
            Speed
          </label>
          <input id="voice-rate" type="range" min={140} max={280} step={5} disabled={!s.on} value={s.rate} onChange={(e) => set({ rate: Number(e.target.value) })} aria-valuetext={`${s.rate} words a minute`} />
          <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.testVoice()}>
            Try it
          </button>
        </li>
      </ul>
      {onlyCompactVoices(v.voices) ? (
        <p className="irow__help" role="note">
          This Mac only has the small built-in voices, which sound a bit robotic. For a natural voice, open System Settings, Accessibility, Spoken Content, click the info button next to System voice, and download a Premium or Enhanced English voice (Ava, Zoe or Evan are good). It shows up here afterwards.
        </p>
      ) : (
        <p className="irow__help">More voices: System Settings, Accessibility, Spoken Content, the info button next to System voice.</p>
      )}
      <p className="irow__help">The first time you talk, Klip downloads a small speech model (about 140 MB). After that it works offline.</p>
    </>
  )
}
