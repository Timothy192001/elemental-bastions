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

// Speed pass: the collision loops compare squared distances before taking a square root. They must move
// fighters exactly as the old Math.hypot versions did (kept here as the reference).
{
  type C = { x: number; z: number; r: number }
  const oldResolve = (x: number, z: number, radius: number, circles: C[], limit: number) => {
    let px = x
    let pz = z
    for (let pass = 0; pass < 2; pass++) {
      for (const c of circles) {
        let ox = px - c.x
        let oz = pz - c.z
        let d = Math.hypot(ox, oz)
        const min = c.r + radius
        if (d < min) {
          if (d < 1e-5) { ox = 1; oz = 0; d = 1 }
          const push = min - d
          px += (ox / d) * push
          pz += (oz / d) * push
        }
      }
    }
    const m = limit - radius
    return { x: Math.max(-m, Math.min(m, px)), z: Math.max(-m, Math.min(m, pz)) }
  }
  const oldSlide = (x: number, z: number, vx: number, vz: number, radius: number, circles: C[]) => {
    let ox = vx
    let oz = vz
    for (const c of circles) {
      const dx = x - c.x
      const dz = z - c.z
      const d = Math.hypot(dx, dz) || 1
      if (d > c.r + radius + 0.45) continue
      const nx = dx / d
      const nz = dz / d
      const into = ox * nx + oz * nz
      if (into < 0) { ox -= nx * into; oz -= nz * into }
    }
    return { vx: ox, vz: oz }
  }
  const oldDesired = (x: number, z: number, tx: number, tz: number, speed: number, radius: number, circles: C[]) => {
    let dx = tx - x
    let dz = tz - z
    const len = Math.hypot(dx, dz) || 1
    dx /= len
    dz /= len
    let ax = dx
    let az = dz
    for (const c of circles) {
      const ox = x - c.x
      const oz = z - c.z
      const d = Math.hypot(ox, oz) || 0.0001
      const influence = c.r + radius + 2.6
      if (d < influence) {
        const push = (influence - d) / influence
        ax += (ox / d) * push * 1.85
        az += (oz / d) * push * 1.85
      }
    }
    const mag = Math.hypot(ax, az) || 1
    return { vx: (ax / mag) * speed, vz: (az / mag) * speed }
  }
  let seed = 7
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
  const close = (a: number, b: number) => Math.abs(a - b) < 1e-9
  for (let n = 0; n < 4000; n++) {
    const circles: C[] = []
    for (let k = 0; k < 12; k++) circles.push({ x: rnd() * 12 - 6, z: rnd() * 12 - 6, r: 0.2 + rnd() * 2 })
    if (n % 50 === 0) circles.push({ x: 1, z: 1, r: 1 }) // a fighter standing on a collider's centre
    const x = n % 50 === 0 ? 1 : rnd() * 10 - 5
    const z = n % 50 === 0 ? 1 : rnd() * 10 - 5
    const radius = 0.3 + rnd() * 0.5
    const a = resolveCircle(x, z, radius, circles, 4)
    const b = oldResolve(x, z, radius, circles, 4)
    assert(close(a.x, b.x) && close(a.z, b.z), `resolveCircle differs at ${n}`)
    const vx = rnd() * 8 - 4
    const vz = rnd() * 8 - 4
    const s1 = slideVelocity(x, z, vx, vz, radius, circles)
    const s2 = oldSlide(x, z, vx, vz, radius, circles)
    assert(close(s1.vx, s2.vx) && close(s1.vz, s2.vz), `slideVelocity differs at ${n}`)
    const d1 = desiredVelocity(x, z, vx * 5, vz * 5, 5, radius, circles)
    const d2 = oldDesired(x, z, vx * 5, vz * 5, 5, radius, circles)
    assert(close(d1.vx, d2.vx) && close(d1.vz, d2.vz), `desiredVelocity differs at ${n}`)
  }
}

console.log('sim tests passed')
