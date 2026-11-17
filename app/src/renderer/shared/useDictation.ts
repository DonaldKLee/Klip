import { useCallback, useEffect, useRef, useState } from 'react'
import type { DictationEvent } from '@shared/ipc'

const IDLE: DictationEvent = { state: 'idle', text: '', level: 0, final: false, error: null }

/**
 * Microphone dictation for one text box. Every window hears every dictation event, so a
 * window only follows the ones it started. `onFinal` gets the finished transcript.
 */
export function useDictation(onFinal: (text: string) => void) {
  const [event, setEvent] = useState<DictationEvent>(IDLE)
  const mine = useRef(false)
  const finalRef = useRef(onFinal)
  finalRef.current = onFinal

  useEffect(
    () =>
      window.kirogo.onDictation((e) => {
        if (!mine.current) return
        setEvent(e)
        if (e.final || e.error || (e.state === 'idle' && !e.text)) mine.current = false
        if (e.final) finalRef.current(e.text)
      }),
    [],
  )

  const start = useCallback((options?: { silence?: boolean }) => {
    mine.current = true
    setEvent({ ...IDLE, state: 'starting' })
    void window.kirogo.startDictation(options)
  }, [])
  const stop = useCallback(() => void window.kirogo.stopDictation(), [])
  const cancel = useCallback(() => {
    if (!mine.current) return
    mine.current = false
    setEvent(IDLE)
    void window.kirogo.cancelDictation()
  }, [])
  const clearError = useCallback(() => setEvent((e) => (e.error ? IDLE : e)), [])

  const listening = mine.current && (event.state === 'starting' || event.state === 'listening' || event.state === 'finishing')
  return { event, listening, start, stop, cancel, clearError }
}

/** The draft with the live transcript appended, while dictating. */
export function withTranscript(base: string, spoken: string): string {
  if (!spoken) return base
  if (!base.trim()) return spoken
  return `${base.replace(/\s+$/, '')} ${spoken}`
}
