/**
 * Local persistence with Node's built-in SQLite (no native module to rebuild for Electron).
 * Stores chat messages, the action audit log and settings. Typed text is never stored:
 * actions carry only the text length. Screenshots are never stored.
 */

import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { ActivityItem, ChatMessage } from '@shared/ipc'

const KEEP = 300

export class Store {
  private db: DatabaseSync

  constructor(file: string) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(file)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, role TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS actions (id TEXT PRIMARY KEY, at INTEGER NOT NULL, item TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `)
    this.db.prepare(`INSERT OR IGNORE INTO meta (key, value) VALUES ('schema_version', '1')`).run()
    this.migrate()
  }

  /** v2: messages belong to a ghost session. Old messages go to the first ghost. */
  private migrate(): void {
    const row = this.db.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string }
    if (Number(row.value) < 2) {
      this.db.exec(`
        BEGIN;
        ALTER TABLE messages ADD COLUMN session_id TEXT NOT NULL DEFAULT '';
        CREATE INDEX IF NOT EXISTS messages_by_session ON messages (session_id, at);
        UPDATE meta SET value = '2' WHERE key = 'schema_version';
        COMMIT;
      `)
    }
  }

  /** Give messages from before multiple ghosts existed to `sessionId`. */
  adoptOrphanMessages(sessionId: string): void {
    this.db.prepare(`UPDATE messages SET session_id = ? WHERE session_id = ''`).run(sessionId)
  }

  messages(sessionId: string): ChatMessage[] {
    const rows = this.db
      .prepare(`SELECT id, role, text, at FROM (SELECT * FROM messages WHERE session_id = ? ORDER BY at DESC LIMIT ?) ORDER BY at ASC`)
      .all(sessionId, KEEP) as unknown as ChatMessage[]
    return rows.map((r) => ({ id: r.id, role: r.role, text: r.text, at: Number(r.at) }))
  }

  saveMessage(sessionId: string, m: ChatMessage): void {
    this.db
      .prepare(`INSERT INTO messages (id, session_id, role, text, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET text = excluded.text`)
      .run(m.id, sessionId, m.role, m.text, m.at)
  }

  clearMessages(sessionId: string): void {
    this.db.prepare(`DELETE FROM messages WHERE session_id = ?`).run(sessionId)
  }

  activity(): ActivityItem[] {
    const rows = this.db.prepare(`SELECT item FROM (SELECT * FROM actions ORDER BY at DESC LIMIT ?) ORDER BY at ASC`).all(KEEP) as Array<{ item: string }>
    return rows.flatMap((r) => {
      try {
        return [JSON.parse(r.item) as ActivityItem]
      } catch {
        return []
      }
    })
  }

  saveAction(a: ActivityItem): void {
    this.db.prepare(`INSERT INTO actions (id, at, item) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET item = excluded.item`).run(a.id, a.at, JSON.stringify(a))
  }

  get<T>(key: string, fallback: T): T {
    const row = this.db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as { value: string } | undefined
    if (!row) return fallback
    try {
      return JSON.parse(row.value) as T
    } catch {
      return fallback
    }
  }

  set(key: string, value: unknown): void {
    this.db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, JSON.stringify(value))
  }

  close(): void {
    this.db.close()
  }
}
