/** Types for hero-eval.mjs, so its pure parts can be tested from Vitest. */
export declare const CONSENT_FLAG: '--yes-i-am-away-from-my-mac'
export declare const MAX_RUNS: number
export declare const TYPICAL_MIN_PER_RUN: number
export declare const MAX_MIN_PER_RUN: number
export declare function parseArgs(argv: string[]): { runs: number; consent: boolean; build: boolean; help: boolean } | { error: string }
export declare function warning(runs: number): string
export declare function usage(): string
