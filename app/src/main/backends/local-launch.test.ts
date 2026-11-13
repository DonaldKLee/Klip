import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { codexArgs, codexLocalConfig } from './codex'
import { claudeArgs, claudeLocalEnv } from './claude'
import type { LocalTarget, TurnContext } from './types'

const local: LocalTarget = { baseUrl: 'http://127.0.0.1:11434', model: 'klip-gemma4:12b' }
const ctx = (over: Partial<TurnContext> = {}): TurnContext => ({
  cwd: '/tmp/x',
  mcp: { name: 'ghost-hands', command: '/bin/uv', args: ['run'], env: { KIROGO_TOKEN_FILE: '/tmp/token' } },
  ghostName: 'Pumpkin',
  pace: 'balanced',
  model: 'claude-sonnet-4-6',
  ...over,
})

describe('Claude Code on a model on this Mac', () => {
  it('points every model role at the local model and blanks the key and login', () => {
    const env = claudeLocalEnv(local)
    expect(env.ANTHROPIC_BASE_URL).toBe('http://127.0.0.1:11434')
    expect(env.ANTHROPIC_AUTH_TOKEN).toBe('ollama')
    expect(env.ANTHROPIC_API_KEY).toBe('')
    for (const k of ['ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL']) expect(env[k]).toBe('klip-gemma4:12b')
    expect(env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC).toBe('1')
    expect(env.DISABLE_TELEMETRY).toBe('1')
  })

  it('uses the local model name, not the pace’s or the picked cloud model, and keeps every safety argument', () => {
    const cloud = claudeArgs(ctx(), '/tmp/mcp.json', 'ghost-hands', null)
    const on = claudeArgs(ctx({ local }), '/tmp/mcp.json', 'ghost-hands', null)
    expect(on[on.indexOf('--model') + 1]).toBe('klip-gemma4:12b')
    expect(on.filter((a) => a === '--model')).toHaveLength(1)
    expect(on.filter((a) => a !== 'klip-gemma4:12b' && a !== 'claude-sonnet-4-6')).toEqual(cloud.filter((a) => a !== 'claude-sonnet-4-6' && a !== 'klip-gemma4:12b'))
    expect(on).toContain('--strict-mcp-config')
    expect(on.some((a) => a.startsWith('--tools='))).toBe(true)
  })

  it('holds no secret, only the local address (property)', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z][a-z0-9]{0,10}(:[a-z0-9]{1,6})?$/), (model) => {
        const env = claudeLocalEnv({ baseUrl: 'http://127.0.0.1:11434', model })
        // Apart from the model's own name, nothing in it looks like a key, a bearer token or a cloud address.
        const fixed = Object.entries(env).filter(([, v]) => v !== model)
        for (const [, v] of fixed) expect(v).not.toMatch(/sk-|bearer/i)
        expect(Object.values(env).join(' ')).not.toMatch(/https:\/\//)
        expect(env.ANTHROPIC_API_KEY).toBe('')
      }),
    )
  })
})

describe('Codex on a model on this Mac', () => {
  it('defines a provider on the command line that points at /v1 on this Mac with the Responses format', () => {
    expect(codexLocalConfig(local)).toEqual([
      'model_provider="klip_local"',
      'model_providers.klip_local.name="A model on this Mac"',
      'model_providers.klip_local.base_url="http://127.0.0.1:11434/v1"',
      'model_providers.klip_local.wire_api="responses"',
    ])
    expect(codexLocalConfig({ ...local, baseUrl: 'http://127.0.0.1:11434/' })[2]).toBe('model_providers.klip_local.base_url="http://127.0.0.1:11434/v1"')
  })

  it('passes the local model with -m and the provider with -c, ignores the user’s own config, and keeps the safety settings', () => {
    const args = codexArgs(ctx({ local, ephemeral: true }), null, 'hello')
    expect(args[args.indexOf('-m') + 1]).toBe('klip-gemma4:12b')
    expect(args.filter((a) => a === '-m')).toHaveLength(1)
    expect(args).toContain('--ignore-user-config')
    expect(args).toContain('sandbox_mode="read-only"')
    expect(args).toContain('approval_policy="never"')
    expect(args).toContain('model_provider="klip_local"')
    expect(args.indexOf('--')).toBeGreaterThan(args.indexOf('model_provider="klip_local"'))
    expect(args.at(-1)).toContain('hello')
  })

  it('without a local target the arguments are exactly as before', () => {
    const args = codexArgs(ctx(), null, 'hello')
    expect(args.some((a) => a.includes('klip_local'))).toBe(false)
    expect(args[args.indexOf('-m') + 1]).toBe('claude-sonnet-4-6')
  })
})
