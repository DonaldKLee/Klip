import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'
import { Store } from './store'

const dirs: string[] = []
function tempDb(): string {
  const dir = mkdtempSync(join(tmpdir(), 'kirogo-store-'))
  dirs.push(dir)
  return join(dir, 'kirogo.db')
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('store migration to chats (v3)', () => {
  it('keeps every message, now filed under the chat with the ghost’s id', () => {
    const file = tempDb()
    // A database as v2 left it: messages keyed by ghost (session_id).
    const old = new DatabaseSync(file)
    old.exec(`
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO meta VALUES ('schema_version', '2');
      CREATE TABLE messages (id TEXT PRIMARY KEY, role TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, session_id TEXT NOT NULL DEFAULT '');
      INSERT INTO messages VALUES ('m1', 'user', 'File my receipts', 1, 'ghost-a'), ('m2', 'ghost', 'Done.', 2, 'ghost-a'), ('m3', 'user', 'Hi', 3, 'ghost-b');
    `)
    old.close()

    const store = new Store(file)
    expect(store.messages('ghost-a').map((m) => m.id)).toEqual(['m1', 'm2'])
    expect(store.messages('ghost-b').map((m) => m.text)).toEqual(['Hi'])
    expect(store.firstUserMessage('ghost-a')?.text).toBe('File my receipts')
    expect(store.lastMessageAt('ghost-a')).toBe(2)
    store.close()
  })

  it('saves chats with their context, and deleting a chat deletes its messages only', () => {
    const store = new Store(tempDb())
    store.saveChat({ id: 'c1', ghostId: 'g', title: 'One', createdAt: 1, updatedAt: 1, agent: 'codex', resume: 'thread-1' })
    store.saveChat({ id: 'c2', ghostId: 'g', title: 'Two', createdAt: 2, updatedAt: 5, agent: null, resume: null })
    store.saveMessage('c1', { id: 'a', role: 'user', text: 'x', at: 1 })
    store.saveMessage('c2', { id: 'b', role: 'user', text: 'y', at: 2 })
    expect(store.chats('g').map((c) => c.id)).toEqual(['c2', 'c1'])
    expect(store.chats('g')[1]).toMatchObject({ agent: 'codex', resume: 'thread-1' })
    store.deleteChat('c1')
    expect(store.chats('g').map((c) => c.id)).toEqual(['c2'])
    expect(store.messages('c1')).toEqual([])
    expect(store.messages('c2')).toHaveLength(1)
    store.close()
  })
})

describe('store migration to routines (v4)', () => {
  it('adds the recipes table to a v3 database and keeps everything else', () => {
    const file = tempDb()
    const old = new DatabaseSync(file)
    old.exec(`
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO meta VALUES ('schema_version', '3');
      CREATE TABLE messages (id TEXT PRIMARY KEY, role TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, chat_id TEXT NOT NULL DEFAULT '');
      CREATE TABLE chats (id TEXT PRIMARY KEY, ghost_id TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, agent TEXT, resume TEXT);
      INSERT INTO messages VALUES ('m1', 'user', 'Hi', 1, 'c1');
    `)
    old.close()
    const store = new Store(file)
    expect(store.messages('c1').map((m) => m.text)).toEqual(['Hi'])
    expect(store.recipeBodies()).toEqual([])
    store.saveRecipe('r1', { id: 'r1', name: 'Morning' })
    store.saveRecipe('r1', { id: 'r1', name: 'Mornings' })
    expect(store.recipeBodies()).toEqual([{ id: 'r1', name: 'Mornings' }])
    store.deleteRecipe('r1')
    expect(store.recipeBodies()).toEqual([])
    store.close()
    const check = new DatabaseSync(file)
    expect((check.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string }).value).toBe('7')
    check.close()
  })
})

describe('attached file names (v5)', () => {
  it('saves them with the message and reads them back after reopening; old messages have none', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kirogo-files-'))
    try {
      const file = join(dir, 'kirogo.db')
      const store = new Store(file)
      store.saveMessage('c1', { id: 'm1', role: 'user', text: 'Look', at: 1, files: ['receipt.pdf', 'chart.png'] })
      store.saveMessage('c1', { id: 'm2', role: 'ghost', text: 'Done', at: 2 })
      store.close()
      const again = new Store(file)
      expect(again.messages('c1')).toEqual([
        { id: 'm1', role: 'user', text: 'Look', at: 1, files: ['receipt.pdf', 'chart.png'] },
        { id: 'm2', role: 'ghost', text: 'Done', at: 2 },
      ])
      again.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('store v7: receipts and History', () => {
  const receipt = (id: string) => ({ taskId: id, outcome: 'done' as const, startedAt: 1, endedAt: 2, counts: { steps: 1, approved: 0, declined: 0, expired: 0, blocked: 0, failed: 0 }, steps: [{ id: 'a', text: 'Clicked “Go”', state: 'done' as const }], more: false, plan: null })
  const row = (id: string, at: number, extra: Partial<{ sessionId: string; skipped: number; chatId: string | null }> = {}) => ({ id, sessionId: 'g1', chatId: 'c1' as string | null, title: `Task ${id}`, startedAt: at, endedAt: at + 5, outcome: 'done', skipped: 0, receipt: receipt(id), ...extra })

  it('migrates a v6 database and keeps every message', () => {
    const file = tempDb()
    const old = new DatabaseSync(file)
    old.exec(`
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO meta VALUES ('schema_version', '6');
      CREATE TABLE messages (id TEXT PRIMARY KEY, role TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, chat_id TEXT NOT NULL DEFAULT '', files TEXT, note TEXT);
      CREATE TABLE actions (id TEXT PRIMARY KEY, at INTEGER NOT NULL, item TEXT NOT NULL);
      CREATE TABLE chats (id TEXT PRIMARY KEY, ghost_id TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, agent TEXT, resume TEXT);
      INSERT INTO messages VALUES ('m1', 'user', 'Hi', 1, 'c1', NULL, NULL);
    `)
    old.close()
    const store = new Store(file)
    expect(store.messages('c1').map((m) => m.id)).toEqual(['m1'])
    store.saveTask(row('t1', 10))
    expect(store.tasks({ limit: 10 })).toHaveLength(1)
    store.close()
  })

  it('keeps a receipt on its message across a reload, and drops one that does not parse', () => {
    const file = tempDb()
    const a = new Store(file)
    a.saveMessage('c1', { id: 'receipt:t1', role: 'system', text: 'Done · 1 step · 1 s', at: 5, receipt: receipt('t1') })
    a.close()
    const b = new Store(file)
    expect(b.messages('c1')[0]!.receipt?.taskId).toBe('t1')
    b.close()
    const raw = new DatabaseSync(file)
    raw.exec(`UPDATE messages SET receipt = '{"nope":1}'`)
    raw.close()
    const c = new Store(file)
    const m = c.messages('c1')[0]!
    expect(m.receipt).toBeUndefined()
    expect(m.text).toBe('Done · 1 step · 1 s')
    c.close()
  })

  it('pages tasks newest first and filters by agent and skipped steps', () => {
    const store = new Store(tempDb())
    store.saveTask(row('t1', 10))
    store.saveTask(row('t2', 20, { skipped: 1 }))
    store.saveTask(row('t3', 30, { sessionId: 'g2' }))
    expect(store.tasks({ limit: 2 }).map((t) => t.id)).toEqual(['t3', 't2'])
    expect(store.tasks({ limit: 10, before: 30 }).map((t) => t.id)).toEqual(['t2', 't1'])
    expect(store.tasks({ limit: 10, sessionId: 'g1' }).map((t) => t.id)).toEqual(['t2', 't1'])
    expect(store.tasks({ limit: 10, skippedOnly: true }).map((t) => t.id)).toEqual(['t2'])
    store.close()
  })

  it('says whether the task’s chat still exists', () => {
    const store = new Store(tempDb())
    store.saveChat({ id: 'c1', ghostId: 'g1', title: '', createdAt: 1, updatedAt: 1, agent: null, resume: null })
    store.saveTask(row('t1', 10))
    expect(store.tasks({ limit: 1 })[0]!.chatExists).toBe(true)
    store.deleteChat('c1')
    expect(store.tasks({ limit: 1 })[0]!.chatExists).toBe(false)
    store.close()
  })

  it('prunes by age and by count, keeping the newest', () => {
    const store = new Store(tempDb())
    const now = 200 * 86_400_000
    const item = (id: string, at: number) => ({ id, sessionId: 'g1', at, action: { kind: 'wait' }, decision: 'allow', rule: 'r', reason: '', status: 'ok', summary: '' }) as never
    store.saveAction(item('old', now - 100 * 86_400_000))
    for (let i = 0; i < 5002; i++) store.saveAction(item(`a${i}`, now - 1000 + i))
    store.saveTask(row('told', now - 100 * 86_400_000))
    store.saveTask(row('tnew', now - 1000))
    store.pruneHistory(now)
    const kept = store.activity()
    expect(kept.some((a) => a.id === 'old')).toBe(false)
    expect(kept.some((a) => a.id === 'a5001')).toBe(true)
    expect(store.tasks({ limit: 10 }).map((t) => t.id)).toEqual(['tnew'])
    store.close()
  })

  it('clearing History removes audit rows, tasks and receipts', () => {
    const store = new Store(tempDb())
    store.saveMessage('c1', { id: 'u1', role: 'user', text: 'Hi', at: 1 })
    store.saveMessage('c1', { id: 'receipt:t1', role: 'system', text: 'Done', at: 2, receipt: receipt('t1') })
    store.saveTask(row('t1', 10))
    store.clearTaskHistory()
    expect(store.tasks({ limit: 10 })).toEqual([])
    expect(store.messages('c1').map((m) => m.id)).toEqual(['u1'])
    store.close()
  })
})
