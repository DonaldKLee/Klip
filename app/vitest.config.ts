import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@shared': resolve(__dirname, 'src/shared') } },
  test: {
    // Component tests (.tsx) name their own DOM with a `@vitest-environment happy-dom` comment; everything else runs in Node.
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
    // The fork pool is bounded with --maxWorkers on the command line (see the `test` script), not
    // here: this Vitest build's typed config does not expose `poolOptions`. Without a cap, 150+ test
    // files spawn one process each and exhaust the macOS CI runner's process limit (EAGAIN / "spawn
    // node"), which blocked every .dmg release.
    pool: 'forks',
    // Each worker gets its own OS temp dir, so tests that write under os.tmpdir() never see each
    // other's files. Without this, the habit privacy sentinel (which scans the temp dir for leaks)
    // caught a sibling test's sentinel file under parallel runs and flaked.
    setupFiles: ['./src/test/tmpdir-per-worker.ts'],
    // The property-based suites (fast-check) run thousands of inputs per test. With the pool capped,
    // several share each worker's CPU, and the default 5 s per-test limit occasionally tripped on a
    // loaded CI runner even though the logic is correct. 20 s gives the heaviest property test room
    // without masking a genuine hang.
    testTimeout: 20_000,
    // Some beforeEach hooks rebuild a fresh userData dir and dynamically import the controller; under
    // a loaded pool the default 10 s was occasionally too tight. 30 s matches testTimeout's headroom.
    hookTimeout: 30_000,
  },
})
