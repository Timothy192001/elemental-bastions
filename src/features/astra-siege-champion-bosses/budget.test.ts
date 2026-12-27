// Run in a fresh Node process with exposed GC, outside Vitest's module instrumentation.
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { SiegeBossModel } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import type { RigView } from '../../bases/city-expansion/faction-siege-bosses/bossRig.ts'
import { Regalia } from './effects.ts'

const { gc, process: node } = globalThis as unknown as { gc(): void; process: { memoryUsage(): { heapUsed: number } } }
const limits = { charge: 6000, hold: 3000 }
for (const faction of FACTION_IDS) {
  const model = new SiegeBossModel(faction, 'low')
  const suit = new Regalia(model, null)
  const v: RigView = { state: 'windup', at: 0, attack: null, walked: 0, pace: 0, speed: 0, enraged: false, y: 0, sinceHurt: 99 }
  for (const stance of ['charge', 'hold'] as const) {
    v.state = stance === 'charge' ? 'windup' : 'walk'
    const run = (): void => {
      for (let i = 0; i < 500; i++) {
        v.at = (i % 100) / 100
        suit.update(1 / 60, v, false)
      }
    }
    for (let i = 0; i < 6; i++) run()
    assert.equal(suit.shards.visible, stance === 'charge')
    let bytes = Infinity
    for (let i = 0; i < 4; i++) {
      gc()
      const start = node.memoryUsage().heapUsed
      run()
      const used = node.memoryUsage().heapUsed - start
      if (used >= 0) bytes = Math.min(bytes, used / 500)
    }
    console.log(faction, stance, bytes, 'bytes/tick')
    assert.ok(bytes < limits[stance], faction + ' ' + stance + ' ' + bytes + ' bytes/tick')
  }
  suit.dispose()
  model.dispose()
}
