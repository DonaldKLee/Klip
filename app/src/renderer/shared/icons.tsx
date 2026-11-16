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

export const PauseIcon = () => (
  <svg {...base}>
    <path d="M9 6v12M15 6v12" />
  </svg>
)

export const PlayIcon = () => (
  <svg {...base}>
    <path d="M8 5.5v13l10-6.5z" />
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

/** Break this down: a plan, as in a blueprint. */
export const BlueprintIcon = () => (
  <svg {...base}>
    <rect x="4" y="4.5" width="16" height="15" rx="2" />
    <path d="M4 9.5h16M9.5 9.5v10M13 13.5h4M13 16.5h2.5" />
  </svg>
)

/** Read aloud / Klip is talking. */
export const SpeakerIcon = () => (
  <svg {...base}>
    <path d="M4 9.5h3l4.5-4v13l-4.5-4H4z" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </svg>
)

/** Study: watching for a while. */
export const TimerIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="13.5" r="7" />
    <path d="M12 10v3.5l2.5 1.5M10 3.5h4" />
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

export const CopyIcon = () => (
  <svg {...base}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
  </svg>
)

export const MicIcon = () => (
  <svg {...base}>
    <rect x="9" y="3.5" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" />
  </svg>
)

/** Glance: look at the screen. */
export const EyeIcon = () => (
  <svg {...base}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
)

/** Crew: one lead, two helpers. */
export const CrewIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="7.5" r="3" />
    <path d="M6.5 19.5a5.5 5.5 0 0 1 11 0" />
    <circle cx="4.5" cy="11" r="2" />
    <circle cx="19.5" cy="11" r="2" />
  </svg>
)

export const ListIcon = () => (
  <svg {...base}>
    <path d="M9 6.5h10.5M9 12h10.5M9 17.5h10.5" />
    <circle cx="4.75" cy="6.5" r="0.75" fill="currentColor" />
    <circle cx="4.75" cy="12" r="0.75" fill="currentColor" />
    <circle cx="4.75" cy="17.5" r="0.75" fill="currentColor" />
  </svg>
)

/** Wardrobe: a coat hanger. */
export const HangerIcon = () => (
  <svg {...base}>
    <path d="M12 9.5V8.2a2.2 2.2 0 1 0-2.2-2.2" />
    <path d="M12 9.5l8.6 6.3a1.5 1.5 0 0 1-.9 2.7H4.3a1.5 1.5 0 0 1-.9-2.7z" />
  </svg>
)

export const GearIcon = () => (
  <svg {...base}>
    <path d="M9.81 4.93 L10.38 2.54 L13.62 2.54 L14.19 4.93 L15.45 5.45 L17.54 4.16 L19.84 6.46 L18.55 8.55 L19.07 9.81 L21.46 10.38 L21.46 13.62 L19.07 14.19 L18.55 15.45 L19.84 17.54 L17.54 19.84 L15.45 18.55 L14.19 19.07 L13.62 21.46 L10.38 21.46 L9.81 19.07 L8.55 18.55 L6.46 19.84 L4.16 17.54 L5.45 15.45 L4.93 14.19 L2.54 13.62 L2.54 10.38 L4.93 9.81 L5.45 8.55 L4.16 6.46 L6.46 4.16 L8.55 5.45 Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
)

export const BackIcon = () => (
  <svg {...base}>
    <path d="M14.5 6l-6 6 6 6" />
  </svg>
)

/** Open in the full panel. */
export const ExpandIcon = () => (
  <svg {...base}>
    <path d="M14 4.5h5.5V10M10 19.5H4.5V14M19.5 4.5l-6 6M4.5 19.5l6-6" />
  </svg>
)

/** Ghosts hidden from the desktop. */
export const EyeOffIcon = () => (
  <svg {...base}>
    <path d="M9.9 5.7A9.8 9.8 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-2.6 3.4M6.3 7.2C3.9 8.9 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1M3.5 3.5l17 17" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </svg>
)

export const PencilIcon = () => (
  <svg {...base}>
    <path d="M14.5 5.5l4 4M4.5 19.5l1-4.5L15.8 4.7a1.4 1.4 0 0 1 2 0l1.5 1.5a1.4 1.4 0 0 1 0 2L9 18.5z" />
  </svg>
)

/** Personality: a four-point sparkle. */
export const SparkleIcon = () => (
  <svg {...base}>
    <path d="M12 3.5c.6 4.4 2.1 5.9 6.5 6.5-4.4.6-5.9 2.1-6.5 6.5-.6-4.4-2.1-5.9-6.5-6.5 4.4-.6 5.9-2.1 6.5-6.5zM18.5 15.5c.3 1.9.9 2.5 2.5 2.8-1.6.3-2.2.9-2.5 2.7-.3-1.8-.9-2.4-2.5-2.7 1.6-.3 2.2-.9 2.5-2.8z" />
  </svg>
)

/** Tokens, the wardrobe's currency. */
export const TokenIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5v9M9 10l3-2.5 3 2.5M9 14l3 2.5 3-2.5" />
  </svg>
)

/** A page with a pencil: start a new chat. */
export const ComposeIcon = () => (
  <svg {...base}>
    <path d="M11 5H7a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
    <path d="M17.5 4.5a1.8 1.8 0 0 1 2.5 2.5L13 14l-3.2.7.7-3.2z" />
  </svg>
)

export const TrashIcon = () => (
  <svg {...base}>
    <path d="M5 7h14M10 7V5h4v2M7 7l.8 11.2A1.5 1.5 0 0 0 9.3 19.5h5.4a1.5 1.5 0 0 0 1.5-1.3L17 7" />
  </svg>
)

/** Attach a file. */
export const PaperclipIcon = () => (
  <svg {...base}>
    <path d="M20.5 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" />
  </svg>
)

/** A document. */
export const FileIcon = () => (
  <svg {...base}>
    <path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z" />
    <path d="M14 3.5V8h4.5" />
  </svg>
)

/** Helping hand: an open palm. */
export const HandIcon = () => (
  <svg {...base}>
    <path d="M8 12.5V6.2a1.4 1.4 0 0 1 2.8 0v4.3M10.8 10.5V4.7a1.4 1.4 0 0 1 2.8 0v5.8M13.6 10.5V5.9a1.4 1.4 0 0 1 2.8 0v6.3M16.4 8.8a1.4 1.4 0 0 1 2.8 0v4.7a6.5 6.5 0 0 1-6.5 6.5h-.4a6 6 0 0 1-4.4-1.9l-3-3.3a1.5 1.5 0 0 1 2.1-2.1L8 14.5" />
  </svg>
)

/** Focus: a target. */
export const TargetIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="0.8" />
  </svg>
)

/** Health: a heart. */
export const HeartIcon = () => (
  <svg {...base}>
    <path d="M12 19.5S4.5 15 4.5 9.6A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7.5 1.6C19.5 15 12 19.5 12 19.5z" />
  </svg>
)

/** Shortcut tips: a keyboard key. */
export const KeyIcon = () => (
  <svg {...base}>
    <rect x="4.5" y="4.5" width="15" height="15" rx="3.5" />
    <path d="M9.5 9.5h5M12 9.5v6" />
  </svg>
)

/** Productivity: a check in a circle. */
export const CircleCheckIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M8.3 12.4l2.6 2.6 4.8-5.2" />
  </svg>
)

export const ChatIcon = () => (
  <svg {...base}>
    <path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6a2.5 2.5 0 0 1-2.5 2.5H11l-4 3.5V15h-.5A2.5 2.5 0 0 1 4 12.5z" transform="translate(.5 .5)" />
  </svg>
)

export const InfoIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5M12 8v.1" />
  </svg>
)

export const ClockIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
)

export const WarnIcon = () => (
  <svg {...base}>
    <path d="M12 4.5l8.5 14.5h-17z" />
    <path d="M12 10v4M12 16.8v.1" />
  </svg>
)

export const ClipboardIcon = () => (
  <svg {...base}>
    <rect x="6" y="5" width="12" height="15" rx="2" />
    <path d="M9.5 5V4h5v1M9.5 11h5M9.5 14.5h3" />
  </svg>
)

/** Actions: a saved page of instructions you run with one click. */
export const ActionsIcon = () => (
  <svg {...base}>
    <path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z" />
    <path d="M14 3.5V8h4.5" />
    <path d="M10.5 11.5v5l4-2.5z" />
  </svg>
)

/** Connections: a plug, for the user's own MCP servers. */
export const PlugIcon = () => (
  <svg {...base}>
    <path d="M9 3.5v4M15 3.5v4" />
    <path d="M6.5 7.5h11v3a5.5 5.5 0 0 1-11 0z" />
    <path d="M12 16v4.5" />
  </svg>
)

export const ChipIcon = () => (
  <svg {...base}>
    <rect x="7" y="7" width="10" height="10" rx="2" />
    <path d="M10 3.5v3.5M14 3.5v3.5M10 17v3.5M14 17v3.5M3.5 10h3.5M3.5 14h3.5M17 10h3.5M17 14h3.5" />
  </svg>
)
