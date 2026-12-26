import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

const run = (file: string, ...more: string[]): Promise<string> => new Promise((done) => {
  const args = ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', `src/features/siege-ram-catapult/${file}`, ...more]
  execFile(process.execPath, args, (error, stdout, stderr) => done(error ? `${stdout}${stderr}` : stdout))
})

it('siege-ram-catapult: its own test', async () => {
  expect(await run('siege-ram-catapult.test.ts')).toContain('siege-ram-catapult: ok')
}, 120_000)

it('siege-ram-catapult: a raid with trebuchets is still a raid', async () => {
  expect(await run('balance.test.ts')).toContain('siege-ram-catapult: balance ok')
}, 180_000)
