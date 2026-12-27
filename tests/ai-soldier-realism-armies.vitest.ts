// The AI soldiers' realism (src/features/ai-soldier-realism-armies): 20 to 60 of them spread out, on the hero's stride, and
// under 6,000 bytes a tick. It runs under plain node, which can be asked to tidy its memory before it is measured.
import { execFile } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from 'vitest'

const home = join(dirname(fileURLToPath(import.meta.url)), '..')

test('AI soldiers: formations of 20 to 60, stride parity, bytes a tick', { timeout: 120_000 }, async () => {
  const { stdout } = await promisify(execFile)(process.execPath, ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', 'src/features/ai-soldier-realism-armies/ai-soldier-realism-armies.test.ts'], { cwd: home })
  expect(stdout).toContain('ai soldier realism armies: ok')
})
