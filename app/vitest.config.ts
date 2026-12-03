import { resolve } from 'node:path'
import { cpus } from 'node:os'
import { defineConfig } from 'vitest/config'

// Cap the worker pool so the suite never spawns one process per test file. With 150+ files the
// default pool exhausted the macOS GitHub runner's process limit and failed the release build with
// EAGAIN ("spawn node"), which stopped every .dmg from shipping. A bounded fork pool keeps per-file
// isolation (the property/policy/state-machine tests need their own module state) while reusing a
// fixed set of workers. Falls back to a small number on a single-core machine.
const maxForks = Math.max(2, Math.min(6, cpus().length))

export default defineConfig({
  resolve: { alias: { '@shared': resolve(__dirname, 'src/shared') } },
  test: {
    // Component tests (.tsx) name their own DOM with a `@vitest-environment happy-dom` comment; everything else runs in Node.
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
    pool: 'forks',
    poolOptions: { forks: { minForks: 1, maxForks } },
  },
})
