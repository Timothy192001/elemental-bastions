import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('siege-field-works: its own test', async () => {
  const out = await new Promise<string>((done) => {
    const args = ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/siege-field-works/siege-field-works.test.ts']
    execFile(process.execPath, args, (error, stdout, stderr) => done(error ? `${stdout}${stderr}` : stdout))
  })
  expect(out).toContain('siege-field-works: ok')
}, 120_000)
