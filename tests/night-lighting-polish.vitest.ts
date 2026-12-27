// Runs the feature's own plain node test with `npm test` (docs/LESSONS_LEARNED.md: one that no script names fails unseen).
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

it('night-lighting-polish', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/night-lighting-polish/night-lighting-polish.test.ts',
  ])
  expect(stdout).toContain('night-lighting-polish: ok')
}, 120_000)
