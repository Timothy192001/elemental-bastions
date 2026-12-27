// Runs the feature's own node test in `npm test` (package.json names no feature's test by itself), and holds its files to
// the names this game may use.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'

const folder = 'src/features/faction-elemental-shaders'

it('faction elemental shaders: shapes, places, shaders, both ways of leaving', () => {
  const out = execFileSync(process.execPath, ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', `${folder}/faction-elemental-shaders.test.ts`], { encoding: 'utf8' })
  expect(out).toContain('faction elemental shaders: ok')
}, 240_000)

it('uses the original names only', () => {
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(ts|md|cjs)$/.test(f))
  expect(files.length).toBeGreaterThan(6)
  for (const f of files) expect(readFileSync(`${folder}/${f}`, 'utf8'), f).not.toMatch(/avatar|\bbend/i)
})
