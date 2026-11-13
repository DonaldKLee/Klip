/**
 * Development aid, loaded only from an unpackaged build started by `npm run hero:eval` (D66,
 * docs/18-hero-eval.md): runs the hero task N times on this Mac and writes a scored report. It is not
 * reachable from a packaged build, from the agent CLI or from any renderer: index.ts imports it only when
 * the app is unpackaged, KIROGO_HERO_EVAL names a config file and Electron was started with
 * --klip-hero-eval, and this module checks all of it again. It answers approval cards only through
 * Controller.resolveApproval, the panel's own path, and only for its own form's Submit; it changes no
 * policy rule and no setting.
 */
import { execFile } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { app, shell } from 'electron'
import type { ActivityItem } from '@shared/ipc'
import { isInside, parseHeroConfig, renderHeroReport, type HeroRun } from '@shared/hero-eval'
import type { Controller } from './controller'
import { checkFiling, heroEvalRoot, removeFixtures, resetRun, type HeroFixture } from './hero-eval-fixture'
import { runHeroEval as runLoop, type EvalHost, type GhostView } from './hero-eval-loop'
import { startFormServer } from './hero-eval-server'

export const HERO_EVAL_SWITCH = '--klip-hero-eval'

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Whether this process may run the eval at all. */
export function heroEvalEnabled(): boolean {
  return !app.isPackaged && typeof process.env.KIROGO_HERO_EVAL === 'string' && process.argv.includes(HERO_EVAL_SWITCH)
}

function readAudit(dbFile: string, sessionId: string, since: number): ActivityItem[] {
  const db = new DatabaseSync(dbFile, { readOnly: true })
  try {
    const rows = db.prepare('SELECT item FROM actions WHERE at >= ? ORDER BY at ASC').all(since) as Array<{ item: string }>
    return rows.flatMap((r) => {
      try {
        const it = JSON.parse(r.item) as ActivityItem
        return it.sessionId === sessionId ? [it] : []
      } catch {
        return []
      }
    })
  } finally {
    db.close()
  }
}

function controllerHost(c: Controller, dbFile: string): EvalHost {
  const ghostOf = (id: string) => c.snapshot().sessions.find((s) => s.id === id)
  return {
    prepareGhost() {
      const snap = c.snapshot()
      const backend = snap.setup.backends.find((b) => b.id === snap.setup.selected)
      if (!backend?.installed || backend.problem || snap.setup.ghostHandsProblem || !snap.setup.disclosureAccepted) return { error: 'Klip is not set up: pick an AI app and finish setup first.' }
      if (!snap.setup.permissions?.accessibility || !snap.setup.permissions.screenRecording) return { error: 'macOS has not allowed Klip Accessibility and Screen Recording.' }
      // Like the practice task: an idle Errands agent, else a new one. Its settings are not changed.
      const idle = snap.sessions.find((s) => s.template === 'errands' && !s.taskRunning && !s.lookOnly && s.mode === 'ask_risky')
      const created = idle ? null : (c.createGhost(false, 'errands')?.id ?? null)
      // A new agent starts with Remote control off; the eval's own agent needs it on, like the practice task.
      if (created) c.setGhostLookOnly(created, false)
      const id = idle?.id ?? created
      if (!id) return { error: 'Klip already has the most agents it can. Close one so the eval can add an Errands agent.' }
      const v = ghostOf(id)
      if (!v || v.lookOnly || v.mode !== 'ask_risky') return { error: 'The eval agent is not on Ask before important steps with Remote control on.' }
      return { id }
    },
    newChat: (id) => c.newChat(id),
    send: (id, prompt) => c.sendPrompt(id, prompt, {}),
    view(id): GhostView | null {
      const v = ghostOf(id)
      if (!v) return null
      const ghost = [...v.messages].reverse().find((m) => m.role === 'ghost')
      const lastSystem = [...v.messages].reverse().find((m) => m.role === 'system')
      return { taskRunning: v.taskRunning, approval: v.approval, reply: ghost?.text ?? '', error: !v.taskRunning && Boolean(lastSystem?.text.startsWith('The agent stopped')) }
    },
    approve: (requestId) => c.resolveApproval(requestId, true),
    stop: (id) => c.stop(id),
    audit: (id, since) => readAudit(dbFile, id, since),
    async open(f: HeroFixture, formUrl: string) {
      // Opening files and a page: no synthesized input. Finder first, the form last so it is in front.
      await shell.openPath(f.dir)
      await sleep(1000)
      await new Promise<void>((r) => execFile('/usr/bin/open', ['-a', 'Preview', f.receipt], () => r()))
      await sleep(1500)
      await shell.openExternal(formUrl)
      await sleep(2500)
    },
  }
}

export async function runHeroEval(c: Controller): Promise<void> {
  if (!heroEvalEnabled()) return
  const configPath = process.env.KIROGO_HERO_EVAL!
  let config
  try {
    config = parseHeroConfig(JSON.parse(readFileSync(configPath, 'utf8')))
  } catch {
    config = null
  }
  // The report may only go inside the repo's .local/hero-eval/.
  const allowedOut = join(resolve(app.getAppPath(), '..'), '.local', 'hero-eval')
  if (!config || !isInside(config.outDir, allowedOut)) {
    console.error('hero-eval: config missing, without consent, or outside .local/hero-eval; not running')
    app.quit()
    return
  }
  const { outDir, runs } = config
  mkdirSync(outDir, { recursive: true, mode: 0o700 })
  const log = (line: string) => {
    const text = `${new Date().toISOString()} ${line}\n`
    process.stdout.write(`hero-eval: ${line}\n`)
    appendFileSync(join(outDir, 'eval.log'), text)
  }
  const startedAt = Date.now()
  const write = (done: HeroRun[], stoppedEarly?: string) => {
    writeFileSync(join(outDir, 'runs.json'), JSON.stringify(done, null, 2))
    writeFileSync(join(outDir, 'report.md'), renderHeroReport(done, { startedAt, runsAsked: runs, ...(stoppedEarly ? { stoppedEarly } : {}) }))
  }
  const userData = app.getPath('userData')
  const root = heroEvalRoot(userData)
  const server = await startFormServer()
  try {
    // Setup checks run at start-up; give them a moment before deciding Klip is not ready.
    await sleep(8000)
    const result = await runLoop(runs, outDir, {
      host: controllerHost(c, join(userData, 'kirogo.db')),
      now: () => Date.now(),
      sleep,
      reset: (run, items) => resetRun(root, run, items),
      checkFiling,
      form: server,
      log,
      onRun: (done) => write(done),
    })
    write(result.runs, result.stoppedEarly)
    log(`report: ${join(outDir, 'report.md')}`)
  } catch (err) {
    log(`stopped: ${err instanceof Error ? err.message : String(err)}`)
  } finally {
    await server.close()
    removeFixtures(root)
    app.quit()
  }
}
