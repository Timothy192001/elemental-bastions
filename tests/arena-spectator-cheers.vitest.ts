// Runs the feature's own node test, so that `npm test` has it without a line in package.json (AGENTS.md).
import { execFile } from 'node:child_process'
import { it } from 'vitest'

it('arena-spectator-cheers', () => new Promise<void>((done, fail) => {
  execFile(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/arena-spectator-cheers/arena-spectator-cheers.test.ts'], (e, out, err) => (e ? fail(new Error(`${out}\n${err}`)) : done()))
}), 120_000)
