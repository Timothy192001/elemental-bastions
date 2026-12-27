// The siege campaign's map: its own check runs in node, as every other test of the game does.
import { execFile } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'

const folder = 'src/features/ov74-siege-campaign-map'

it('siege campaign map: where a siege leads, the gate, the way back to the map, bytes a tick', async () => {
  const out = await new Promise<string>((done, fail) => {
    execFile('node', ['--expose-gc', '--experimental-transform-types', '--disable-warning=ExperimentalWarning', `${folder}/ov74-siege-campaign-map.test.ts`], (error, stdout, stderr) =>
      error ? fail(new Error(stderr || error.message)) : done(stdout))
  })
  expect(out).toContain('ov74-siege-campaign-map: ok')
}, 120_000)

it('siege campaign map: keeps no campaign of its own', () => {
  for (const f of readdirSync(folder).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))) {
    expect(readFileSync(`${folder}/${f}`, 'utf8'), f).not.toMatch(/localStorage|saveCampaign|finishMission/)
  }
})
