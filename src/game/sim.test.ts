import { BASE_POS } from './elements.ts'
import {
  cameraPull,
  coreDamageTaken,
  desiredVelocity,
  distToSegment,
  inMeleeArc,
  matchStatus,
  placementIssue,
  resist,
  resolveCircle,
  rivalTarget,
  separatePairs,
  separatePairsGrid,
  slideVelocity,
  strikeFor,
} from './sim.ts'

function assert(cond: unknown, msg?: string): asserts cond {
  if (!cond) throw new Error(msg || 'assertion failed')
}
function equal<T>(actual: T, expected: T, msg?: string): void {
  if (actual !== expected) {
    throw new Error(msg || `expected ${String(expected)} but got ${String(actual)}`)
  }
}

const fireHit = strikeFor('fire', 24, false)
assert(fireHit.burn > 0 && fireHit.burnDps > 0, 'fire burns')
equal(resist('fire', fireHit).burn, 0, 'fire is immune to burn')

const airHit = strikeFor('air', 20, false)
assert(resist('earth', airHit).knock < resist('air', airHit).knock, 'earth resists knockback')
assert(resist('earth', airHit).damage < airHit.damage, 'earth takes less damage')

const waterHit = strikeFor('water', 21, false)
equal(resist('water', waterHit).slow, 0, 'water is immune to slow')
assert(waterHit.slow > 0, 'water applies slow')

const earthStruct = strikeFor('earth', 20, true)
assert(earthStruct.damage > 20, 'earth hits structures harder')

assert(coreDamageTaken('earth', 100) < coreDamageTaken('fire', 100))

equal(
  matchStatus([
    { faction: 'earth', hp: 0, player: true },
    { faction: 'fire', hp: 10, player: false },
  ]),
  'lose',
)
equal(
  matchStatus([
    { faction: 'earth', hp: 10, player: true },
    { faction: 'fire', hp: 0, player: false },
    { faction: 'air', hp: 0, player: false },
    { faction: 'water', hp: 0, player: false },
  ]),
  'win',
)
equal(
  matchStatus([
    { faction: 'earth', hp: 10, player: true },
    { faction: 'fire', hp: 10, player: false },
  ]),
  'play',
)

const living = { earth: true, fire: false, air: true, water: true }
equal(rivalTarget('earth', living), 'air')
equal(rivalTarget('earth', { earth: true, fire: true, air: true, water: true }), 'fire')

equal(distToSegment(0, 1, -5, 0, 5, 0), 1)
assert(Math.abs(distToSegment(0, 0, -2, 0, 2, 0)) < 1e-6)

const ahead = inMeleeArc(0, 0, 0, 0, 2, 3)
const behind = inMeleeArc(0, 0, 0, 0, -2, 3)
equal(ahead, true)
equal(behind, false)

const pushed = resolveCircle(0, 0, 0.5, [{ x: 0.2, z: 0, r: 1 }])
assert(Math.hypot(pushed.x - 0.2, pushed.z) >= 1.5 - 1e-6, 'resolved out of the circle')

const bodies = [
  { x: 0, z: 0, radius: 1 },
  { x: 0.5, z: 0, radius: 1 },
]
separatePairs(bodies)
assert(Math.hypot(bodies[0].x - bodies[1].x, bodies[0].z - bodies[1].z) >= 1.8)

const vel = desiredVelocity(0, 0, 0, 10, 5, 0.5, [])
assert(vel.vz > 4 && Math.abs(vel.vx) < 0.01, 'velocity aims at the target')

const home = BASE_POS.earth
const far = placementIssue({
  kind: 'wall',
  x: 0,
  z: 0,
  faction: 'earth',
  ore: 100,
  wallCount: 0,
  towerCount: 0,
  circles: [],
  hazards: [],
})
equal(far, 'Too far from your core')

const broke = placementIssue({
  kind: 'tower',
  x: home.x + 12,
  z: home.z + 4,
  faction: 'earth',
  ore: 10,
  wallCount: 0,
  towerCount: 1,
  circles: [],
  hazards: [],
})
equal(broke, 'Not enough ore')

const blocked = placementIssue({
  kind: 'wall',
  x: home.x + 12,
  z: home.z,
  faction: 'earth',
  ore: 100,
  wallCount: 0,
  towerCount: 0,
  circles: [{ x: home.x + 12, z: home.z, r: 1 }],
  hazards: [],
})
equal(blocked, 'Blocked')

const ok = placementIssue({
  kind: 'wall',
  x: home.x + 14,
  z: home.z + 2,
  faction: 'earth',
  ore: 100,
  wallCount: 0,
  towerCount: 0,
  circles: [{ x: home.x, z: home.z, r: 1.4 }],
  hazards: [],
})
equal(ok, null)

const slid = slideVelocity(0, 1.2, 0, -4, 0.5, [{ x: 0, z: 0, r: 1 }])
assert(Math.abs(slid.vz) < 0.2 && Math.abs(slid.vx) < 0.2, 'velocity into a wall is removed')
const along = slideVelocity(0, 1.2, 3, -4, 0.5, [{ x: 0, z: 0, r: 1 }])
assert(along.vx > 2, 'slide keeps the tangent')

const pull = cameraPull(0, 0, 0, 10, [{ x: 0, z: 4, r: 1 }])
assert(pull < 10 && pull > 1, 'camera stops before a blocker')


// 8.3: the grid version pushes the same isolated pairs exactly as the plain one, and spreads a big crowd
{
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  // isolated pairs (no body touches two others): identical results
  const pairs = () => {
    const out: { x: number; z: number; radius: number }[] = []
    for (let i = 0; i < 60; i++) {
      const x = (i % 10) * 7, z = Math.floor(i / 10) * 7
      out.push({ x, z, radius: 0.55 }, { x: x + rnd() * 0.8, z: z + rnd() * 0.8, radius: 0.6 })
    }
    return out
  }
  seed = 7
  const a = pairs()
  seed = 7
  const b = pairs()
  separatePairs(a)
  separatePairsGrid(b)
  for (let i = 0; i < a.length; i++) {
    assert(Math.abs(a[i].x - b[i].x) < 1e-9 && Math.abs(a[i].z - b[i].z) < 1e-9)
  }
  // a packed crowd of 400: after a few rounds nobody overlaps much
  const crowd: { x: number; z: number; radius: number }[] = []
  for (let i = 0; i < 400; i++) crowd.push({ x: rnd() * 30, z: rnd() * 30, radius: 0.5 + rnd() * 0.2 })
  for (let r = 0; r < 30; r++) separatePairsGrid(crowd)
  let worst = 0
  for (let i = 0; i < crowd.length; i++) for (let j = i + 1; j < crowd.length; j++) {
    const d = Math.hypot(crowd[i].x - crowd[j].x, crowd[i].z - crowd[j].z)
    worst = Math.max(worst, (crowd[i].radius + crowd[j].radius) * 0.92 - d)
  }
  assert(worst < 0.15, `overlap ${worst}`)
  // small groups go through the plain version
  const s1 = [{ x: 0, z: 0, radius: 0.5 }, { x: 0.3, z: 0, radius: 0.5 }]
  const s2 = s1.map((o) => ({ ...o }))
  separatePairs(s1)
  separatePairsGrid(s2)
  assert(JSON.stringify(s1) === JSON.stringify(s2))
}

console.log('sim tests passed')
