// Runs the coliseum's own node test with `npm test`, without a line in package.json (that file is everybody's).
import { execFile } from 'node:child_process'
import { it } from 'vitest'

it('arena-coliseum-v2', () => new Promise<void>((done, fail) => {
  execFile(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/arena-coliseum-v2/arena-coliseum-v2.test.ts'], (e, out, err) => (e ? fail(new Error(`${out}\n${err}`)) : done()))
}), 120_000)
