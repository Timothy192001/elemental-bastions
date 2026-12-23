import assert from 'node:assert/strict'
import { bendCues } from './bending-sfx.ts'
import { SIGNATURE_IDS } from './bending-signature-moves.ts'
import { BEND_ORDER, type BendMoveId } from './bending-moves.ts'
import { FIGHT, newBendFighter, stepFighter, takeBlow } from './bending-fight.ts'
import { press } from './bending.ts'
import { newBendWorld, stepBendWorld, type BendFx } from './bending-world.ts'

// play every move at a foe 4 m ahead and listen: each one is heard when it goes off, and nothing is silent
const heard = new Map<BendMoveId, Set<string>>()
for (const id of [...BEND_ORDER, ...SIGNATURE_IDS, 'break-free'] as BendMoveId[]) {
  const w = newBendWorld(5)
  const a = newBendFighter(1, 0)
  const b = newBendFighter(2, 1)
  b.body.z = 4
  const bodies = [a.body, b.body]
  if (id === 'break-free') {
    // three ice hits, then out of it
    takeBlow(w, a, { move: 'ice-spikes', kind: 'iceline', el: 'water', by: 2, to: 1, damage: 1, knock: 0, dirX: 0, dirZ: 1, launch: 0, chill: 3, soak: false, shatter: false, heavy: false, x: 0, y: 1, z: 0, fromX: 0, fromZ: 4 }, 1)
  }
  press(a.state, id)
  const got = new Set<string>()
  for (let t = 0; t < 4; t += 1 / 60) {
    stepFighter(w, a, 1 / 60, { grounded: true, stun: 0, live: true }, 0, bodies)
    stepBendWorld(w, 1 / 60, bodies)
    for (const e of w.fx) {
      const cues = bendCues(e)
      // (the ground goes on boiling without a splash for every bubble)
      if (e.type === 'gather' && e.n) continue
      assert.ok(cues.length > 0, `${id}: ${e.type} is heard`)
      assert.ok(cues.length <= 3, `${id}: ${e.type} is at most three sounds`)
      for (const q of cues) {
        assert.ok(q.size > 0.05 && q.size <= 1.5, `${id}: ${e.type} ${q.cue} has a sane size`)
        got.add(q.cue)
      }
    }
    w.fx.length = w.hits.length = 0
  }
  heard.set(id, got)
  assert.ok(got.size >= (id === 'dodge' ? 1 : 2), `${id} has a voice of its own`)
}
// stone sounds like stone and water like water
for (const id of ['splitstone', 'stone-wall', 'slab-shot', 'earth-block', 'mountain-spikes', 'stone-ride'] as BendMoveId[]) {
  assert.ok(heard.get(id)!.has('groan') || heard.get(id)!.has('grind'), `${id} tears rock`)
  assert.ok(!heard.get(id)!.has('splash'), `${id} does not splash`)
}
assert.ok(heard.get('water-jet')!.has('hiss') && heard.get('ice-wall')!.has('crack') && heard.get('tidal-rush')!.has('wave'))
assert.ok(heard.get('break-free')!.has('shatter'))

// a march of spikes does not groan six times over
const row = (n: number): BendFx => ({ type: 'rise', kind: 'spikes', move: 'mountain-spikes', el: 'earth', by: 1, x: 0, z: 0, y: 0, yaw: 0, size: 1.2, shake: 0, n })
assert.equal([0, 1, 2, 3, 4, 5].filter((n) => bendCues(row(n)).some((q) => q.cue === 'groan')).length, 2)
assert.ok(FIGHT.health > 0)
console.log('bending-sfx ok')
