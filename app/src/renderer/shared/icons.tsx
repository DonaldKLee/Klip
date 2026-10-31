/** A small authored icon set: 24 x 24 grid, 1.75 stroke, round caps and joins. */

const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
}

export const SendIcon = () => (
  <svg {...base}>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </svg>
)

export const StopIcon = () => (
  <svg {...base}>
    <rect x="7" y="7" width="10" height="10" rx="2" />
  </svg>
)

export const RefreshIcon = () => (
  <svg {...base}>
    <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4" />
  </svg>
)

export const ExternalIcon = () => (
  <svg {...base}>
    <path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" />
  </svg>
)

export const LockIcon = () => (
  <svg {...base}>
    <rect x="5.5" y="10.5" width="13" height="9" rx="2" />
    <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
  </svg>
)

export const CheckIcon = () => (
  <svg {...base}>
    <path d="M5.5 12.5l4 4 9-9" />
  </svg>
)

export const ShieldIcon = () => (
  <svg {...base}>
    <path d="M12 3.5l6.5 2.5v5.5c0 4-2.8 7.4-6.5 8.5-3.7-1.1-6.5-4.5-6.5-8.5V6z" />
  </svg>
)

export const ShieldCheckIcon = () => (
  <svg {...base}>
    <path d="M12 3.5l6.5 2.5v5.5c0 4-2.8 7.4-6.5 8.5-3.7-1.1-6.5-4.5-6.5-8.5V6z" />
    <path d="M9 12l2 2 4-4" />
  </svg>
)

export const BoltIcon = () => (
  <svg {...base}>
    <path d="M13 3.5L6 13h5.5l-1 7.5L18 11h-5.5z" />
  </svg>
)

export const ChevronIcon = () => (
  <svg {...base}>
    <path d="M8 10l4 4 4-4" />
  </svg>
)

export const CursorIcon = () => (
  <svg {...base}>
    <path d="M6 4l12 6.5-5.2 1.6L10.5 17z" />
  </svg>
)

export const PlusIcon = () => (
  <svg {...base}>
    <path d="M12 5.5v13M5.5 12h13" />
  </svg>
)

export const CloseIcon = () => (
  <svg {...base}>
    <path d="M7 7l10 10M17 7L7 17" />
  </svg>
)

/** Filled, for the ghosts' heart emote. */
export const HeartIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" fill="currentColor" />
  </svg>
)

export const CopyIcon = () => (
  <svg {...base}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
  </svg>
)
