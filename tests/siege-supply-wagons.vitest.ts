import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

const run = (file: string, ...more: string[]): Promise<string> => new Promise((done) => {
  const args = ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', `src/features/siege-supply-wagons/${file}`, ...more]
  execFile(process.execPath, args, (error, stdout, stderr) => done(error ? `${stdout}${stderr}` : stdout))
})

it('siege-supply-wagons: its own test', async () => {
  expect(await run('siege-supply-wagons.test.ts')).toContain('siege-supply-wagons: ok')
}, 120_000)

it.concurrent.each(['stone', 'tide', 'flame', 'gale'])('siege-supply-wagons: a raid on a %s city with wagons is still a raid', async (faction) => {
  expect(await run('balance.test.ts', faction)).toContain('siege-supply-wagons: balance ok')
}, 180_000)
