// Runs the ladder's own node test with `npm test`, without a line in package.json (that file is everybody's).
import { execFile } from 'node:child_process'
import { it } from 'vitest'

it('arena-tournament-ladder', () => new Promise<void>((done, fail) => {
  execFile(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/arena-tournament-ladder/arena-tournament-ladder.test.ts'], (e, out, err) => (e ? fail(new Error(`${out}\n${err}`)) : done()))
}), 60_000)
