// The enemy's banner: its own check runs whole Attack sieges in node, as every other test of the game does.
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('faction banner capture: the hold, the morale with and without the War Horn, what is seen, bytes a tick', async () => {
  const out = await new Promise<string>((done, fail) => {
    execFile('node', ['--expose-gc', '--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'src/features/faction-banner-capture/faction-banner-capture.test.ts'], (error, stdout, stderr) =>
      error ? fail(new Error(stderr || error.message)) : done(stdout))
  })
  expect(out).toContain('faction banner capture: ok')
}, 240_000)
