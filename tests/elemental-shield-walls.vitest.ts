// Elemental shield walls: their own check runs base sieges and raids in node, as every other test of the game does.
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('elemental shield walls: the clock, what they stop, sieges, raids, bytes a tick', async () => {
  const out = await new Promise<string>((done, fail) => {
    execFile('node', ['--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/elemental-shield-walls/elemental-shield-walls.test.ts'], (error, stdout, stderr) =>
      error ? fail(new Error(`${stdout}\n${stderr || error.message}`)) : done(stdout))
  })
  expect(out).toContain('elemental shield walls: ok')
}, 240_000)
