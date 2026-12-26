// The sparring captain's own checks are a plain node script; this has `npm test` run it.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

it('training-yard-drills', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/training-yard-drills/training-yard-drills.test.ts',
  ])
  expect(stdout).toMatch(/checks passed/)
}, 120_000)
