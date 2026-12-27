// Attack siege planning: its own check runs real sieges in node, as every other test of the game does.
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('attack siege planning: roads, formations, orders, bytes a tick', async () => {
  const out = await new Promise<string>((done, fail) => {
    execFile('node', ['--expose-gc', '--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'src/features/ov69-attack-siege-planning/ov69-attack-siege-planning.test.ts'], (error, stdout, stderr) =>
      error ? fail(new Error(stderr || error.message)) : done(stdout))
  })
  expect(out).toContain('attack siege planning: ok')
}, 240_000)
