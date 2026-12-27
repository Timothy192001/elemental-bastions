// Runs the feature's own plain node test with `npm test` (docs/LESSONS_LEARNED.md: one that no script names fails unseen).
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

it('base-build-feel', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    '--expose-gc', '--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'src/features/base-build-feel/base-build-feel.test.ts',
  ])
  expect(stdout).toContain('bytes a tick')
  expect(stdout).toContain('base-build-feel: ok')
}, 120_000)
