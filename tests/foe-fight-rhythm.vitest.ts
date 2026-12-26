// Runs src/features/foe-fight-rhythm' own node test with `npm run test:features`. (a feature PR leaves package.json alone, and
// a test that nothing names fails unseen: docs/LESSONS_LEARNED.md)
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('foe-fight-rhythm: its own test', async () => {
  const file = 'src/features/foe-fight-rhythm/foe-fight-rhythm.test.ts'
  const out = await new Promise<string>((done) => {
    execFile(process.execPath, ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', file], (error, stdout, stderr) => done(error ? `${stdout}${stderr}` : stdout))
  })
  expect(out).toContain('foe-fight-rhythm: ok')
}, 120_000)
