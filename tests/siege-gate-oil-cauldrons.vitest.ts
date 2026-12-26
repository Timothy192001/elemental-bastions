// The cauldrons over the gate: their own check runs sieges and raids in node, as every other test of the game does.
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('siege gate oil cauldrons: the clock, sieges and raids, what is seen, bytes a tick', async () => {
  const out = await new Promise<string>((done, fail) => {
    execFile('node', ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/siege-gate-oil-cauldrons/siege-gate-oil-cauldrons.test.ts'], (error, stdout, stderr) =>
      error ? fail(new Error(stderr || error.message)) : done(stdout))
  })
  expect(out).toContain('siege-gate-oil-cauldrons: ok')
}, 240_000)
