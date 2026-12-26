// Runs the feature's own node test, so that `npm test` has it without a line in package.json (AGENTS.md).
import { execFile } from 'node:child_process'
import { it } from 'vitest'

it('combat-dodge-counter', async () => {
  await new Promise<void>((done, fail) =>
    execFile(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/combat-dodge-counter/combat-dodge-counter.test.ts'], (e, out, err) => (e ? fail(new Error(`${out}\n${err}`)) : done())))
}, 120_000)
