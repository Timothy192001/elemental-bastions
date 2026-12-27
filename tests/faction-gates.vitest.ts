// Both faces of the War Gate: each feature's own plain node test, run with `npm test` (docs/LESSONS_LEARNED.md: one that no
// script names fails unseen). They build whole cities: one after the other, for side by side takes as long.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'

describe('the War Gate of every faction', () => {
  it.each([
    ['sculpted-faction-gates', 'sculpted faction gates: ok'],
    ['faction-gate-arches', 'faction gate arches: ok'],
  ])('%s', async (id, passed) => {
    const { stdout } = await promisify(execFile)(process.execPath, [
      '--expose-gc', '--experimental-strip-types', '--disable-warning=ExperimentalWarning', `src/features/${id}/${id}.test.ts`,
    ])
    expect(stdout).toContain(passed)
    // (both were measured, not passed over)
    expect(stdout).toMatch(/\(\d+ bytes a frame\)/)
  }, 180_000)
})
