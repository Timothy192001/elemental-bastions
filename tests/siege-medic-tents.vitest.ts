import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('siege-medic-tents: its own test', async () => {
  const args = ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/siege-medic-tents/siege-medic-tents.test.ts']
  const said = await new Promise<string>((done) => {
    execFile(process.execPath, args, (error, stdout, stderr) => done(error ? `${stdout}${stderr}` : stdout))
  })
  expect(said).toContain('siege-medic-tents: ok')
}, 180_000)
