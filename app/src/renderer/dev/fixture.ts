/**
 * A complete, valid `AppSnapshot` for development previews and component tests. It is typed
 * against the real snapshot, so a new required field breaks the build here, not at run time.
 */
import { NO_PROGRESS } from '@shared/achievements'
import { INITIAL_GHOST } from '@shared/ghost-state'
import type { AppSnapshot, ChatMessage, SessionView } from '@shared/ipc'
import { NO_LOCAL, DEFAULT_ROUTES } from '@shared/local-models'
import { DEFAULT_PROACTIVE } from '@shared/nudge'
import { GENERAL } from '@shared/traits'
import { DEFAULT_VOICE } from '@shared/voice'

const NOW = Date.now()

export function session(over: Partial<SessionView> = {}): SessionView {
  return {
    id: 'g1',
    name: 'Klip',
    look: 'mist',
    costume: null,
    hair: null,
    personality: GENERAL,
    model: null,
    backend: 'kiro',
    template: null,
    role: '',
    ask: null,
    mode: 'ask_risky',
    lookOnly: false,
    primary: true,
    local: false,
    idleSince: NOW - 5000,
    ghost: { ...INITIAL_GHOST, status: 'idle', message: 'Ready' },
    messages: [],
    chatId: 'c1',
    chats: [{ id: 'c1', title: '', updatedAt: NOW }],
    approval: null,
    question: null,
    taskRunning: false,
    hasDesktop: false,
    unread: false,
    queued: [],
    steps: [],
    stepsMore: false,
    plan: null,
    home: { x: 0, y: 0 },
    hidden: false,
    crewRole: null,
    crewLead: null,
    taskAllowed: [],
    ...over,
  } as SessionView
}

export function message(role: ChatMessage['role'], text: string, over: Partial<ChatMessage> = {}): ChatMessage {
  return { id: `m${Math.random().toString(36).slice(2, 8)}`, role, text, at: NOW, ...over }
}

export function snapshot(over: Partial<AppSnapshot> = {}): AppSnapshot {
  const base: AppSnapshot = {
    doodle: null,
    doodleCalls: false,
    sessions: [session()],
    selectedId: 'g1',
    chatOpenFor: null,
    desktopHolderId: null,
    paused: false,
    onBattery: false,
    setup: {
      checking: false,
      backends: [
        { id: 'kiro', name: 'Kiro CLI', installed: true, problem: null },
        { id: 'claude', name: 'Claude Code', installed: false, problem: null },
        { id: 'codex', name: 'Codex CLI', installed: false, problem: null },
      ],
      selected: 'kiro',
      permissions: { accessibility: true, screenRecording: true },
      ghostHandsProblem: null,
      ghostHandsProgress: null,
      ghostHandsCause: null,
      disclosureAccepted: true,
      practice: null,
    },
    wardrobe: { owned: [], progress: NO_PROGRESS, fresh: null },
    approvalMode: 'ask_risky',
    maxGhosts: 5,
    displays: [{ x: 0, y: 0, width: 1440, height: 900 }],
    allHidden: false,
    peekEdge: 'bottom',
    remoteNoticeSeen: true,
    local: { available: NO_LOCAL, routes: DEFAULT_ROUTES, model: null, install: null, checkedAt: null, isDefault: false },
    crew: [],
    shortcuts: { quickBar: 'Alt+Space', dictate: null, panel: null, hideAll: null, stopAll: null, pause: null, pauseAgents: null },
    proactive: {
      settings: DEFAULT_PROACTIVE,
      state: 'unknown',
      lastSampleAt: null,
      heldBack: null,
      nudge: null,
      cue: null,
      recent: [],
      learned: [],
      dailyCap: 3,
      capDrop: 0,
      mood: null,
      recipes: [],
      timer: null,
      offRecord: {},
      offRecordAvailable: true,
      cards: [],
      hooks: { claude: 'absent', codex: 'absent' },
      agentsWorking: 0,
      lastWipe: null,
      problem: null,
      sensing: false,
      shownToday: 0,
      details: null,
      focus: null,
      routineFiles: [],
      routineFilesDir: null,
    },
    actions: { files: [], dir: null, agents: [] },
    ambient: { allowed: true, level: 'occasionally' },
    abortMs: [],
    labs: { crew: false },
    lookWhenVague: true,
    notify: { sound: true, banner: true },
    hideFromCapture: true,
    voice: { settings: DEFAULT_VOICE, state: 'idle', sessionId: null, line: null, heard: '', level: 0, voices: [], problem: null, hey: { on: false, phase: 'off', problem: null }, reading: null },
    login: { on: false, approval: false },
    skills: { on: false, byAgent: {} },
    models: {},
    usage: {},
    usageSpend: {},
    connections: { servers: [], imports: [], agents: { kiro: 'gated', claude: 'gated', codex: 'gated' }, listing: null },
  }
  return { ...base, ...over }
}

export { DEFAULT_PROACTIVE }
