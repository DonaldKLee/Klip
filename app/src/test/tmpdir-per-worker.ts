// Give each Vitest worker its own OS temp directory, so tests that write under `os.tmpdir()`
// (habit disks, routine files, the privacy sentinel scan) never see each other's files. With the
// shared system temp dir, a file one test wrote would show up in another test's directory listing
// while both run in parallel, which flaked the habit privacy sentinel (it scans the temp dir for
// leaks and caught a sibling test's sentinel) and could race file reads. Setting TMPDIR before any
// test module loads makes `os.tmpdir()` resolve to a per-worker path for the whole run.
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import fc from 'fast-check'

const worker = process.env.VITEST_POOL_ID ?? process.env.VITEST_WORKER_ID ?? String(process.pid)
const dir = join(tmpdir(), `klip-vitest-${worker}`)
mkdirSync(dir, { recursive: true })
// os.tmpdir() reads these env vars (TMPDIR on macOS/Linux, TEMP/TMP on Windows).
process.env.TMPDIR = dir
process.env.TMP = dir
process.env.TEMP = dir

// Seed fast-check so every run fuzzes the SAME inputs. Without a fixed seed, each run drew different
// inputs, so a property test could pass locally and fail on CI (or vice versa) on an input the other
// run never tried, and a failure was not reproducible. A fixed seed makes the suite deterministic and
// a failure re-runnable; `endOnFailure` shrinks to the smallest counterexample. Property tests that
// want their own exploration still pass a local seed, which overrides this.
fc.configureGlobal({ seed: 0x1337c0de, endOnFailure: true })
