import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

// The feature's own test is a plain node script like the others in `src`; here it runs with `npm test`.
it('scout-watchtowers: its own test', async () => {
  const args = ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/scout-watchtowers/scout-watchtowers.test.ts']
  const said = await new Promise<string>((done) => {
    execFile(process.execPath, args, (error, stdout, stderr) => done(error ? `${stdout}${stderr}` : stdout))
  })
  expect(said).toContain('scout-watchtowers: ok')
}, 120_000)
