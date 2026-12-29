// A clear view in a siege (src/features/siege-clear-view): who is seen through and from where, the plugin on the real `Stage3`
// and `Crowd`, and what a picture of it leaves behind. It runs under plain node, which can be asked to tidy its memory first.
import { execFile } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'

const home = join(dirname(fileURLToPath(import.meta.url)), '..')

test('a clear view in a siege: the rule, the plugin, bytes a picture', { timeout: 60_000 }, async () => {
  const { stdout } = await promisify(execFile)(process.execPath, ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/siege-clear-view/siege-clear-view.test.ts'], { cwd: home })
  expect(stdout).toContain('siege clear view: ok')
})
