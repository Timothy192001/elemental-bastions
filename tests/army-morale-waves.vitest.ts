// Army morale: its own check runs sieges and raids in node, as every other test of the game does.
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('army morale: victories, losses and the War Horn, pace and formation, bytes a tick', async () => {
  const out = await new Promise<string>((done, fail) => {
    execFile('node', ['--expose-gc', '--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'src/features/army-morale-waves/army-morale-waves.test.ts'], (error, stdout, stderr) =>
      error ? fail(new Error(stderr || error.message)) : done(stdout))
  })
  expect(out).toContain('army morale waves: ok')
}, 240_000)
