// Runs the feature's own plain node test with `npm test` (docs/LESSONS_LEARNED.md: one that no script names fails unseen).
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

it('base-ambient-life', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    '--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'src/features/base-ambient-life/base-ambient-life.test.ts',
  ])
  expect(stdout).toContain('base-ambient-life: ok')
}, 60_000)
