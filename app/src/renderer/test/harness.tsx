/**
 * Component test helpers: a fake `window.kirogo` whose every method is a recorded stub, and a
 * `render` that mounts a component in the DOM and flushes effects. Nothing here touches the
 * network, the real clipboard, or a timer that outlives the test.
 */
import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { vi } from 'vitest'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

export type Calls = Array<{ method: string; args: unknown[] }>

/** Installs the stub. Every method records its call and resolves to `undefined`, unless `returns` gives it a value. */
export function installKirogo(returns: Record<string, unknown> = {}): { calls: Calls; called: (method: string) => unknown[][] } {
  const calls: Calls = []
  const stub = new Proxy(
    {},
    {
      get: (_t, prop: string) => {
        if (prop.startsWith('on')) return () => () => undefined
        return (...args: unknown[]) => {
          calls.push({ method: prop, args })
          return Promise.resolve(returns[prop])
        }
      },
    },
  )
  ;(window as unknown as { kirogo: unknown }).kirogo = stub
  return { calls, called: (m) => calls.filter((c) => c.method === m).map((c) => c.args) }
}

export interface Mounted {
  container: HTMLElement
  root: Root
  rerender(el: ReactElement): Promise<void>
  unmount(): Promise<void>
}

export async function render(el: ReactElement): Promise<Mounted> {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => root.render(el))
  return {
    container,
    root,
    rerender: async (next) => act(async () => root.render(next)),
    unmount: async () => {
      await act(async () => root.unmount())
      container.remove()
    },
  }
}

/** A key press on an element, with modifiers, flushed through React. */
export async function press(el: Element, key: string, mods: { meta?: boolean; shift?: boolean } = {}): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, metaKey: mods.meta, shiftKey: mods.shift, bubbles: true, cancelable: true }))
  })
}

export async function click(el: Element): Promise<void> {
  await act(async () => {
    ;(el as HTMLElement).click()
  })
}

export const noop = vi.fn()
