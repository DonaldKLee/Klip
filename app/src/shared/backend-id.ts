/** Leaf module: the agent CLI ids. Kept out of ipc.ts so other shared modules can import it without a cycle. */
export const BACKEND_IDS = ['kiro', 'claude', 'codex'] as const
export type BackendId = (typeof BACKEND_IDS)[number]
