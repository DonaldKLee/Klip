/**
 * Models on this Mac (D71, docs/22-local-models.md): what Ollama has, which work may run on it,
 * which model, and a download in progress. Ollama is asked on loopback only. Moved out of the
 * controller as it was.
 */
import type { LocalInstallView, LocalView } from '@shared/ipc'
import { isModelName, isPrivacyKind, isRouteChoice, NO_LOCAL, OLLAMA_DOWNLOAD_URL, type Availability, type LocalPrefs } from '@shared/local-models'
import { shell } from 'electron'
import type { Ollama } from './ollama'

export interface LocalDeps {
  ollama: Ollama
  savePrefs(prefs: LocalPrefs): void
  emit(): void
}

export class LocalModels {
  /** What Ollama has. Never persisted: it is a fact about the machine. */
  available: Availability = NO_LOCAL
  private checkedAt: number | null = null
  private install: LocalInstallView | null = null
  private abort: AbortController | null = null

  constructor(
    public prefs: LocalPrefs,
    private readonly d: LocalDeps,
  ) {}

  view(isDefault: boolean): LocalView {
    return { available: this.available, routes: this.prefs.routes, model: this.prefs.model, install: this.install, checkedAt: this.checkedAt, isDefault }
  }

  async refresh(): Promise<void> {
    this.available = await this.d.ollama.status()
    this.checkedAt = Date.now()
    this.d.emit()
  }

  setRoute(kind: unknown, choice: unknown): void {
    if (!isPrivacyKind(kind) || !isRouteChoice(choice)) return
    this.prefs = { ...this.prefs, routes: { ...this.prefs.routes, [kind]: choice } }
    this.d.savePrefs(this.prefs)
    this.d.emit()
  }

  setModel(name: unknown): void {
    if (name !== null && !isModelName(name)) return
    this.prefs = { ...this.prefs, model: name }
    this.d.savePrefs(this.prefs)
    this.d.emit()
  }

  /** Download a model, then make Klip's copy of it. Only the user's Download click gets here (D71). */
  async installModel(name: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isModelName(name)) return { ok: false, error: 'That is not a model name.' }
    if (this.install && (this.install.step === 'downloading' || this.install.step === 'preparing')) return { ok: false, error: 'A download is already running.' }
    const ctrl = new AbortController()
    this.abort = ctrl
    const set = (v: LocalInstallView | null) => {
      this.install = v
      this.d.emit()
    }
    set({ name, step: 'downloading', fraction: null, message: null })
    let lastEmit = 0
    const pulled = await this.d.ollama.pull(
      name,
      (p) => {
        // Many progress lines a second: send the screen a few times a second.
        if (Date.now() - lastEmit < 250) return
        lastEmit = Date.now()
        set({ name, step: 'downloading', fraction: p.fraction, message: p.status || null })
      },
      ctrl.signal,
    )
    this.abort = null
    if (!pulled.ok) {
      set({ name, step: 'error', fraction: null, message: pulled.error })
      return pulled
    }
    set({ name, step: 'preparing', fraction: null, message: null })
    const made = await this.d.ollama.prepare(name)
    await this.refresh()
    if (!made.ok) {
      set({ name, step: 'error', fraction: null, message: made.error })
      return made
    }
    set({ name, step: 'done', fraction: 1, message: null })
    return { ok: true }
  }

  cancelInstall(): void {
    this.abort?.abort()
  }

  async prepare(name: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isModelName(name)) return { ok: false, error: 'That is not a model name.' }
    const made = await this.d.ollama.prepare(name)
    await this.refresh()
    return made.ok ? { ok: true } : made
  }

  openOllama(what: unknown): void {
    if (what === 'download') void shell.openExternal(OLLAMA_DOWNLOAD_URL)
    else if (what === 'app') void shell.openPath('/Applications/Ollama.app')
  }
}
