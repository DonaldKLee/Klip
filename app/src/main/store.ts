/**
 * Local persistence with Node's built-in SQLite (no native module to rebuild for Electron).
 * Stores chat messages, the action audit log and settings. Typed text is never stored:
 * actions carry only the text length. Screenshots are never stored.
 */

import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { ActivityItem, BackendId, ChatMessage, NoteRef } from '@shared/ipc'
import { HISTORY_KEEP_DAYS, HISTORY_KEEP_ROWS, type HistoryFilter } from '@shared/history'
import { isNoteFileName, isSafeId } from '@shared/notes'
import { parseReceipt, type TaskReceipt } from '@shared/receipt'

const KEEP = 300

/**
 * One conversation with a ghost. A ghost has many; each keeps its own messages and its
 * own agent CLI context (`resume`: the CLI's thread or session id, not a secret).
 */
export interface ChatRecord {
  id: string
  ghostId: string
  title: string
  createdAt: number
  updatedAt: number
  /** The agent CLI that holds this chat's context, and its id for the conversation. */
  agent: BackendId | null
  resume: string | null
}

/** A finished task, for History. The receipt holds the steps; nothing typed is ever in it. */
export interface TaskRow {
  id: string
  sessionId: string
  chatId: string | null
  title: string
  startedAt: number
  endedAt: number
  outcome: string
  /** Declined, expired and blocked steps, so History can filter on them. */
  skipped: number
  receipt: TaskReceipt
}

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
    // v3: a ghost has many chats. Messages belong to a chat. A ghost's existing messages
    // keep their key, which becomes the id of that ghost's first chat (created on load).
    if (Number((this.db.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string }).value) < 3) {
      this.db.exec(`
        BEGIN;
        ALTER TABLE messages RENAME COLUMN session_id TO chat_id;
        CREATE TABLE IF NOT EXISTS chats (
          id TEXT PRIMARY KEY, ghost_id TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, agent TEXT, resume TEXT
        );
        CREATE INDEX IF NOT EXISTS chats_by_ghost ON chats (ghost_id, updated_at);
        UPDATE meta SET value = '3' WHERE key = 'schema_version';
        COMMIT;
      `)
    }
    // v4: proactive routines. Only recipes the user approved or wrote; nothing proactive
    // mode observes is ever stored (no samples, titles, states, signals or ledger).
    if (Number((this.db.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string }).value) < 4) {
      this.db.exec(`
        BEGIN;
        CREATE TABLE IF NOT EXISTS recipes (id TEXT PRIMARY KEY, body TEXT NOT NULL, updated_at INTEGER NOT NULL);
        UPDATE meta SET value = '4' WHERE key = 'schema_version';
        COMMIT;
      `)
    }
    // v5: the names of files a user attached to a message (JSON array), for its bubble.
    if (Number((this.db.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string }).value) < 5) {
      this.db.exec(`
        BEGIN;
        ALTER TABLE messages ADD COLUMN files TEXT;
        UPDATE meta SET value = '5' WHERE key = 'schema_version';
        COMMIT;
      `)
    }
    // v6: a note the agent saved for the user (JSON: task id, file name, size), for the chat's file row.
    // Only names and sizes, never the note's text, which lives in the file.
    if (Number((this.db.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string }).value) < 6) {
      this.db.exec(`
        BEGIN;
        ALTER TABLE messages ADD COLUMN note TEXT;
        UPDATE meta SET value = '6' WHERE key = 'schema_version';
        COMMIT;
      `)
    }
    // v7: a finished task's receipt on its chat message, and a table of finished tasks for History.
    // Only receipts (summaries, counts, step text built from audit rows): never typed text.
    if (Number((this.db.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string }).value) < 7) {
      this.db.exec(`
        BEGIN;
        ALTER TABLE messages ADD COLUMN receipt TEXT;
        CREATE TABLE IF NOT EXISTS tasks (
          id TEXT PRIMARY KEY, session_id TEXT NOT NULL, chat_id TEXT, title TEXT NOT NULL,
          started_at INTEGER NOT NULL, ended_at INTEGER NOT NULL, outcome TEXT NOT NULL,
          skipped INTEGER NOT NULL DEFAULT 0, receipt TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS tasks_started ON tasks (started_at);
        CREATE INDEX IF NOT EXISTS actions_at ON actions (at);
        UPDATE meta SET value = '7' WHERE key = 'schema_version';
        COMMIT;
      `)
    }
    // v8: whether a system line records an image sent to the AI app (sent-image-preview). A flag only:
    // the image itself is never stored, so after a restart the line says it was deleted when Klip quit.
    if (Number((this.db.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string }).value) < 8) {
      this.db.exec(`
        BEGIN;
        ALTER TABLE messages ADD COLUMN sent_image INTEGER;
        UPDATE meta SET value = '8' WHERE key = 'schema_version';
        COMMIT;
      `)
    }
  }

  /** Stored routines as raw JSON; the caller checks each with parseRecipe and skips bad rows. */
  recipeBodies(): unknown[] {
    const rows = this.db.prepare(`SELECT body FROM recipes ORDER BY updated_at ASC`).all() as Array<{ body: string }>
    return rows.flatMap((r) => {
      try {
        return [JSON.parse(r.body) as unknown]
      } catch {
        return []
      }
    })
  }

  saveRecipe(id: string, body: unknown): void {
    this.db.prepare(`INSERT INTO recipes (id, body, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`).run(id, JSON.stringify(body), Date.now())
  }

  deleteRecipe(id: string): void {
    this.db.prepare(`DELETE FROM recipes WHERE id = ?`).run(id)
  }

  chats(ghostId: string): ChatRecord[] {
    const rows = this.db.prepare(`SELECT * FROM chats WHERE ghost_id = ? ORDER BY updated_at DESC`).all(ghostId) as Array<Record<string, unknown>>
    return rows.map((r) => ({
      id: String(r.id),
      ghostId: String(r.ghost_id),
      title: String(r.title ?? ''),
      createdAt: Number(r.created_at),
      updatedAt: Number(r.updated_at),
      agent: r.agent === 'kiro' || r.agent === 'claude' || r.agent === 'codex' ? r.agent : null,
      resume: typeof r.resume === 'string' && r.resume ? r.resume : null,
    }))
  }

  saveChat(c: ChatRecord): void {
    this.db
      .prepare(
        `INSERT INTO chats (id, ghost_id, title, created_at, updated_at, agent, resume) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title, updated_at = excluded.updated_at, agent = excluded.agent, resume = excluded.resume`,
      )
      .run(c.id, c.ghostId, c.title, c.createdAt, c.updatedAt, c.agent, c.resume)
  }

  /** The first user message of a chat, for naming chats from before titles existed. */
  firstUserMessage(chatId: string): ChatMessage | null {
    const r = this.db.prepare(`SELECT id, role, text, at FROM messages WHERE chat_id = ? AND role = 'user' ORDER BY at ASC LIMIT 1`).get(chatId) as ChatMessage | undefined
    return r ? { ...r, at: Number(r.at) } : null
  }

  lastMessageAt(chatId: string): number | null {
    const r = this.db.prepare(`SELECT MAX(at) AS at FROM messages WHERE chat_id = ?`).get(chatId) as { at: number | null } | undefined
    return r?.at == null ? null : Number(r.at)
  }

  deleteChat(chatId: string): void {
    this.db.prepare(`DELETE FROM messages WHERE chat_id = ?`).run(chatId)
    this.db.prepare(`DELETE FROM chats WHERE id = ?`).run(chatId)
  }

  deleteChatsOf(ghostId: string): void {
    for (const c of this.chats(ghostId)) this.deleteChat(c.id)
    // Messages from before chats existed are keyed by the ghost id.
    this.clearMessages(ghostId)
  }

  /** Give messages from before multiple ghosts existed to the chat `chatId`. */
  adoptOrphanMessages(chatId: string): void {
    this.db.prepare(`UPDATE messages SET chat_id = ? WHERE chat_id = ''`).run(chatId)
  }

  messages(chatId: string): ChatMessage[] {
    const rows = this.db
      .prepare(`SELECT id, role, text, at, files, note, receipt, sent_image FROM (SELECT * FROM messages WHERE chat_id = ? ORDER BY at DESC LIMIT ?) ORDER BY at ASC`)
      .all(chatId, KEEP) as unknown as Array<Omit<ChatMessage, 'sentImage'> & { files: string | null; note: string | null; receipt: string | null; sent_image: number | null }>
    return rows.map((r) => ({ id: r.id, role: r.role, text: r.text, at: Number(r.at), ...filesOf(r.files), ...noteOf(r.note), ...receiptOf(r.receipt), ...(r.sent_image ? { sentImage: { state: 'gone' as const, why: 'quit' as const } } : {}) }))
  }

  saveMessage(chatId: string, m: ChatMessage): void {
    this.db
      .prepare(`INSERT INTO messages (id, chat_id, role, text, at, files, note, receipt, sent_image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET text = excluded.text`)
      .run(m.id, chatId, m.role, m.text, m.at, m.files?.length ? JSON.stringify(m.files) : null, m.note ? JSON.stringify(m.note) : null, m.receipt ? JSON.stringify(m.receipt) : null, m.sentImage ? 1 : null)
  }

  clearMessages(chatId: string): void {
    this.db.prepare(`DELETE FROM messages WHERE chat_id = ?`).run(chatId)
  }

  /**
   * The user's own messages since `sinceMs`, newest first, across chats: for habit memory's
   * "same request, again" (D68), compared in memory and never copied anywhere.
   */
  userMessagesSince(sinceMs: number, limit = 500): Array<{ chatId: string; at: number; text: string }> {
    const rows = this.db.prepare(`SELECT chat_id, text, at FROM messages WHERE role = 'user' AND at >= ? ORDER BY at DESC LIMIT ?`).all(sinceMs, limit) as Array<{ chat_id: string; text: string; at: number }>
    return rows.map((r) => ({ chatId: String(r.chat_id), at: Number(r.at), text: String(r.text) }))
  }

  /** The user's message in a chat closest to `atMs` (within a minute), for a Routine draft. */
  userMessageNear(chatId: string, atMs: number): string | null {
    const r = this.db.prepare(`SELECT text FROM messages WHERE chat_id = ? AND role = 'user' AND at BETWEEN ? AND ? ORDER BY ABS(at - ?) ASC LIMIT 1`).get(chatId, atMs - 60_000, atMs + 60_000, atMs) as { text: string } | undefined
    return r ? String(r.text) : null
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

  // ---- History ---------------------------------------------------------------

  saveTask(t: TaskRow): void {
    this.db
      .prepare(
        `INSERT INTO tasks (id, session_id, chat_id, title, started_at, ended_at, outcome, skipped, receipt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET ended_at = excluded.ended_at, outcome = excluded.outcome, skipped = excluded.skipped, receipt = excluded.receipt`,
      )
      .run(t.id, t.sessionId, t.chatId, t.title, t.startedAt, t.endedAt, t.outcome, t.skipped, JSON.stringify(t.receipt))
  }

  /** Finished tasks, newest first. A row whose receipt no longer parses is skipped. */
  tasks(f: HistoryFilter & { limit: number }): Array<TaskRow & { chatExists: boolean }> {
    const where: string[] = []
    const args: Array<string | number> = []
    if (f.sessionId) {
      where.push('t.session_id = ?')
      args.push(f.sessionId)
    }
    if (f.before) {
      where.push('t.started_at < ?')
      args.push(f.before)
    }
    if (f.skippedOnly) where.push('t.skipped > 0')
    const rows = this.db
      .prepare(`SELECT t.*, (SELECT COUNT(*) FROM chats c WHERE c.id = t.chat_id) AS chat_exists FROM tasks t ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY t.started_at DESC LIMIT ?`)
      .all(...args, f.limit) as Array<Record<string, unknown>>
    return rows.flatMap((r) => {
      let receipt: TaskReceipt | null = null
      try {
        receipt = parseReceipt(JSON.parse(String(r.receipt)))
      } catch {
        receipt = null
      }
      if (!receipt) return []
      return [
        {
          id: String(r.id),
          sessionId: String(r.session_id),
          chatId: typeof r.chat_id === 'string' ? r.chat_id : null,
          title: String(r.title),
          startedAt: Number(r.started_at),
          endedAt: Number(r.ended_at),
          outcome: String(r.outcome),
          skipped: Number(r.skipped),
          receipt,
          chatExists: Number(r.chat_exists) > 0,
        },
      ]
    })
  }

  /** Keep the newest 90 days and at most 5,000 audit rows. */
  pruneHistory(now: number): void {
    const cutoff = now - HISTORY_KEEP_DAYS * 86_400_000
    this.db.prepare(`DELETE FROM actions WHERE at < ?`).run(cutoff)
    this.db.prepare(`DELETE FROM tasks WHERE started_at < ?`).run(cutoff)
    this.db.prepare(`DELETE FROM actions WHERE id NOT IN (SELECT id FROM actions ORDER BY at DESC LIMIT ?)`).run(HISTORY_KEEP_ROWS)
  }

  /** Delete every audit row, every finished-task row and every stored receipt. */
  clearTaskHistory(): void {
    // A receipt message has no other content: it goes with its receipt.
    this.db.exec(`DELETE FROM actions; DELETE FROM tasks; DELETE FROM messages WHERE id LIKE 'receipt:%';`)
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

/** A saved note's reference from the database: a task id, a file name and a size, or nothing. */
function noteOf(raw: string | null): { note?: NoteRef } {
  if (!raw) return {}
  try {
    const v = JSON.parse(raw) as Record<string, unknown>
    if (v && typeof v.taskId === 'string' && isSafeId(v.taskId) && typeof v.name === 'string' && isNoteFileName(v.name) && typeof v.bytes === 'number' && Number.isInteger(v.bytes) && v.bytes >= 0) {
      return { note: { taskId: v.taskId, name: v.name, bytes: v.bytes } }
    }
    return {}
  } catch {
    return {}
  }
}

/** A receipt from the database, or nothing when it does not parse. */
function receiptOf(raw: string | null): { receipt?: TaskReceipt } {
  if (!raw) return {}
  try {
    const r = parseReceipt(JSON.parse(raw))
    return r ? { receipt: r } : {}
  } catch {
    return {}
  }
}

/** Attached file names from the database: a JSON array of strings, or nothing. */
function filesOf(raw: string | null): { files?: string[] } {
  if (!raw) return {}
  try {
    const v = JSON.parse(raw) as unknown
    const names = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 20) : []
    return names.length ? { files: names } : {}
  } catch {
    return {}
  }
}
