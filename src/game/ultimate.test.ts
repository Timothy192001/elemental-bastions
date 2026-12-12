import assert from 'node:assert/strict'
import { BREATH_FLASH, ULTIMATE, cineShare, flashTime, galeStep, phoenixHeight, ultCameraSpot, ultDamage, ultMove, ultTargets } from './ultimate.ts'

const els = ['earth', 'fire', 'air', 'water'] as const
for (const el of els) {
  const m = ultMove(el, 'ultimate')
  assert.ok(m.cine >= 1.4 && m.cine <= 2.0, 'D4: a 1.4-2.0 s cinematic')
  assert.ok(m.hitAt > 0 && m.hitAt < m.cine)
  assert.ok(m.name.length > 0)
}
assert.equal(new Set(els.map((e) => ultMove(e, 'ultimate').name)).size, 4)
assert.equal(flashTime('ultimate'), ULTIMATE.startup)
assert.equal(flashTime('lastBreath'), BREATH_FLASH)

// targets: the radius, dodgers escape, Air takes the nearest 6, Last Breath one in front
const ring = Array.from({ length: 10 }, (_, i) => ({ dx: Math.sin(i) * (1 + i), dz: Math.cos(i) * (1 + i), dodging: false }))
assert.deepEqual(ultTargets('fire', 'ultimate', 0, 1, ring).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6])
assert.equal(ultTargets('air', 'ultimate', 0, 1, ring).length, 6)
const dodge = ring.map((f, i) => ({ ...f, dodging: i === 0 }))
assert.ok(!ultTargets('earth', 'ultimate', 0, 1, dodge).includes(0), 'a dodge in the flash escapes')
const lb = ultTargets('fire', 'lastBreath', 0, 1, [{ dx: 0, dz: -2, dodging: false }, { dx: 0.2, dz: 3, dodging: false }, { dx: 0, dz: 2, dodging: false }])
assert.deepEqual(lb, [2], 'Last Breath: the nearest in front only')

// damage
assert.equal(ultDamage('captain', 300, 300, 'ultimate'), 90, '30% of a captain')
assert.equal(ultDamage('rival', 800, 800, 'ultimate'), 160, '20% of a rival')
assert.equal(ultDamage('soldier', 40, 60, 'ultimate'), 40, 'a soldier falls')
assert.ok(Math.abs(ultDamage('captain', 300, 300, 'release') - 63) < 1e-9, 'Release: 70%')
assert.equal(ultDamage('captain', 300, 300, 'lastBreath'), 75, 'Last Breath: 25%')
assert.equal(ultDamage('soldier', 40, 60, 'lastBreath'), 15)

// Phoenix Dive's arc: up to the leap and down at the hit
const fm = ultMove('fire', 'ultimate')
assert.equal(phoenixHeight(0, fm), 0)
assert.ok(Math.abs(phoenixHeight(fm.hitAt * 0.55, fm) - ULTIMATE.leap) < 1e-6)
assert.equal(phoenixHeight(fm.hitAt, fm), 0)
assert.ok(phoenixHeight(fm.hitAt * 0.8, fm) < ULTIMATE.leap)
// Heaven's Gale visits each target once, in order
const am = ultMove('air', 'ultimate')
const seen: number[] = []
for (let t = 0; t < am.cine; t += 0.01) {
  const i = galeStep(t, am, 4)
  if (i >= 0 && seen[seen.length - 1] !== i) seen.push(i)
}
assert.deepEqual(seen, [0, 1, 2, 3])
assert.equal(galeStep(0.5, am, 0), -1)
// the camera stays at its distance, beside the caster
const c = ultCameraSpot(0, 0, fm)
assert.ok(Math.abs(Math.hypot(c.dx, c.dz) - ULTIMATE.camDist) < 1e-9)
assert.ok(Math.abs(c.dz) < 1e-9, 'to the side (yaw 0 faces +z)')
assert.equal(cineShare(99, fm), 1)
assert.ok(ULTIMATE.particles.low < ULTIMATE.particles.medium)
console.log('ultimate ok')
