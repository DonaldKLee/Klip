/**
 * Each agent's own settings: name, colour, whether it shows on the desktop, how it asks, its
 * role, Remote control, outfit, AI app, local model, model and personality. Every one checks
 * its input, changes the agent's record, saves the roster and tells the windows. Moved out of
 * the controller as it was; the controller still owns the agents and passes them in.
 */

import { costume, hairstyle, type ItemId } from '@shared/achievements'
import type { BackendId, BackendInfo } from '@shared/ipc'
import { changeLook, isLook, validateName, type RememberedLooks } from '@shared/ghosts'
import { localAgentFor } from '@shared/local-models'
import { parseModelChoice } from '@shared/models'
import { isHelperAsk } from '@shared/policy'
import { parseRole } from '@shared/templates'
import { parsePersonality } from '@shared/traits'
import type { Session } from './session'

export interface RosterDeps {
  sessions: ReadonlyMap<string, Session>
  /** Remembered looks per name, so an agent that comes back keeps its colour. */
  looks(): RememberedLooks
  setLooks(looks: RememberedLooks): void
  /** Costumes and hairstyles unlocked so far. */
  owned(): readonly ItemId[]
  backends(): readonly BackendInfo[]
  save(): void
  emit(): void
}

export class Roster {
  constructor(private readonly d: RosterDeps) {}

  rename(sessionId: unknown, raw: unknown): { ok: true } | { ok: false; error: string } {
    const s = typeof sessionId === 'string' ? this.d.sessions.get(sessionId) : undefined
    if (!s || typeof raw !== 'string') return { ok: false, error: 'That agent is gone.' }
    const result = validateName(raw, s.record.look, this.d.looks(), s.record.primary === true)
    if (!result.ok) return result
    if (result.name !== s.record.name) {
      s.renamedFrom = s.renamedFrom ?? s.record.name
      s.record = { ...s.record, name: result.name }
      this.d.save()
      this.d.emit()
    }
    return { ok: true }
  }

  /** A helper's color. It keeps its name and outfit; colors stay one per open helper. */
  setLook(sessionId: unknown, look: unknown): { ok: true } | { ok: false; error: string } {
    const s = typeof sessionId === 'string' ? this.d.sessions.get(sessionId) : undefined
    if (!s || !isLook(look)) return { ok: false, error: 'That agent is gone.' }
    if (look === s.record.look) return { ok: true }
    const holder = [...this.d.sessions.values()].find((o) => o.record.look === look)
    if (holder) return { ok: false, error: `${holder.record.name} already has that color.` }
    this.d.setLooks(changeLook(this.d.looks(), s.record.look, look))
    s.record = { ...s.record, look }
    this.d.save()
    this.d.emit()
    return { ok: true }
  }

  setHidden(sessionId: unknown, hidden: unknown): void {
    const s = typeof sessionId === 'string' ? this.d.sessions.get(sessionId) : undefined
    if (!s || typeof hidden !== 'boolean') return
    s.record = { ...s.record, hidden }
    this.d.save()
    this.d.emit()
  }

  /** A helper's own approval setting; null follows Settings. Takes effect from the next action. */
  setAsk(sessionId: unknown, ask: unknown): void {
    const s = typeof sessionId === 'string' ? this.d.sessions.get(sessionId) : undefined
    if (!s || (ask !== null && !isHelperAsk(ask))) return
    s.record = { ...s.record, ask }
    this.d.save()
    this.d.emit()
  }

  setRole(sessionId: unknown, role: unknown): void {
    const s = typeof sessionId === 'string' ? this.d.sessions.get(sessionId) : undefined
    if (!s || typeof role !== 'string') return
    s.record = { ...s.record, role: parseRole(role) }
    this.d.save()
    this.d.emit()
  }

  setLookOnly(sessionId: unknown, lookOnly: unknown): void {
    const s = typeof sessionId === 'string' ? this.d.sessions.get(sessionId) : undefined
    if (!s || typeof lookOnly !== 'boolean') return
    s.record = { ...s.record, lookOnly }
    this.d.save()
    this.d.emit()
  }

  equipCostume(sessionId: unknown, id: unknown): void {
    const s = typeof sessionId === 'string' ? this.d.sessions.get(sessionId) : undefined
    const c = costume(id)
    if (!s || (id !== null && !(c && this.d.owned().includes(c.id)))) return
    s.record = { ...s.record, costume: c?.id ?? null }
    this.d.save()
    this.d.emit()
  }

  equipHair(sessionId: unknown, id: unknown): void {
    const s = typeof sessionId === 'string' ? this.d.sessions.get(sessionId) : undefined
    const h = hairstyle(id)
    if (!s || (id !== null && !(h && this.d.owned().includes(h.id)))) return
    s.record = { ...s.record, hair: h?.id ?? null }
    this.d.save()
    this.d.emit()
  }

  /** A ghost's own agent CLI, or null to use the default from Settings. */
  setBackend(sessionId: unknown, id: unknown): void {
    const s = typeof sessionId === 'string' ? this.d.sessions.get(sessionId) : undefined
    if (!s || s.task || (id !== null && id !== 'kiro' && id !== 'claude' && id !== 'codex')) return
    s.record = { ...s.record, backend: id as BackendId | null, local: false }
    this.d.save()
    this.d.emit()
  }

  /** Local on: the agent runs through a CLI that can point at Ollama, and every task stays on this Mac (D71). */
  setLocal(sessionId: unknown, on: unknown): { ok: true } | { ok: false; error: string } {
    const s = typeof sessionId === 'string' ? this.d.sessions.get(sessionId) : undefined
    if (!s || typeof on !== 'boolean') return { ok: false, error: 'Unknown agent.' }
    if (s.task) return { ok: false, error: `You can switch once ${s.name} finishes.` }
    if (!on) {
      s.record = { ...s.record, local: false }
    } else {
      const via = localAgentFor(this.d.backends())
      if (via !== 'claude' && via !== 'codex') return { ok: false, error: 'Local needs Claude Code or Codex installed. Klip uses it to talk to the model on this Mac.' }
      s.record = { ...s.record, backend: via, local: true, model: null }
    }
    this.d.save()
    this.d.emit()
    return { ok: true }
  }

  /** A model from the CLI's own list, or null for the CLI's default. Applies from the next turn. */
  setModel(sessionId: unknown, raw: unknown): void {
    const s = typeof sessionId === 'string' ? this.d.sessions.get(sessionId) : undefined
    if (!s) return
    const choice = raw === null ? null : parseModelChoice(raw)
    if (raw !== null && !choice) return
    s.record = { ...s.record, model: choice }
    this.d.save()
    this.d.emit()
  }

  setPersonality(sessionId: unknown, raw: unknown): void {
    const s = typeof sessionId === 'string' ? this.d.sessions.get(sessionId) : undefined
    if (!s) return
    s.record = { ...s.record, personality: parsePersonality(raw) }
    this.d.save()
    this.d.emit()
  }
}
