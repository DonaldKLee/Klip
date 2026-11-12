/**
 * Off-the-record chats (docs/10-proactive-mode-lld.md, section 8.7): what a tapped nudge
 * choice asks a helper. One per helper, created on the first tap after a wipe, with its
 * own backend instance (so nothing carries over to or from the helper's normal chat), its
 * own temporary folder, and messages kept in memory only. The agent CLI runs with its
 * "don't save" flag (`ephemeralArgs`); a CLI without one gets no thinking choices.
 */

import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { BackendId, ChatMessage } from '@shared/ipc'
import { ephemeralArgs, type Backend } from '../backends/types'

interface Entry {
  agent: BackendId
  backend: Backend
  dir: string
  messages: ChatMessage[]
}

const MAX_MESSAGES = 100

export class OffRecordChats {
  private entries = new Map<string, Entry>()

  constructor(
    private root: string,
    private makeBackend: (agent: BackendId) => Backend,
  ) {}

  /** False if this agent CLI can't run without saving (spike SP-8): no thinking or looking choices. */
  available(agent: BackendId | null): boolean {
    return agent !== null && ephemeralArgs(agent) !== null
  }

  /** The helper's off-the-record backend and folder, made on first use. */
  entry(helperId: string, agent: BackendId): Entry {
    const e = this.entries.get(helperId)
    if (e && e.agent === agent) return e
    if (e) this.drop(helperId)
    mkdirSync(this.root, { recursive: true, mode: 0o700 })
    const fresh: Entry = { agent, backend: this.makeBackend(agent), dir: mkdtempSync(join(this.root, 'chat-')), messages: [] }
    this.entries.set(helperId, fresh)
    return fresh
  }

  /** A new incognito chat: the old one, its CLI conversation and its folder are gone first, so nothing carries over. */
  fresh(helperId: string, agent: BackendId): Entry {
    this.drop(helperId)
    return this.entry(helperId, agent)
  }

  messages(helperId: string): ChatMessage[] {
    return this.entries.get(helperId)?.messages ?? []
  }

  all(): Record<string, ChatMessage[]> {
    return Object.fromEntries([...this.entries].filter(([, e]) => e.messages.length).map(([id, e]) => [id, e.messages]))
  }

  /** Add a message, or replace one with the same id (streaming replies). */
  put(helperId: string, m: ChatMessage): void {
    const e = this.entries.get(helperId)
    if (!e) return
    const i = e.messages.findIndex((x) => x.id === m.id)
    e.messages = i < 0 ? [...e.messages, m].slice(-MAX_MESSAGES) : [...e.messages.slice(0, i), m, ...e.messages.slice(i + 1)]
  }

  /** Stop the turn, end the CLI process, drop the messages and delete the folder, for every helper. */
  wipe(): void {
    let failed: unknown = null
    for (const id of [...this.entries.keys()]) {
      try {
        this.drop(id)
      } catch (err) {
        failed = err
      }
    }
    if (failed) throw failed
  }

  private drop(helperId: string): void {
    const e = this.entries.get(helperId)
    if (!e) return
    this.entries.delete(helperId)
    e.messages = []
    try {
      e.backend.cancel()
      e.backend.dispose()
    } finally {
      rmSync(e.dir, { recursive: true, force: true })
    }
  }
}
