/**
 * A screen that throws while rendering would otherwise leave the whole window blank. This
 * catches it, says so in plain words, and offers a way back. The message shown is the error's
 * own text only, cut short; nothing from the agent's output is rendered here.
 */

import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  error: Error | null
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Klip screen crashed:', error, info.componentStack)
  }

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="crash" role="alert" style={{ padding: 24, display: 'grid', gap: 12, maxWidth: 520, margin: '12vh auto 0' }}>
        <h2 style={{ margin: 0 }}>Something went wrong showing this screen</h2>
        <p style={{ margin: 0 }}>Your agents and any running task are not affected. Try again, or reload Klip’s window.</p>
        <p style={{ margin: 0, opacity: 0.7, fontSize: 12, wordBreak: 'break-word' }}>{error.message.slice(0, 300)}</p>
        <p style={{ display: 'flex', gap: 8, margin: 0 }}>
          <button type="button" className="btn btn--secondary btn--small" onClick={() => this.setState({ error: null })}>
            Try again
          </button>
          <button type="button" className="btn btn--primary btn--small" onClick={() => window.location.reload()}>
            Reload
          </button>
        </p>
      </div>
    )
  }
}
