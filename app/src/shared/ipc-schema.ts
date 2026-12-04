/**
 * The shape of every call a renderer may make over IPC (tech rule: validate every message
 * that crosses a process boundary). Main checks the arguments against this table before a
 * handler runs; a call that doesn't fit is dropped whole, never partly applied. The
 * controller still checks the meaning of what it gets (does that ghost exist, is that a
 * real model); this layer only guarantees the types, sizes and finiteness. Pure.
 */

export type Kind = 'id' | 'text' | 'bool' | 'num' | 'obj' | 'ids'

export interface Arg {
  kind: Kind
  optional?: boolean
  nullable?: boolean
}

const id: Arg = { kind: 'id' }
const text: Arg = { kind: 'text' }
const bool: Arg = { kind: 'bool' }
const num: Arg = { kind: 'num' }
const obj: Arg = { kind: 'obj' }
const ids: Arg = { kind: 'ids' }
const opt = (a: Arg): Arg => ({ ...a, optional: true })
const orNull = (a: Arg): Arg => ({ ...a, nullable: true })

/** Messages main sends to renderers. Nothing arrives from a renderer on these. */
export const EVENT_CHANNELS = ['snapshot', 'panelShown', 'dictation', 'quickBarShown', 'habitDraft'] as const

/**
 * Arguments by channel name (the key of `CH` in `main/channels.ts`). A test fails if a
 * channel is missing here, so adding one means saying what it takes.
 */
export const IPC_ARGS: Readonly<Record<string, readonly Arg[]>> = {
  getSnapshot: [],
  setProactive: [obj],
  acceptPact: [],
  wipeProactive: [],
  getAboutMe: [],
  setAboutMe: [obj],
  forgetReactions: [opt(id)],
  chooseNudge: [id, num],
  dismissNudge: [id, id],
  submitNudgeDetails: [id, text],
  cancelNudgeDetails: [id],
  startFocus: [num],
  endFocus: [],
  saveRecipe: [obj],
  setRecipeEnabled: [id, bool],
  deleteRecipe: [id],
  resolveRecipeCard: [id, bool, bool],
  // A follow-up question (D82): the agent, the question, an option's index or null, and the user's own words.
  answerQuestion: [id, id, orNull(num), orNull(text)],
  installAgentHooks: [id],
  confirmAgentHooks: [id],
  removeAgentHooks: [id],
  sendPrompt: [id, text, opt(obj)],
  stop: [id],
  retryLast: [id],
  enableRemoteAndContinue: [id],
  openNote: [id, id, text],
  revealNote: [id, id, text],
  startPractice: [],
  skipPractice: [],
  clearQueued: [id],
  resolveApproval: [id, bool, opt(bool)],
  clearTaskAllowance: [id, text],
  selectBackend: [id],
  recheckSetup: [],
  getSetupLog: [],
  resetPermissions: [],
  openPermissionSettings: [id],
  acceptDisclosure: [],
  setApprovalMode: [id],
  equipCostume: [id, orNull(id)],
  equipHair: [id, orNull(id)],
  seenStyle: [],
  setPersonality: [id, obj],
  setGhostBackend: [id, orNull(id)],
  setGhostModel: [id, orNull(obj)],
  refreshModels: [id, opt(bool)],
  clearHistory: [id],
  listHistory: [obj],
  clearTaskHistory: [],
  renameGhost: [id, text],
  setGhostLook: [id, id],
  newChat: [id],
  hidePanel: [],
  setLab: [id, bool],
  setLookWhenVague: [bool],
  setOpenAtLogin: [bool],
  setUseSkills: [bool],
  setNotify: [bool, bool],
  setHideFromCapture: [bool],
  checkSkills: [],
  openChat: [id, id],
  deleteChat: [id, id],
  setGhostHidden: [id, bool],
  clearDoodles: [],
  removeMark: [id],
  markNext: [],
  setDoodleCalls: [bool],
  setGhostAsk: [id, orNull(id)],
  setGhostRole: [id, text],
  setGhostLookOnly: [id, bool],
  setGhostLocal: [id, bool],
  setDefaultLocal: [bool],
  enableRemoteControl: [id],
  stopAll: [],
  setPaused: [bool],
  refreshUsage: [opt(id)],
  setAllHidden: [bool],
  setPeekEdge: [id],
  setRemoteNoticeSeen: [bool],
  refreshLocalModels: [],
  setLocalRoute: [id, id],
  setLocalModel: [orNull(text)],
  installLocalModel: [text],
  cancelLocalInstall: [],
  prepareLocalModel: [text],
  openOllama: [id],
  createGhost: [opt(id)],
  closeGhost: [id],
  selectGhost: [id],
  reorderGhosts: [ids],
  openGhost: [id],
  overlayInteractive: [bool],
  dockGhosts: [num, num],
  startDictation: [opt(obj)],
  stopDictation: [],
  cancelDictation: [],
  setVoice: [obj],
  testVoice: [],
  hushVoice: [],
  approveRoutineFile: [id, text, orNull(bool)],
  setRoutineFileEnabled: [id, bool],
  newRoutineFile: [id],
  readRoutineFile: [id],
  saveRoutineFile: [orNull(id), text, id],
  reloadRoutineFiles: [],
  openRoutinesFolder: [],
  openRoutineFile: [id],
  deleteRoutineFile: [id],
  revealRoutineFile: [id],
  runRoutineFile: [id, text],
  reloadActionFiles: [],
  readActionFile: [id],
  saveActionFile: [orNull(id), text],
  approveActionFile: [id, text],
  deleteActionFile: [id],
  runActionFile: [id, opt(obj), opt(id)],
  openActionsFolder: [],
  scheduleActionFile: [id, id],
  // Habit memory (D68): panel only, checked again in main.
  habitsState: [],
  setHabitsOn: [bool, opt(bool)],
  forgetEverything: [],
  forgetTheForgotten: [],
  readHabits: [],
  saveHabits: [text],
  openHabitsFolder: [],
  answerOffer: [id, id],
  writeRoutineForMe: [id],
  routineLastRun: [id],
  addMcpServer: [obj],
  updateMcpServer: [id, obj],
  removeMcpServer: [id],
  setMcpServerEnabled: [id, bool],
  setMcpServerRule: [id, id],
  setMcpToolRule: [id, id, orNull(id)],
  listMcpTools: [id],
  scanMcpImports: [],
  addMcpImport: [id],
  dismissMcpImports: [],
  readAloud: [id, id],
  hideQuickBar: [],
  resizeQuickBar: [num],
  openPanel: [opt(orNull(id))],
}

const MAX_ID = 128
const MAX_TEXT = 20_000
const MAX_IDS = 16

function fits(kind: Kind, v: unknown): boolean {
  switch (kind) {
    case 'id':
      return typeof v === 'string' && v.length > 0 && v.length <= MAX_ID
    case 'text':
      return typeof v === 'string' && v.length <= MAX_TEXT
    case 'bool':
      return typeof v === 'boolean'
    case 'num':
      return typeof v === 'number' && Number.isFinite(v)
    case 'obj':
      return typeof v === 'object' && v !== null && !Array.isArray(v)
    case 'ids':
      return Array.isArray(v) && v.length <= MAX_IDS && v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= MAX_ID)
  }
}

/** Whether `args` are what channel `name` takes. An unknown channel never fits. */
export function argsFit(name: string, args: readonly unknown[]): boolean {
  if (!Object.prototype.hasOwnProperty.call(IPC_ARGS, name)) return false
  const spec = IPC_ARGS[name]!
  if (args.length > spec.length) return false
  return spec.every((a, i) => {
    const v = args[i]
    if (v === undefined) return a.optional === true
    if (v === null) return a.nullable === true || a.optional === true
    return fits(a.kind, v)
  })
}
