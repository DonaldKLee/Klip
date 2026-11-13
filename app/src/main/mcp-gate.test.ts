import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { ActivityItem } from '@shared/ipc'
import type { McpServerConfig } from '@shared/mcp-connections'
import type { ApprovalMode } from '@shared/policy'
import type { ApprovalOutcome } from './approvals'
import { gateMcpCall, type GateTask, type McpGateHost } from './mcp-gate'

const server = (over: Partial<McpServerConfig> = {}): McpServerConfig => ({
  id: 's1',
  name: 'mail',
  command: '/bin/mail-mcp',
  args: [],
  env: { TOKEN: 'secret-token-value' },
  enabled: true,
  rule: 'read',
  toolRules: {},
  tools: [
    { name: 'search_mail', readOnly: true, description: '' },
    { name: 'send_email', readOnly: false, description: '' },
  ],
  source: 'manual',
  ...over,
})

function host(opts: { servers?: McpServerConfig[]; task?: GateTask | null; mode?: ApprovalMode; answer?: ApprovalOutcome; paused?: boolean; lookOnly?: boolean } = {}) {
  const task: GateTask | null = opts.task === undefined ? { id: 't1', title: 'Do it', sends: 0, aborted: false } : opts.task
  const records: ActivityItem[] = []
  const asks: Array<{ preview: string }> = []
  let paused = opts.paused ?? false
  const h: McpGateHost = {
    servers: () => opts.servers ?? [server()],
    task: () => task,
    lookOnly: () => opts.lookOnly === true,
    mode: () => opts.mode ?? 'ask_risky',
    paused: () => paused,
    holdWhilePaused: async () => {
      paused = false
    },
    ask: async (_sid, _id, _action, _reason, preview) => {
      asks.push({ preview })
      return opts.answer ?? 'approved'
    },
    record: (item) => records.push(item),
  }
  return { h, task, records, asks, setPaused: (p: boolean) => (paused = p) }
}

const call = (tool: string, args: unknown = { q: 'hello' }) => ({ server: 'mail', tool, args, argChars: JSON.stringify(args).length })

describe('the MCP call gate', () => {
  it('allows a read tool by the rule, without a card, and logs it', async () => {
    const t = host()
    expect(await gateMcpCall(t.h, 'g', call('search_mail'))).toEqual({ allow: true, reason: '' })
    expect(t.asks).toHaveLength(0)
    expect(t.records.at(-1)).toMatchObject({ status: 'ok', action: { kind: 'mcp', server: 'mail', tool: 'search_mail' } })
  })

  it('asks for a send, counts it, and stops at the limit', async () => {
    const t = host({ task: { id: 't', title: 'x', sends: 9, aborted: false } })
    expect((await gateMcpCall(t.h, 'g', call('send_email'))).allow).toBe(true)
    expect(t.asks).toHaveLength(1)
    expect(t.task!.sends).toBe(10)
    const again = await gateMcpCall(t.h, 'g', call('send_email'))
    expect(again.allow).toBe(false)
    expect(t.asks).toHaveLength(1)
  })

  it('a declined or expired card is a denial', async () => {
    for (const answer of ['declined', 'expired', 'cancelled'] as const) {
      const t = host({ answer })
      expect((await gateMcpCall(t.h, 'g', call('send_email'))).allow).toBe(false)
      expect(t.records.at(-1)!.status).toBe('declined')
    }
  })

  it('denies without a task, after Stop, and for look-only agents', async () => {
    expect((await gateMcpCall(host({ task: null }).h, 'g', call('search_mail'))).allow).toBe(false)
    expect((await gateMcpCall(host({ task: { id: 't', title: '', sends: 0, aborted: true } }).h, 'g', call('search_mail'))).allow).toBe(false)
    expect((await gateMcpCall(host({ lookOnly: true }).h, 'g', call('search_mail'))).allow).toBe(false)
    expect((await gateMcpCall(host({ task: { id: 't', title: '', sends: 0, aborted: false, glance: true } }).h, 'g', call('search_mail'))).allow).toBe(false)
  })

  it('denies a call to a server that was turned off after the agent started', async () => {
    const t = host({ servers: [server({ enabled: false })] })
    expect((await gateMcpCall(t.h, 'g', call('search_mail'))).allow).toBe(false)
  })

  it('holds a call while paused, then decides it', async () => {
    const t = host({ paused: true })
    expect((await gateMcpCall(t.h, 'g', call('search_mail'))).allow).toBe(true)
  })

  it('a pause still on after the hold is a PAUSED denial', async () => {
    const t = host({ paused: true })
    t.h.holdWhilePaused = async () => {}
    const r = await gateMcpCall(t.h, 'g', call('search_mail'))
    expect(r.allow).toBe(false)
    expect(r.reason).toMatch(/^PAUSED/)
  })

  it('a call stopped while its card was up is denied', async () => {
    const t = host()
    t.h.ask = async () => {
      t.task!.aborted = true
      return 'approved'
    }
    expect((await gateMcpCall(t.h, 'g', call('send_email'))).allow).toBe(false)
  })

  it('shows the arguments on the card but logs only their length (rule 8)', async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ minLength: 8, maxLength: 40 }), fc.constantFrom('search_mail', 'send_email', 'unknown_tool'), async (secret, tool) => {
        const t = host({ servers: [server({ rule: 'ask' })] })
        await gateMcpCall(t.h, 'g', call(tool, { body: `X${secret}X` }))
        const logged = JSON.stringify(t.records)
        expect(logged).not.toContain(`X${secret}X`)
        expect(t.records.every((r) => r.action.kind === 'mcp' && r.action.argBytes === JSON.stringify({ body: `X${secret}X` }).length)).toBe(true)
        if (t.asks.length) expect(t.asks[0]!.preview).toContain(JSON.stringify(`X${secret}X`).slice(1, -1))
      }),
    )
  })
})
