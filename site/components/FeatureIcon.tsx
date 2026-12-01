/** Line icons for the feature grid: 24 x 24, 2px round strokes, in currentColor. */

export type IconId = 'hand' | 'ask' | 'esc' | 'mark' | 'notice' | 'read' | 'voice' | 'routine' | 'agent' | 'local' | 'receipt' | 'crew'

const PATHS: Record<IconId, string> = {
  // A pointer clicking
  hand: 'M5 3.5v13.2l3.6-3.4 2.5 5.6 2.4-1.1-2.5-5.5h5.1zM17 4l1.5-1.5M19 7.5h2M15 2v2',
  // A speech bubble with a question
  ask: 'M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5zM10 8a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9v.4M12 13.2v.1',
  // The Esc key
  esc: 'M3.5 7A2.5 2.5 0 0 1 6 4.5h12A2.5 2.5 0 0 1 20.5 7v10a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 17zM10 9.5H7.5v5H10M7.5 12h2M16.5 9.5h-2a1 1 0 0 0 0 2.5h.5a1 1 0 0 1 0 2.5h-2.2',
  // A circle with an arrow pointing at it
  mark: 'M14 13.5a4.5 4.5 0 1 0 0-.01M3 3l6.2 6.2M3 7.5V3h4.5',
  // Eyes
  notice: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  // A page with lines
  read: 'M6 2.5h8l4.5 4.5v12.5A2 2 0 0 1 16.5 21.5h-10.5A2 2 0 0 1 4 19.5v-15A2 2 0 0 1 6 2.5zM13.5 2.5V7.5h5M8 12h8M8 15.5h8M8 19h5',
  // A microphone
  voice: 'M12 2.5a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0v-6a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v4M8.5 21.5h7',
  // A looping arrow
  routine: 'M4 12a8 8 0 0 1 13.7-5.6L20 8.7M20 4v4.7h-4.7M20 12a8 8 0 0 1-13.7 5.6L4 15.3M4 20v-4.7h4.7',
  // A plug
  agent: 'M9 2.5v5M15 2.5v5M6.5 7.5h11V11a5.5 5.5 0 0 1-11 0zM12 16.5v5',
  // A laptop with a lock
  local: 'M5 5.5A1.5 1.5 0 0 1 6.5 4h11A1.5 1.5 0 0 1 19 5.5V15H5zM2.5 15h19l-1 3.5h-17zM10 10.5h4v2.5h-4zM10.8 10.5V9.3a1.2 1.2 0 0 1 2.4 0v1.2',
  // A receipt with a check
  receipt: 'M5.5 2.5h13v19l-2.2-1.6-2.1 1.6-2.2-1.6-2.2 1.6-2.1-1.6-2.2 1.6zM9 11.5l2 2 4-4.5',
  // Three heads
  crew: 'M12 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM6 13.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5zM18 13.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5zM6.5 20a5.5 5.5 0 0 1 11 0M1.5 19a4.5 4.5 0 0 1 4.5-4M22.5 19a4.5 4.5 0 0 0-4.5-4',
}

export function FeatureIcon({ id }: { id: IconId }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" className="ficon">
      <path d={PATHS[id]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
