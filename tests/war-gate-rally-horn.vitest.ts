// The War Horn: its own check runs base sieges and raids in node, as every other test of the game does.
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('war gate rally horn: the clock, sieges and raids with and without, what is seen, bytes a tick', async () => {
  const out = await new Promise<string>((done, fail) => {
    execFile('node', ['--expose-gc', '--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'src/features/war-gate-rally-horn/war-gate-rally-horn.test.ts'], (error, stdout, stderr) =>
      error ? fail(new Error(stderr || error.message)) : done(stdout))
  })
  expect(out).toContain('war gate rally horn: ok')
}, 240_000)
