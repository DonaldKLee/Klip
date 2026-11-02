import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { describeUse, energyFor, parseClaudeRateLimit, parseClaudeUsageText, parseCodexRateLimits, parseKiroUsage, shownWindow, usedNow } from '@shared/usage'

// Recorded from the installed CLIs on Oct 30, 2026: kiro-cli 2.37 (`/usage`), Claude Code
// 2.1.316 (`-p /usage` and a stream-json turn), codex 0.161 (app-server rateLimits/read).
// Account ids and session ids are left out.
const fixture = (name: string) => readFileSync(join(__dirname, '__fixtures__', name), 'utf8')
const OCT_30 = new Date(2026, 9, 30, 17).getTime()

describe('usage parsers with recorded CLI output', () => {
  it('reads Kiro CLI credits from /usage stream-json', () => {
    const r = parseKiroUsage(fixture('kiro-usage.jsonl'), OCT_30)!
    expect(r.windows).toHaveLength(1)
    expect(r.windows[0]).toMatchObject({ id: 'credits', label: 'Monthly credits', usedPercent: 50.9 })
    expect(new Date(r.windows[0]!.resetsAt!).getDate()).toBe(1)
    expect(r.plan).toBe('KIRO STUDENT')
    expect(r.limited).toBe(false)
  })

  it('reads the same text without stream-json', () => {
    const r = parseKiroUsage('Estimated Usage | resets on 2026-12-01 | KIRO STUDENT\nCredits (475.69 of 1000 covered in plan), 47.6%\n', OCT_30)!
    expect(r.windows[0]!.usedPercent).toBe(47.6)
    expect(energyFor(usedNow({ agent: 'kiro', fetchedAt: 0, error: null, ...r }, OCT_30))).toBe('energetic')
  })

  it('reads Claude Code’s 5-hour and weekly limits from /usage, with exact reset times', () => {
    const r = parseClaudeUsageText(fixture('claude-usage.json'), OCT_30)!
    expect(r.windows.map((w) => [w.id, w.label, w.usedPercent, w.minutes])).toEqual([
      ['five_hour', '5-hour limit', 12, 300],
      ['seven_day', 'Weekly limit', 59, 10080],
    ])
    // "resets Nov 1 at 7:40pm (America/Vancouver)" is that wall-clock time in Vancouver,
    // whatever its UTC offset is that day (the system's time zone rules decide).
    const inVancouver = (t: number) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Vancouver', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(t)
    expect(inVancouver(r.windows[0]!.resetsAt!)).toBe('Nov 1, 7:40 PM')
    expect(inVancouver(r.windows[1]!.resetsAt!)).toBe('Nov 2, 11:00 PM')
    expect(r.windows[0]!.resetsText).toBeNull()
    // The battery follows the 5-hour limit while the weekly one isn't about to run out.
    const report = { agent: 'claude' as const, fetchedAt: 0, error: null, ...r }
    expect(shownWindow(report, OCT_30)!.id).toBe('five_hour')
    expect(energyFor(usedNow(report, OCT_30))).toBe('energetic')
    expect(describeUse(shownWindow(report, OCT_30)!, OCT_30)).toMatch(/^88% of the 5-hour limit left\. Back to 100% .+\.$/)
  })

  it('reads Claude Code’s rate_limit_event from a turn', () => {
    const r = parseClaudeRateLimit(JSON.parse(fixture('claude-rate-limit-event.json')))!
    expect(r.windows.map((w) => [w.id, w.usedPercent, w.resetsAt])).toEqual([
      ['five_hour', 12, 1793587200_000],
      ['seven_day', 59, 1793685600_000],
    ])
    expect(r.limited).toBe(false)
  })

  it('reads Codex’s rate limits from the app-server', () => {
    const r = parseCodexRateLimits(JSON.parse(fixture('codex-rate-limits.json')).result)!
    expect(r.windows).toEqual([{ id: 'primary', label: 'Monthly limit', minutes: 43200, usedPercent: 23, resetsAt: 1795418094_000, resetsText: null }])
    expect(r.plan).toBe('free')
    expect(r.limited).toBe(false)
  })

  it('treats a reached limit as exhausted', () => {
    const codex = parseCodexRateLimits({ rateLimits: { primary: { usedPercent: 40, windowDurationMins: 300, resetsAt: null }, rateLimitReachedType: 'rate_limit_reached' } })!
    expect(codex.limited).toBe(true)
    const claude = parseClaudeRateLimit({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: 1 } })!
    expect(claude.limited).toBe(true)
    expect(energyFor(usedNow({ agent: 'claude', fetchedAt: 0, error: null, ...claude }, 0))).toBe('exhausted')
  })
})
