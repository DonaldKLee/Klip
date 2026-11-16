/**
 * First-run setup state and the checks behind it: which agent CLIs are installed and signed in,
 * whether the desktop tools (ghost-hands) are built and start, and whether macOS has allowed
 * Accessibility and Screen Recording. It owns the `Setup` the screens show. What a change means
 * for the ghosts (waking them, offering the practice task) is the controller's, through callbacks.
 */

import { execFile } from 'node:child_process'
import { app, desktopCapturer, shell, systemPreferences } from 'electron'
import type { BackendId, BackendInfo, Permissions, Setup } from '@shared/ipc'
import { CAUSE_MESSAGES, causeOf, foldSyncLine, type PrepareProgress } from '@shared/setup-view'
import { redactSecrets } from '@shared/text-budget'
import type { Backend } from './backends/types'
import { locateUv, prepareEnvironment, probe } from './ghost-hands'

/** After sending the user to System Settings, keep checking this long, or until both switches are on. */
export const PERMISSION_WATCH_MS = 5 * 60_000

const PERMISSION_URLS: Record<keyof Permissions, string> = {
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  screenRecording: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
}

export interface SetupWatchDeps {
  /** One probe per agent CLI: only `detect()` is used. */
  probes: Record<BackendId, Pick<Backend, 'detect'>>
  /** Tell the windows something changed. */
  emit(): void
  /** Readiness may have changed: ghosts wake or sleep, and the practice task may be offered. */
  readinessChanged(): void
  /** Every check ended: remember the chosen CLI, send the new state, learn each CLI's models and usage. */
  checked(selected: BackendId | null, backends: BackendInfo[]): void
  /** The permissions changed (after readinessChanged): the practice task may be waiting for them. */
  permissionsChanged(): void
}

export class SetupWatch {
  private setup: Setup
  /** The `uv` that runs ghost-hands, once found; null while it is missing. */
  uv: string | null = null
  private log = ''
  /** One check at a time: a second call while one runs (the setup screen re-checks every 3 s) joins it. */
  private rechecking: Promise<void> | null = null
  /** After sending the user to System Settings: keep checking until this time, or until allowed. */
  private watchUntil = 0

  constructor(
    initial: Setup,
    private readonly d: SetupWatchDeps,
  ) {
    this.setup = initial
  }

  get state(): Setup {
    return this.setup
  }

  patch(p: Partial<Setup>): void {
    this.setup = { ...this.setup, ...p }
  }

  /** Watching the permissions after a trip to System Settings. */
  get watchingPermissions(): boolean {
    return Date.now() < this.watchUntil
  }

  isReady(): boolean {
    const s = this.setup
    const backend = s.backends.find((b) => b.id === s.selected)
    return Boolean(backend?.installed && !backend.problem && !s.ghostHandsProblem && s.disclosureAccepted)
  }

  /** macOS lets helpers see and use the screen. Chat works without it. */
  screenAllowed(): boolean {
    const p = this.setup.permissions
    return Boolean(p?.accessibility && p.screenRecording)
  }

  async recheck(promptForPermissions = false): Promise<void> {
    if (this.rechecking) {
      const running = this.rechecking
      if (!promptForPermissions) return running
      await running
    }
    const run = this.runRecheck(promptForPermissions)
    this.rechecking = run
    try {
      await run
    } finally {
      if (this.rechecking === run) this.rechecking = null
    }
  }

  private async runRecheck(promptForPermissions: boolean): Promise<void> {
    this.patch({ checking: true })
    this.d.emit()
    const backends = await Promise.all(Object.values(this.d.probes).map((b) => b.detect()))
    let selected = this.setup.selected
    const usable = (id: BackendId | null) => backends.some((b) => b.id === id && b.installed && !b.problem)
    if (!usable(selected)) selected = backends.find((b) => b.installed && !b.problem)?.id ?? selected ?? backends.find((b) => b.installed)?.id ?? 'kiro'

    let permissions: Permissions | null = null
    let ghostHandsProblem: string | null = null
    let ghostHandsCause: Setup['ghostHandsCause'] = null
    const uv = locateUv()
    if ('problem' in uv) {
      ghostHandsProblem = uv.problem
      this.uv = null
    } else {
      this.uv = uv.path
      const built = await this.prepareTools(uv.path)
      if (!built.ok) {
        ghostHandsCause = causeOf(built.output)
        ghostHandsProblem = CAUSE_MESSAGES[ghostHandsCause]
        this.log = redactSecrets(built.output)
      } else {
        try {
          permissions = (await probe(uv.path, promptForPermissions)).permissions
        } catch (err) {
          const detail = err instanceof Error ? err.message : String(err)
          ghostHandsCause = causeOf(detail)
          ghostHandsProblem = CAUSE_MESSAGES[ghostHandsCause]
          this.log = redactSecrets(detail)
        }
      }
    }
    this.patch({ checking: false, backends, selected, permissions, ghostHandsProblem, ghostHandsCause, ghostHandsProgress: null })
    this.d.checked(selected, backends)
  }

  /**
   * Build the Python environment, showing progress only when there is something to build. The
   * snapshot gets at most one update every 250 ms; an environment that is up to date shows nothing.
   */
  private async prepareTools(uv: string): Promise<{ ok: true } | { ok: false; output: string }> {
    let progress: PrepareProgress | null = null
    let startedAt = 0
    let lastEmit = 0
    return prepareEnvironment(uv, (line) => {
      const next = foldSyncLine(progress, line)
      if (!next) return
      const changed = !progress || progress.phase !== next.phase || progress.done !== next.done || progress.total !== next.total
      progress = next
      if (!startedAt) startedAt = Date.now()
      const now = Date.now()
      if (changed && (now - lastEmit >= 250 || next.phase !== 'install')) {
        lastEmit = now
        this.patch({ ghostHandsProgress: { ...next, startedAt } })
        this.d.emit()
      }
    })
  }

  /** The last lines of what went wrong setting up the desktop tools, redacted. Fetched on request, never in the snapshot. */
  setupLog(): string {
    return this.log
  }

  async openPermissionSettings(kind: keyof Permissions): Promise<void> {
    // Klip notices the switch being flipped by itself, even with its windows closed.
    this.watchUntil = Date.now() + PERMISSION_WATCH_MS
    // Asking from Klip itself (not only its Python helper) puts "Klip" in the list in System Settings and
    // shows macOS's own prompt, so the user only flips a switch.
    if (app.isPackaged) await this.askMacFromKlip(kind)
    if (this.uv) await probe(this.uv, kind).catch(() => undefined)
    await shell.openExternal(PERMISSION_URLS[kind])
  }

  private async askMacFromKlip(kind: keyof Permissions): Promise<void> {
    try {
      if (kind === 'accessibility') systemPreferences.isTrustedAccessibilityClient(true)
      // Asking for a screen picture is what makes macOS list the app under Screen Recording.
      else await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } })
    } catch {
      // The helper's own request and the Settings page below still work.
    }
  }

  /**
   * For a switch that is on in System Settings but still reads "off": an app that was rebuilt or moved
   * leaves a stale entry. Clearing it and asking again gives a fresh one.
   */
  async resetPermissions(): Promise<void> {
    if (app.isPackaged) {
      for (const service of ['Accessibility', 'ScreenCapture']) {
        await new Promise<void>((done) => execFile('/usr/bin/tccutil', ['reset', service, 'dev.kirogo.app'], () => done()))
      }
    }
    await this.refreshPermissions()
    await this.openPermissionSettings(this.setup.permissions?.accessibility ? 'screenRecording' : 'accessibility')
  }

  /** Just the macOS permissions, without the rest of setup's checks. Stops watching once both are on. */
  async refreshPermissions(): Promise<void> {
    if (!this.uv) return
    const watching = this.watchingPermissions
    const permissions = (await probe(this.uv).catch(() => null))?.permissions
    if (!permissions) return
    if (permissions.accessibility && permissions.screenRecording) this.watchUntil = 0
    const p = this.setup.permissions
    if (p?.accessibility === permissions.accessibility && p.screenRecording === permissions.screenRecording) return
    this.patch({ permissions })
    this.d.readinessChanged()
    this.d.permissionsChanged()
    // One done: go straight to the other, so it's one trip through Settings.
    if (watching && permissions.accessibility !== permissions.screenRecording) void this.openPermissionSettings(permissions.accessibility ? 'screenRecording' : 'accessibility')
  }
}
