import type { AppSnapshot } from '@shared/ipc'

/** Everything the ghost needs before it can chat. macOS permissions wait until it needs the screen. Mirrors Controller.isReady. */
export function isReady(s: AppSnapshot): boolean {
  const setup = s.setup
  const backend = setup.backends.find((b) => b.id === setup.selected)
  return Boolean(backend?.installed && !backend.problem && !setup.ghostHandsProblem && setup.disclosureAccepted)
}
