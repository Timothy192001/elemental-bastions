// Runs the feature's own plain node test with `npm test` (docs/LESSONS_LEARNED.md: one that no script names fails unseen).
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

it('base-night-watch', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/base-night-watch/base-night-watch.test.ts',
  ])
  expect(stdout).toContain('base-night-watch: ok')
}, 120_000)
