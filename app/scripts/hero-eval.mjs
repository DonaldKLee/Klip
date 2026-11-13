#!/usr/bin/env node
/**
 * Hero-task eval on this Mac (docs/18-hero-eval.md, D66):
 *
 *   cd app && npm run hero:eval -- --runs 5 --yes-i-am-away-from-my-mac
 *
 * Builds the app, starts an unpackaged Klip with the eval switch, and waits for its report in
 * .local/hero-eval/<time>/. Klip moves the real mouse and types while it runs, so it refuses to start
 * without the flag. Esc stops the run in progress; Ctrl-C here, or quitting Klip, stops the eval.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const CONSENT_FLAG = '--yes-i-am-away-from-my-mac'
export const MAX_RUNS = 20
/** A typical run, and the most one can take (the policy's 15 minutes, a minute to stop, and the reset). */
export const TYPICAL_MIN_PER_RUN = 5
export const MAX_MIN_PER_RUN = 17

/** @returns {{ runs: number, consent: boolean, build: boolean, help: boolean } | { error: string }} */
export function parseArgs(argv) {
  const out = { runs: 5, consent: false, build: true, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === CONSENT_FLAG) out.consent = true
    else if (a === '--no-build') out.build = false
    else if (a === '--help' || a === '-h') out.help = true
    else if (a === '--runs' || a.startsWith('--runs=')) {
      const raw = a === '--runs' ? argv[++i] : a.slice('--runs='.length)
      const n = Number(raw)
      if (!Number.isInteger(n) || n < 1 || n > MAX_RUNS) return { error: `--runs takes a whole number from 1 to ${MAX_RUNS}` }
      out.runs = n
    } else return { error: `unknown option ${a}` }
  }
  return out
}

/** What the eval will do to this Mac, said before anything starts. */
export function warning(runs) {
  return [
    `Hero-task eval: ${runs} run${runs === 1 ? '' : 's'} on this Mac.`,
    'Klip will move your mouse, click and type, open Preview, your browser and Finder, submit a local practice form',
    'and move a practice PDF between folders in its own data folder. Nothing is sent off this Mac except what your AI app sends.',
    `It takes about ${runs * TYPICAL_MIN_PER_RUN} minutes, at most ${runs * MAX_MIN_PER_RUN}. Do not use the Mac meanwhile.`,
    'Quit Klip first. Esc stops the run in progress; Ctrl-C here stops the eval.',
  ].join('\n')
}

export function usage() {
  return `Usage: npm run hero:eval -- --runs N ${CONSENT_FLAG} [--no-build]\n\n${warning(5)}`
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-')

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if ('error' in args) {
    console.error(`${args.error}\n\n${usage()}`)
    process.exit(2)
  }
  if (args.help) {
    console.log(usage())
    return
  }
  if (!args.consent) {
    console.error(`Refusing to start: this moves the real mouse and types on this Mac.\nPass ${CONSENT_FLAG} when you are ready to leave it alone.\n\n${warning(args.runs)}`)
    process.exit(2)
  }
  const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const outDir = join(appDir, '..', '.local', 'hero-eval', stamp())
  mkdirSync(outDir, { recursive: true, mode: 0o700 })
  const configPath = join(outDir, 'config.json')
  writeFileSync(configPath, JSON.stringify({ runs: args.runs, outDir, consent: CONSENT_FLAG.slice(2) }, null, 2), { mode: 0o600 })

  console.log(`${warning(args.runs)}\n\nStarting in 10 seconds. Ctrl-C to cancel.`)
  await new Promise((r) => setTimeout(r, 10_000))

  const run = (cmd, argv, env) =>
    new Promise((res) => {
      const child = spawn(cmd, argv, { cwd: appDir, stdio: 'inherit', env: { ...process.env, ...env } })
      process.on('SIGINT', () => child.kill('SIGTERM'))
      child.on('exit', (code) => res(code ?? 1))
    })
  if (args.build && (await run('npx', ['electron-vite', 'build'], {})) !== 0) {
    console.error('The build failed; nothing was run.')
    process.exit(1)
  }
  const { default: electron } = await import('electron')
  const code = await run(electron, ['.', '--klip-hero-eval'], { KIROGO_HERO_EVAL: configPath })
  const report = join(outDir, 'report.md')
  if (!existsSync(report)) {
    console.error(`No report was written (Klip exited with ${code}). Is Klip already running? Quit it and try again. Log: ${join(outDir, 'eval.log')}`)
    process.exit(1)
  }
  console.log(`Report: ${report}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main()
