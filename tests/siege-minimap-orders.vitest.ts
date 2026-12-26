// Orders on the ground: its own check runs real sieges and a raid in node, as every other test of the game does.
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('siege minimap orders: squads, rings, warnings, bytes a frame', async () => {
  const out = await new Promise<string>((done, fail) => {
    execFile('node', ['--expose-gc', '--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'src/features/siege-minimap-orders/siege-minimap-orders.test.ts'], (error, stdout, stderr) =>
      error ? fail(new Error(stderr || error.message)) : done(stdout))
  })
  expect(out).toContain('siege minimap orders: ok')
}, 240_000)
