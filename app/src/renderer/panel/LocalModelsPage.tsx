/**
 * Settings → Local models (docs/22-local-models.md, D71): whether a model on this Mac is ready, a button to
 * get one, which kind of work uses it, and the fine print that says why. Optional: nothing here is needed
 * to use Klip, and nothing is downloaded until the user presses Download.
 */

import { useState } from 'react'
import type { AppSnapshot } from '@shared/ipc'
import {
  CHOICE_WORDS,
  DOWNLOAD_NOTE,
  FINE_PRINT,
  KIND_WORDS,
  PRIVACY_KINDS,
  RECOMMENDED,
  ROUTE_CHOICES,
  UNFIT_WORDS,
  isPrepared,
  modelFacts,
  preparedName,
  suitability,
  warnsOnCloud,
  warningFor,
  type PrivacyKind,
  type RouteChoice,
  SPEED_WARNING,
} from '@shared/local-models'

const COMPANY: Record<string, string> = { claude: 'Anthropic', codex: 'OpenAI', kiro: 'Amazon' }

/** The company behind the AI app this Mac is set to use, for the warning. */
export function companyOf(snap: AppSnapshot): string {
  return (snap.setup.selected && COMPANY[snap.setup.selected]) || 'your AI app’s company'
}

/** "Get a local model": an underlined link that opens this page, for places that mention privacy. */
export function GetLocalModelLink({ onOpen, children }: { onOpen: () => void; children: string }) {
  return (
    <button type="button" className="linkbtn linkbtn--underline" onClick={onOpen}>
      {children}
    </button>
  )
}

export function LocalModelsPage({ snap }: { snap: AppSnapshot }) {
  const l = snap.local
  const a = l.available
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState<PrivacyKind | null>(null)
  const installing = l.install?.step === 'downloading' || l.install?.step === 'preparing'
  const ready = a.models.filter((m) => suitability(m, { tools: true, vision: false }).ok)
  const company = companyOf(snap)

  const run = async (f: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setBusy(true)
    setError(null)
    const r = await f()
    setBusy(false)
    if (!r.ok) setError(r.error)
  }

  const choose = (kind: PrivacyKind, choice: RouteChoice) => {
    // Sending something private to the cloud is allowed, but not by accident.
    if (choice === 'agent' && warnsOnCloud(kind) && l.routes[kind] !== 'agent') return setAsking(kind)
    setAsking(null)
    void window.kirogo.setLocalRoute(kind, choice)
  }

  return (
    <>
      <p className="lwarn" role="note">
        {SPEED_WARNING}
      </p>
      <ul className="ilist">
        <li className="irow">
          <span className="irow__text">
            <span className="irow__label">{a.running ? (ready.length > 0 ? 'Ready' : 'Running, not ready for agents yet') : a.installed ? 'Ollama is installed but not running' : 'Ollama isn’t installed'}</span>
            <span className="irow__help" role="status">
              {a.running
                ? ready.length > 0
                  ? `${ready[0]!.name}: ${modelFacts(ready[0]!)} Your private work uses it.`
                  : a.models.length > 0
                    ? 'A model is installed, but it needs one step to work with agents. Make it ready below.'
                    : `No model yet. ${RECOMMENDED.name} is ${RECOMMENDED.sizeLabel}. ${RECOMMENDED.blurb}`
                : a.installed
                  ? 'Open Ollama and it will start.'
                  : 'Ollama runs models on your Mac. It’s free.'}
            </span>
          </span>
          {!a.installed && (
            <button type="button" className="btn btn--primary btn--small" onClick={() => void window.kirogo.openOllama('download')}>
              Install Ollama
            </button>
          )}
          {a.installed && !a.running && (
            <button type="button" className="btn btn--primary btn--small" onClick={() => void window.kirogo.openOllama('app')}>
              Open Ollama
            </button>
          )}
          {a.running && a.models.length === 0 && !installing && (
            <button type="button" className="btn btn--primary btn--small" disabled={busy} onClick={() => void run(() => window.kirogo.installLocalModel(RECOMMENDED.name))}>
              Install local model
            </button>
          )}
          <button type="button" className="linkbtn" onClick={() => void window.kirogo.refreshLocalModels()}>
            Check again
          </button>
        </li>
        {a.running && a.models.length === 0 && !installing && (
          <li className="irow irow--fact">
            <span className="irow__help">{DOWNLOAD_NOTE}</span>
          </li>
        )}
        {l.install && (
          <li className="irow irow--stack" role="status">
            <span className="irow__label">
              {l.install.step === 'downloading' ? `Downloading ${l.install.name}` : l.install.step === 'preparing' ? 'Making it ready for Klip' : l.install.step === 'done' ? `${l.install.name} is ready` : 'The download stopped'}
            </span>
            {(l.install.step === 'downloading' || l.install.step === 'preparing') && <progress className="lprogress" max={1} value={l.install.fraction ?? undefined} aria-label="Download progress" />}
            {l.install.message && <span className="irow__help">{l.install.message}</span>}
            {l.install.step === 'downloading' && (
              <button type="button" className="linkbtn" onClick={() => void window.kirogo.cancelLocalInstall()}>
                Cancel
              </button>
            )}
          </li>
        )}
        {error && (
          <li className="irow">
            <span className="section__error" role="alert">
              {error}
            </span>
          </li>
        )}
      </ul>

      {a.models.length > 0 && (
        <>
          <h3 className="ihead ihead--section">Models on this Mac</h3>
          <ul className="ilist">
            {a.models.map((m) => {
              const fit = suitability(m, { tools: true, vision: false })
              const copy = a.models.some((x) => x.name === preparedName(m.name))
              return (
                <li key={m.name} className="irow">
                  <span className="irow__text">
                    <span className="irow__label">{m.name}</span>
                    <span className="irow__help">
                      {modelFacts(m)} {!fit.ok && !isPrepared(m.name) && !copy ? UNFIT_WORDS[fit.reason] : ''}
                    </span>
                  </span>
                  {!fit.ok && fit.reason === 'small_window' && !isPrepared(m.name) && !copy && (
                    <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => void run(() => window.kirogo.prepareLocalModel(m.name))}>
                      Make it ready
                    </button>
                  )}
                  {fit.ok && (
                    <label className="irow__check">
                      <input type="radio" name="local-model" checked={l.model === m.name || (l.model === null && ready[0]?.name === m.name)} onChange={() => void window.kirogo.setLocalModel(m.name)} />
                      <span>Use</span>
                    </label>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}

      <h3 className="ihead ihead--section">What uses it</h3>
      <ul className="ilist">
        {PRIVACY_KINDS.map((k) => (
          <li key={k} className="irow irow--stack">
            <span className="irow__label" id={`lk-${k}`}>
              {KIND_WORDS[k].name}
            </span>
            <span className="irow__help">{KIND_WORDS[k].reason}</span>
            <fieldset className="segmented" aria-labelledby={`lk-${k}`}>
              <legend className="sr-only">{KIND_WORDS[k].name}</legend>
              {ROUTE_CHOICES.map((c) => (
                <label key={c} className="segmented__opt">
                  <input type="radio" name={`route-${k}`} checked={l.routes[k] === c} onChange={() => choose(k, c)} />
                  <span>{CHOICE_WORDS[c]}</span>
                </label>
              ))}
            </fieldset>
            {asking === k && (
              <p className="lwarn" role="alert">
                {warningFor(k, company)}{' '}
                <button type="button" className="linkbtn" onClick={() => setAsking(null)} autoFocus>
                  Keep it local
                </button>{' '}
                <button
                  type="button"
                  className="linkbtn linkbtn--danger"
                  onClick={() => {
                    setAsking(null)
                    void window.kirogo.setLocalRoute(k, 'agent')
                  }}
                >
                  Use my AI app anyway
                </button>
              </p>
            )}
            {l.routes[k] === 'agent' && warnsOnCloud(k) && asking !== k && <p className="lwarn lwarn--quiet">{warningFor(k, company)}</p>}
          </li>
        ))}
      </ul>

      <p className="fineprint">{FINE_PRINT}</p>
    </>
  )
}
