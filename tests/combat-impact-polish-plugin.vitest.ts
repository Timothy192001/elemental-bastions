// Runs the feature's own node test with the others in `npm test`. (A `*.test.ts` that no script names fails unseen, and
// `package.json` is not a feature's to edit. `combat-impact-polish.vitest.ts` beside this one is the game's own blows.)
import { execFile } from 'node:child_process'
import { it } from 'vitest'

it('combat-impact-polish', async () => {
  await new Promise<void>((done, fail) =>
    execFile(process.execPath, ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/combat-impact-polish/combat-impact-polish.test.ts'], (e, out, err) => (e ? fail(new Error(`${out}\n${err}`)) : done())))
}, 120_000)
