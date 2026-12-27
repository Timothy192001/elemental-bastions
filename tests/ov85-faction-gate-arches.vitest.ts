// Runs the arena gates' own node test with `npm test`, without a line in package.json (that file is everybody's), and holds
// their folder to the original names.
import { execFile } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'
import { BANNED } from '../docs/elemental-bases/ip-audit/safe.mjs'

const FOLDER = 'src/features/ov85-faction-gate-arches'

it('ov85-faction-gate-arches', async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    '--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', `${FOLDER}/ov85-faction-gate-arches.test.ts`,
  ])
  expect(stdout).toContain('ov85 faction gate arches: ok')
  // (measured, not passed over)
  expect(stdout).toMatch(/\(\d+ bytes a frame\)/)
}, 120_000)

it('has only names of our own, and touches nothing on the page', () => {
  const files = (readdirSync(FOLDER, { recursive: true }) as string[]).filter((f) => /\.(ts|cjs|md)$/.test(f))
  expect(files.length).toBeGreaterThan(6)
  for (const f of files) {
    const text = readFileSync(`${FOLDER}/${f}`, 'utf8')
    expect(text.match(new RegExp(BANNED.source, 'gi')), f).toBeNull()
    if (/^[^/]+\.ts$/.test(f) && !f.endsWith('.test.ts')) expect(text, f).not.toMatch(/\bdocument\b|innerHTML|ctx\.hud|Math\.random/)
  }
})
