// Squad formations: their own check runs whole sieges and raids in node, as every other test of the game does.
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('squad formations: twelve shapes, whole sieges, whole raids, bytes a tick', async () => {
  const out = await new Promise<string>((done, fail) => {
    execFile('node', ['--expose-gc', '--experimental-strip-types', '--disable-warning=ExperimentalWarning', 'src/features/squad-formations/squad-formations.test.ts'], (error, stdout, stderr) =>
      error ? fail(new Error(stderr || error.message)) : done(stdout))
  })
  expect(out).toContain('squad formations: ok')
}, 240_000)
