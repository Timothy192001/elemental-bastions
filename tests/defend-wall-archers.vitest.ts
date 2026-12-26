// Wall-archers: their own check runs whole raids in node, as every other test of the game does.
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'

it('defend wall-archers: posts, targets, Volley Focus, whole raids, bytes a tick', async () => {
  const out = await new Promise<string>((done, fail) => {
    execFile('node', ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/defend-wall-archers/defend-wall-archers.test.ts'], (error, stdout, stderr) =>
      error ? fail(new Error(stderr || error.message)) : done(stdout))
  })
  expect(out).toContain('defend wall-archers: ok')
}, 240_000)
