// Runs src/features/siege-bf-enemy-elemental-fighters' own node test (with the garbage collector at hand, for what a tick and
// a picture cost) under `npm run test:features`, and checks the plugin's own words. A feature PR leaves package.json alone.
import { execFile } from 'node:child_process'
import { expect, it } from 'vitest'
import plugin from '../src/features/siege-bf-enemy-elemental-fighters/register.ts'

it('siege-bf-enemy-elemental-fighters: a plugin of the siege', () => {
  expect(plugin.id).toBe('siege-bf-enemy-elemental-fighters')
  expect(plugin.label.length).toBeGreaterThan(0)
  expect(plugin.modes).toEqual(['siege'])
  expect(typeof plugin.mount).toBe('function')
})

it('siege-bf-enemy-elemental-fighters: its own test', async () => {
  const file = 'src/features/siege-bf-enemy-elemental-fighters/siege-bf-enemy-elemental-fighters.test.ts'
  const out = await new Promise<string>((done) => {
    execFile(process.execPath, ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', file], { maxBuffer: 1 << 24 }, (error, stdout, stderr) => done(error ? `${stdout}${stderr}` : stdout))
  })
  expect(out).toContain('siege-bf-enemy-elemental-fighters: ok')
}, 300_000)
