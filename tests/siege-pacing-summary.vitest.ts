import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('siege-pacing-summary: its own test', async () => {
  const out = await new Promise<string>((done) => {
    const args = ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/siege-pacing-summary/siege-pacing-summary.test.ts']
    execFile(process.execPath, args, (error, stdout, stderr) => done(error ? `${stdout}${stderr}` : stdout))
  })
  expect(out).toContain('siege-pacing-summary: ok')
}, 120_000)
