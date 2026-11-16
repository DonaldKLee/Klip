// @vitest-environment happy-dom
/**
 * The panel's snapshot hook recovers when a full fetch fails: a failed fetch must not leave it
 * ignoring every later tail it cannot place, which could hide a new approval card.
 */
import { act } from 'react'
import { describe, expect, it } from 'vitest'
import type { AppSnapshot } from '@shared/ipc'
import { render } from '../test/harness'
import { useSnapshot } from './useSnapshot'

const full = (n: number): AppSnapshot => ({ sessions: [], tailBase: n, marker: n }) as unknown as AppSnapshot
/** A tail with no base the panel holds, so the hook has to fetch the whole snapshot. */
const unplaceable = { sessions: [{ id: 'a', chatId: 'c', messages: [], messagesFrom: 50 }], tailBase: 99 } as unknown as AppSnapshot

function Probe({ onValue }: { onValue: (s: AppSnapshot | null) => void }) {
  onValue(useSnapshot())
  return null
}

describe('useSnapshot', () => {
  it('keeps trying after a full fetch fails, and shows the next one that succeeds', async () => {
    let push: (s: AppSnapshot) => void = () => undefined
    const answers: Array<() => Promise<AppSnapshot>> = [
      () => Promise.reject(new Error('first load failed')),
      () => Promise.reject(new Error('refetch failed')),
      () => Promise.reject(new Error('retry failed')),
      () => Promise.resolve(full(7)),
    ]
    let fetches = 0
    ;(window as unknown as { kirogo: unknown }).kirogo = {
      getSnapshot: () => (answers[fetches++] ?? (() => Promise.resolve(full(8))))(),
      onSnapshot: (cb: (s: AppSnapshot) => void) => {
        push = cb
        return () => undefined
      },
    }
    let seen: AppSnapshot | null = null
    const m = await render(<Probe onValue={(s) => (seen = s)} />)
    // The first load and its refetch and one retry all failed. Nothing is shown yet.
    expect(fetches).toBe(3)
    expect(seen).toBeNull()
    // A later tail that does not fit must start a new fetch, not be ignored.
    await act(async () => push(unplaceable))
    expect(fetches).toBe(4)
    expect((seen as unknown as { marker: number } | null)?.marker).toBe(7)
    await m.unmount()
  })
})
