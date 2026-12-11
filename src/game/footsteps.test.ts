import assert from 'node:assert/strict'
import { FOOT, SPRINT_FX, footSound, paceFor, stepPuff, surfaceAt } from './footsteps.ts'
import { LAYOUTS, ROAD_LIST } from './elements.ts'
import { HAZARDS, LAGOON, RIDGES, slopeAt } from './terrain.ts'

const dry = () => false
const lagoon = (x: number, z: number) => Math.hypot(x - LAGOON.x, z - LAGOON.z) < LAGOON.r - 0.4

// every base has its own floor
for (const id of Object.keys(LAYOUTS) as (keyof typeof LAYOUTS)[]) {
  assert.equal(surfaceAt(LAYOUTS[id].x + 3, LAYOUTS[id].z, dry), FOOT.baseFloor[id], `${id} base floor`)
}
assert.equal(FOOT.baseFloor.fire, 'lavaRock')
assert.equal(FOOT.baseFloor.air, 'wood')

// the lagoon is water (wins over anything else)
assert.equal(surfaceAt(LAGOON.x - 30, LAGOON.z, lagoon), 'water')

// lava pools are ringed with lava rock; ice pools are hard
for (const h of HAZARDS) {
  const s = surfaceAt(h.x + h.r + 1, h.z, dry)
  if (h.kind === 'lava') assert.equal(s, 'lavaRock')
  assert.equal(surfaceAt(h.x, h.z, dry) === 'grass', false, 'a hazard pool is never grass')
}

// roads are dirt somewhere along their middle, away from the bases
let roadDirt = 0
for (const r of ROAD_LIST) {
  const x = (r.x1 + r.x2) / 2
  const z = (r.z1 + r.z2) / 2
  if (surfaceAt(x, z, dry) === 'dirt') roadDirt++
}
assert.ok(roadDirt >= ROAD_LIST.length * 0.75, `roads are dirt (${roadDirt} / ${ROAD_LIST.length})`)

// steep ridge sides are stone; plenty of open grass exists
let stone = 0
for (const r of RIDGES) {
  for (let t = 0.2; t <= 0.8; t += 0.2) {
    for (let o = -r.width; o <= r.width; o += 0.5) {
      const dx = r.bx - r.ax
      const dz = r.bz - r.az
      const L = Math.hypot(dx, dz)
      const x = r.ax + dx * t + (-dz / L) * o
      const z = r.az + dz * t + (dx / L) * o
      if (slopeAt(x, z) > FOOT.rockSlope && surfaceAt(x, z, dry) === 'stone') stone++
    }
  }
}
assert.ok(stone > 10, `ridge sides are rock (${stone})`)
let grass = 0
for (let x = -170; x <= 170; x += 10) for (let z = -170; z <= 170; z += 10) if (surfaceAt(x, z, dry) === 'grass') grass++
assert.ok(grass > 35 * 35 * 0.4, `most of the field is grass (${grass})`)

// pace
assert.equal(paceFor(1, 6.5), 'walk')
assert.equal(paceFor(6.5, 6.5), 'run')
assert.equal(paceFor(6.5 * 1.32, 6.5), 'sprint')
assert.equal(paceFor(5, 0), 'run', 'no top speed known: run')

// layers: faster is louder, landings and rolls rattle the armour most, others sit under the player
const order = ['walk', 'run', 'sprint'] as const
for (let i = 1; i < order.length; i++) {
  const a = footSound('grass', order[i - 1], true, false)
  const b = footSound('grass', order[i], true, false)
  assert.ok(b.step > a.step && b.armour > a.armour && b.cloth >= a.cloth, `${order[i]} louder than ${order[i - 1]}`)
}
const land = footSound('dirt', 'land', true, false)
const roll = footSound('dirt', 'roll', true, false)
const sprint = footSound('dirt', 'sprint', true, false)
assert.ok(land.step > sprint.step && land.armour > sprint.armour, 'landing is the loudest step')
assert.ok(roll.armour > sprint.armour && roll.cloth > sprint.cloth, 'a roll rattles and swishes most')
assert.equal(footSound('grass', 'walk', true, false).cloth, 0, 'no cloth swish at a walk')
const other = footSound('stone', 'run', false, false)
assert.ok(Math.abs(other.step - FOOT.step.run * FOOT.others) < 1e-9)
// rain: grass and dirt squelch, stone does not
assert.equal(footSound('grass', 'run', true, true).wet, true)
assert.equal(footSound('stone', 'run', true, true).wet, false)
assert.equal(footSound('grass', 'run', true, false).wet, false)

// Step 36.3: sprint puffs
assert.equal(stepPuff('dirt', false), 'dust')
assert.equal(stepPuff('grass', false), 'dust')
assert.equal(stepPuff('water', false), 'splash')
assert.equal(stepPuff('dirt', true), 'splash', 'mud in the rain')
assert.equal(stepPuff('lavaRock', true), 'dust', 'ash stays dry')
assert.equal(stepPuff('stone', false), 'none')
assert.equal(stepPuff('wood', true), 'none')
for (const s of ['grass', 'dirt', 'lavaRock'] as const) assert.ok(SPRINT_FX.dust[s], `a dust colour for ${s}`)

console.log('footstep tests passed')
