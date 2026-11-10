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
    expect((check.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string }).value).toBe('6')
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
