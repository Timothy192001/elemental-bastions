// Runs the feature's own node test, so that `npm test` has it without a line in package.json (AGENTS.md).
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('siege-weather-hazards', async () => {
  const out = await new Promise<string>((done) => {
    const args = ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/siege-weather-hazards/siege-weather-hazards.test.ts']
    execFile(process.execPath, args, (error, stdout, stderr) => done(error ? `${stdout}${stderr}` : stdout))
  })
  expect(out).toContain('siege-weather-hazards: ok')
}, 120_000)
