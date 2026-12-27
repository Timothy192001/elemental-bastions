import assert from 'node:assert/strict'
import { buildShapes } from '../../bases/walker/collide.ts'
import { Footing, SUN, shadowBodies, slopeOf, stepOf, throwsFrom, type Cut, type Slope } from './rules.ts'

const slope: Slope = { x: 0, z: 0, dark: 0 }
const gate = { minX: -5, maxX: 5, minZ: 40 }
/** a fan: enough for the boxes here */
const fan: Cut = (pts) => pts.slice(2).map((_, i) => [0, i + 1, i + 2])

// a shadow lies away from the sun, one metre long for each metre of height at 45 degrees
slopeOf(10, 10, 0, 0, slope)
assert.ok(Math.abs(slope.x + 1) < 1e-9 && Math.abs(slope.z) < 1e-9 && slope.dark === SUN.dark)
// straight overhead: none beside it, and no division by nothing
slopeOf(0, 5, 0, 0, slope)
assert.ok(slope.x === 0 && slope.z === 0 && slope.dark === SUN.dark)
// a low sun's stays inside the yard and grows faint; one that has set throws none
slopeOf(20, 1.2, 0, 0, slope)
assert.ok(Math.abs(Math.hypot(slope.x, slope.z) - SUN.longest) < 1e-9 && slope.dark > 0 && slope.dark < SUN.dark * 0.2)
assert.equal(slopeOf(20, -1, 0, 0, slope).dark, 0)
// the moon's is fainter than the sun's
assert.ok(slopeOf(3, 10, 0, 1, slope).dark < SUN.dark * 0.5)

// the ground moves on in whole pixels, so nothing crawls, and not back and forth on a line
assert.equal((SUN.step / (2 * SUN.half)) * SUN.pixels % 1, 0)
assert.equal(stepOf(6, 0), 0)
assert.equal(stepOf(8, 0), 10)
assert.equal(stepOf(4, 10), 10)
assert.equal(stepOf(2, 10), 0)

// what throws a shadow, and from how high
const box = (minX: number, minZ: number, maxX: number, maxZ: number, height?: number) => buildShapes([{ kind: 'box', minX, minZ, maxX, maxZ, height }])[0]
assert.equal(throwsFrom(box(0, 0, 1, 1, 3), gate), 3)
assert.equal(throwsFrom(box(0, 0, 1, 1, 0.1), gate), 0, 'a kerb')
assert.equal(throwsFrom(box(0, 0, 1, 1), gate), SUN.endless)
assert.equal(throwsFrom(box(0, 0, 1, 1, 60), gate), SUN.most)
assert.equal(throwsFrom(box(-5, 40.2, 5, 40.5, 5), gate), 0, 'the gate itself swings')
assert.equal(throwsFrom(box(-9.6, 40, -5, 44.6, 10), gate), 10, 'its towers stand')

// the drawn bodies, slid along the sun and laid flat, cover the shadow and nothing else
{
  const list = shadowBodies([box(0, 0, 1, 1, 2)], gate, fan)
  assert.equal(list.length, (2 * 2 + 4 * 2) * 9)
  slopeOf(-10, 10, 0, 0, slope)
  const covered = (px: number, pz: number): boolean => {
    for (let i = 0; i < list.length; i += 9) {
      const p = [0, 3, 6].map((o) => [list[i + o] + slope.x * list[i + o + 1], list[i + o + 2] + slope.z * list[i + o + 1]])
      const side = (a: number[], b: number[]): number => (b[0] - a[0]) * (pz - a[1]) - (b[1] - a[1]) * (px - a[0])
      const s = [side(p[0], p[1]), side(p[1], p[2]), side(p[2], p[0])]
      if (s.every((v) => v > 1e-9) || s.every((v) => v < -1e-9)) return true
    }
    return false
  }
  for (const x of [0.13, 1.37, 2.71]) assert.ok(covered(x, 0.43), `in shadow at ${x}`)
  assert.ok(!covered(3.1, 0.43) && !covered(-0.1, 0.43) && !covered(1.5, 1.1))
}

// feet: the shadow stays on the floor in a jump, and comes along up the stairs and down from the wall
{
  const f = new Footing()
  assert.equal(f.step(5, 0.016), 0)
  let most = 0
  for (let t = 0; t <= 0.8; t += 0.016) most = Math.max(most, f.step(5 + 6 * t - 7.5 * t * t, 0.016))
  assert.ok(f.y === 5 && most > 0.9, 'a jump on the wall')
  assert.ok(f.step(3, 0.016) === 0 && f.y === 3, 'a fall into the yard')
  for (let y = 3; y < 5; y += 0.03) assert.equal(f.step(y, 0.016), 0, 'up the stairs')
  f.step(5.1, 0.016)
  for (let i = 0; i < 20; i++) f.step(6, 0.016)
  assert.equal(f.y, 6, 'a jump that ends on a higher floor')
}

console.log('base-sun-grounding tests passed')
