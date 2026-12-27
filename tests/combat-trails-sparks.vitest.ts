// Runs the feature's own node test with the others in `npm test`. (A `*.test.ts` that no script names fails unseen, and
// `package.json` is not a feature's to edit.)
import { execFile } from 'node:child_process'
import { it } from 'vitest'

it('combat-trails-sparks', async () => {
  await new Promise<void>((done, fail) =>
    execFile(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/combat-trails-sparks/combat-trails-sparks.test.ts'], (e, out, err) => (e ? fail(new Error(`${out}\n${err}`)) : done())))
}, 120_000)
