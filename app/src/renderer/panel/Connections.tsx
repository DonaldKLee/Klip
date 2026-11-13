/**
 * Settings → Connections (HLD D65): other MCP servers the user lets agents use. Each starts
 * off; a call asks first unless the user's rule says otherwise. Env values are typed here once
 * and never shown again: main sends back only their names. Main checks every change.
 */

import { useId, useState } from 'react'
import type { AppSnapshot, BackendId } from '@shared/ipc'
import { MCP_SERVER_RULES, MCP_TOOL_RULES, type McpImportView, type McpServerRule, type McpServerView, type McpToolRule } from '@shared/mcp-connections'
import { PlusIcon, RefreshIcon } from '../shared/icons'

const AGENT_NAMES: Record<BackendId, string> = { kiro: 'Kiro CLI', claude: 'Claude Code', codex: 'Codex CLI' }
const FROM: Record<McpImportView['from'], string> = { claude: 'Claude Code', codex: 'Codex', kiro: 'Kiro CLI' }

type Result = { ok: true } | { ok: false; error: string }

export function Connections({ snap }: { snap: AppSnapshot }) {
  const c = snap.connections
  const [adding, setAdding] = useState(false)
  const [scanned, setScanned] = useState(false)
  const unavailable = (Object.keys(c.agents) as BackendId[]).filter((a) => c.agents[a] !== 'gated')
  return (
    <div className="conn">
      <p className="conn__warn">Klip asks before each call, but it can’t see what a server does after you approve. Add only servers you trust.</p>
      {unavailable.length > 0 && <p className="scope-note">{unavailable.map((a) => AGENT_NAMES[a]).join(' and ')}: not available yet. Agents on {unavailable.length === 1 ? 'it' : 'them'} use only Klip’s own tools.</p>}

      {c.servers.length > 0 ? (
        <ul className="rlist">
          {c.servers.map((s) => (
            <ServerRow key={s.id} s={s} listing={c.listing === s.id} busy={c.listing !== null} />
          ))}
        </ul>
      ) : (
        !adding && <p className="conn__empty">No servers yet.</p>
      )}

      {adding ? (
        <ServerForm onDone={() => setAdding(false)} save={(input) => window.kirogo.addMcpServer(input)} />
      ) : (
        <div className="conn__bar">
          <button type="button" className="btn btn--primary btn--small" onClick={() => setAdding(true)}>
            <PlusIcon /> Add server
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--small"
            onClick={async () => {
              await window.kirogo.scanMcpImports()
              setScanned(true)
            }}
          >
            Import from your AI apps
          </button>
        </div>
      )}

      {scanned && <Imports items={c.imports} onDone={() => {
        setScanned(false)
        void window.kirogo.dismissMcpImports()
      }} />}
    </div>
  )
}

function ServerRow({ s, listing, busy }: { s: McpServerView; listing: boolean; busy: boolean }) {
  const [editing, setEditing] = useState(false)
  const [showTools, setShowTools] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ruleId = useId()
  const run = async (p: Promise<Result>) => {
    const r = await p
    setError(r.ok ? null : r.error)
    return r.ok
  }
  const cmd = [s.command, ...s.args].join(' ')
  return (
    <li className="rrow conn__row" data-status={s.enabled ? 'ready' : 'off'}>
      <div className="rrow__text">
        <p className="rrow__head">
          <span className="rrow__title">{s.name}</span>
          {s.envKeys.length > 0 && <span className="rrow__when">{s.envKeys.length === 1 ? '1 secret set' : `${s.envKeys.length} secrets set`}</span>}
        </p>
        <p className="rrow__desc conn__cmd" title={cmd}>
          {cmd}
        </p>
      </div>
      <div className="rrow__actions">
        <label className="sr-only" htmlFor={ruleId}>
          Rule for {s.name}
        </label>
        <select id={ruleId} className="select" value={s.rule} onChange={(e) => void run(window.kirogo.setMcpServerRule(s.id, e.target.value as McpServerRule))}>
          {MCP_SERVER_RULES.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <input type="checkbox" role="switch" checked={s.enabled} aria-label={`Use ${s.name}`} onChange={(e) => void run(window.kirogo.setMcpServerEnabled(s.id, e.target.checked))} />
      </div>
      <div className="conn__links">
        <button type="button" className="linkbtn" aria-expanded={showTools} onClick={() => setShowTools((v) => !v)}>
          {showTools ? 'Hide tools' : s.tools ? `Tools (${s.tools.length})` : 'Tools'}
        </button>
        <button type="button" className="linkbtn" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>
          Edit
        </button>
        {!deleting && (
          <button type="button" className="linkbtn" onClick={() => setDeleting(true)} aria-label={`Remove ${s.name}`}>
            Remove
          </button>
        )}
      </div>
      {deleting && (
        <p className="rrow__confirm" role="alert">
          <span>Remove “{s.name}” and its saved secrets?</span>
          <button type="button" className="linkbtn" onClick={() => setDeleting(false)} autoFocus>
            Cancel
          </button>
          <button type="button" className="linkbtn linkbtn--danger" onClick={() => void run(window.kirogo.removeMcpServer(s.id))}>
            Remove
          </button>
        </p>
      )}
      {editing && (
        <div className="rrow__run">
          <ServerForm initial={s} onDone={() => setEditing(false)} save={(input) => window.kirogo.updateMcpServer(s.id, input)} />
        </div>
      )}
      {showTools && (
        <div className="rrow__run conn__tools">
          <div className="conn__toolhead">
            <span className="irow__help">{s.tools ? 'Each tool follows the server’s rule unless you pick one here.' : 'Klip starts the server once to read its list.'}</span>
            <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => void run(window.kirogo.listMcpTools(s.id))}>
              {listing ? <span className="spinner" aria-hidden="true" /> : <RefreshIcon />}
              {listing ? 'Listing…' : s.tools ? 'List again' : 'List tools'}
            </button>
          </div>
          {s.tools && s.tools.length === 0 && <p className="irow__help">This server has no tools.</p>}
          {s.tools && s.tools.length > 0 && (
            <ul className="conn__toollist">
              {s.tools.map((t) => (
                <ToolRow key={t.name} serverId={s.id} name={t.name} readOnly={t.readOnly} description={t.description} rule={s.toolRules[t.name] ?? null} onError={setError} />
              ))}
            </ul>
          )}
        </div>
      )}
      {error && <p className="rrow__error">{error}</p>}
    </li>
  )
}

function ToolRow({ serverId, name, readOnly, description, rule, onError }: { serverId: string; name: string; readOnly: boolean; description: string; rule: McpToolRule | null; onError: (e: string | null) => void }) {
  const id = useId()
  return (
    <li className="conn__tool">
      <span className="conn__toolname">
        <label htmlFor={id}>{name}</label>
        {readOnly && <span className="rrow__when">Reads only</span>}
        {description && <span className="irow__help">{description}</span>}
      </span>
      <select
        id={id}
        className="select"
        value={rule ?? ''}
        onChange={async (e) => {
          const r = await window.kirogo.setMcpToolRule(serverId, name, e.target.value === '' ? null : (e.target.value as McpToolRule))
          onError(r.ok ? null : r.error)
        }}
      >
        <option value="">Server’s rule</option>
        {MCP_TOOL_RULES.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
    </li>
  )
}

interface EnvRow {
  key: string
  value: string
  /** A value is saved for this name; empty keeps it. */
  saved: boolean
}

function ServerForm({ initial, save, onDone }: { initial?: McpServerView; save: (input: { name: string; command: string; args: string[]; env: Record<string, string | null> }) => Promise<Result>; onDone: () => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [command, setCommand] = useState(initial?.command ?? '')
  const [args, setArgs] = useState((initial?.args ?? []).join('\n'))
  const [env, setEnv] = useState<EnvRow[]>((initial?.envKeys ?? []).map((key) => ({ key, value: '', saved: true })))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const setRow = (i: number, patch: Partial<EnvRow>) => setEnv((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <form
      className="routine-form conn__form"
      onSubmit={async (e) => {
        e.preventDefault()
        setSaving(true)
        const envOut: Record<string, string | null> = {}
        for (const r of env) if (r.key.trim()) envOut[r.key.trim()] = r.saved && r.value === '' ? null : r.value
        const r = await save({ name: name.trim(), command: command.trim(), args: args.split('\n').filter((a) => a.trim() !== ''), env: envOut })
        setSaving(false)
        if (r.ok) onDone()
        else setError(r.error)
      }}
    >
      <label className="field">
        <span>Name</span>
        <input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} placeholder="github" required autoFocus />
      </label>
      <label className="field">
        <span>Command</span>
        <input value={command} onChange={(e) => setCommand(e.target.value)} placeholder="npx" required spellCheck={false} />
      </label>
      <label className="field">
        <span>Arguments, one per line</span>
        <textarea value={args} rows={3} onChange={(e) => setArgs(e.target.value)} placeholder={'-y\n@modelcontextprotocol/server-github'} spellCheck={false} />
      </label>
      <fieldset className="field">
        <legend>Environment</legend>
        {env.map((r, i) => (
          <span key={i} className="field__row">
            <input value={r.key} aria-label="Name" placeholder="API_KEY" spellCheck={false} disabled={r.saved} onChange={(e) => setRow(i, { key: e.target.value })} />
            <input type="password" value={r.value} aria-label={`Value for ${r.key || 'this name'}`} placeholder={r.saved ? 'Set (type to replace)' : 'Value'} autoComplete="off" onChange={(e) => setRow(i, { value: e.target.value })} />
            <button type="button" className="linkbtn" aria-label={`Remove ${r.key || 'this value'}`} onClick={() => setEnv((rows) => rows.filter((_, j) => j !== i))}>
              Remove
            </button>
          </span>
        ))}
        <button type="button" className="linkbtn conn__addenv" onClick={() => setEnv((rows) => [...rows, { key: '', value: '', saved: false }])}>
          Add a value
        </button>
        <span className="irow__help">Values are locked in your Mac’s keychain and never shown again.</span>
      </fieldset>
      {error && <p className="rrow__error">{error}</p>}
      <div className="conn__bar">
        <button type="button" className="btn btn--secondary btn--small" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary btn--small" disabled={saving}>
          {initial ? 'Save' : 'Add'}
        </button>
      </div>
      {!initial && <p className="irow__help">It starts off. Turn it on when you’re ready.</p>}
    </form>
  )
}

function Imports({ items, onDone }: { items: McpImportView[]; onDone: () => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({})
  return (
    <section className="conn__imports" aria-label="Servers found in your AI apps">
      <p className="ihead">Found in your AI apps</p>
      {items.length === 0 ? (
        <p className="irow__help">None found. Klip looked in ~/.claude.json, ~/.mcp.json, ~/.codex/config.toml and ~/.kiro/settings/mcp.json.</p>
      ) : (
        <ul className="rlist">
          {items.map((i) => (
            <li key={i.id} className="rrow" data-status={i.skip ? 'off' : 'ready'}>
              <div className="rrow__text">
                <p className="rrow__head">
                  <span className="rrow__title">{i.name}</span>
                  <span className="rrow__when">From {FROM[i.from]}</span>
                </p>
                <p className="rrow__desc conn__cmd" title={i.file}>
                  {i.skip ?? [i.command, ...i.args].join(' ')}
                </p>
                {errors[i.id] && <p className="rrow__error">{errors[i.id]}</p>}
              </div>
              <div className="rrow__actions">
                {!i.skip && (
                  <button
                    type="button"
                    className="btn btn--secondary btn--small"
                    aria-label={`Add ${i.name}`}
                    onClick={async () => {
                      const r = await window.kirogo.addMcpImport(i.id)
                      if (!r.ok) setErrors((e) => ({ ...e, [i.id]: r.error }))
                    }}
                  >
                    Add
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="irow__help">Klip only reads these files. Added servers start off.</p>
      <button type="button" className="linkbtn" onClick={onDone}>
        Done
      </button>
    </section>
  )
}
