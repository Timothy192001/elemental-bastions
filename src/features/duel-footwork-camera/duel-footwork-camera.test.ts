// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/duel-footwork-camera/duel-footwork-camera.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FootworkLayer, type Scene } from './layer.ts'
import { FOOTWORK, LANE, clearShare, makeSprung, overPosts, stepFree, stepSprung, wish, type Body, type Look } from './rules.ts'

const DT = 1 / 60
const look = (more: Partial<Look> = {}): Look => ({ ex: 0, ez: -5, fx: 0, fz: 1, half: Math.tan((29 * Math.PI) / 180) * (844 / 390), upright: 0, px: 0, pz: 0, py: 0, vx: 0, vz: 0, charge: 0, threat: -1, walled: false, calm: false, ...more })
const want = (v: Look, foes: Body[]): Float64Array => {
  const s = makeSprung()
  wish(s, v, foes)
  return s.to
}

// ---- where it wants to be
{
  const one = want(look(), [{ x: 0, z: 6 }])
  assert.equal(one[LANE.back], 0, 'a foe in the middle needs no more room')
  assert.ok(Math.abs(one[LANE.side]) < 1e-9)
  const spread = want(look(), [{ x: -7, z: 1 }, { x: 0, z: 6 }, { x: 7, z: 1 }])
  assert.ok(spread[LANE.back] > 0.3 && spread[LANE.back] <= FOOTWORK.most, 'three abreast: a step back')
  assert.ok(Math.abs(spread[LANE.side]) < 1e-9, 'evenly to both sides: straight on')
  // looking along +z the picture's right is -x
  assert.ok(want(look(), [{ x: -4, z: 5 }])[LANE.side] > 0.3)
  assert.ok(want(look(), [{ x: 4, z: 5 }])[LANE.side] < -0.3)
  assert.equal(Math.abs(want(look({ upright: 1 }), [{ x: 4, z: 5 }])[LANE.side]), 0, 'an upright phone keeps the player in the middle')
  assert.equal(Math.abs(want(look(), [{ x: 3, z: -8 }])[LANE.side]), 0, 'nobody behind the camera pulls at it')
  // (nor does anybody pop in or out: a foe walking in from afar, and one going round the player)
  for (const path of [(u: number) => ({ x: 5, z: 25 - 24 * u }), (u: number) => ({ x: 6 * Math.sin(u * 6.28), z: 6 * Math.cos(u * 6.28) })]) {
    let was = want(look(), [path(0)]).slice()
    for (let i = 1; i <= 600; i++) {
      const now = want(look(), [path(i / 600)]).slice()
      for (const lane of [LANE.back, LANE.low, LANE.side]) assert.ok(Math.abs(now[lane] - was[lane]) < 0.12, `lane ${lane} jumps at ${i}`)
      was = now
    }
  }
  assert.ok(want(look(), [{ x: 0, z: 2 }])[LANE.low] > 0.4, 'toe to toe: down to the shoulders')
  assert.equal(want(look(), [{ x: 0, z: 9 }])[LANE.low], 0)
  assert.equal(want(look({ walled: true }), [{ x: 0, z: 2 }])[LANE.low], 0, 'a raised wall is looked over')
  assert.equal(want(look({ py: 2 }), [{ x: 0, z: 2 }])[LANE.low], 0, 'nor in a leap')
  assert.equal(want(look({ vx: 8 }), [])[LANE.runX], 0, 'a sprint is no dash')
  assert.ok(want(look({ vx: 20 }), [])[LANE.runX] > 0.99)
  assert.equal(want(look({ charge: 0.7 }), [])[LANE.push], 0.7)
  assert.equal(want(look({ threat: 0.2 }), [])[LANE.brace], 1)
  assert.equal(want(look({ threat: 2 }), [])[LANE.brace], 0)
  const calm = want(look({ calm: true, vx: 20, charge: 1, threat: 0.1 }), [{ x: 0, z: 2 }])
  for (const lane of [LANE.low, LANE.runX, LANE.push, LANE.brace]) assert.equal(calm[lane], 0, 'Reduce motion: only the room it needs')
}

// ---- the springs: there, softly, never past it, the same at any frame rate
{
  const ends: number[] = []
  for (const fps of [30, 60, 120]) {
    const s = makeSprung()
    s.to[LANE.back] = 2
    let was = 0
    for (let i = 0; i < fps * 0.5; i++) {
      stepSprung(s, 1 / fps)
      assert.ok(s.at[LANE.back] >= was && s.at[LANE.back] <= 2 + 1e-9)
      was = s.at[LANE.back]
    }
    ends.push(was)
  }
  assert.ok(Math.max(...ends) - Math.min(...ends) < 1e-6)
  const s = makeSprung()
  s.to.fill(1)
  stepSprung(s, 0)
  assert.equal(s.at[0], 0, 'paused: nothing moves')
}

// ---- walls
{
  const wall = (_x: number, z: number, pad: number): boolean => z < -6 + pad
  assert.equal(clearShare(0, -3, 0, 1, 0.3, wall), 1)
  const k = clearShare(0, -5, 0, -2, 0.3, wall)
  assert.ok(k > 0.1 && k < 0.4)
  assert.ok(stepFree(1, 0, DT, 2) > 0.9 && stepFree(1, 0, DT, 2) < 1, 'gives way softly')
  assert.ok(stepFree(0, 1, DT, 2) < 0.05, '... and comes back slowly')
}

// ---- the layer, on a camera that follows a player like the game's
interface Play {
  me?: (t: number) => { x: number; z: number }
  foes?: (t: number) => Body[]
  more?: (t: number) => Partial<Scene>
  seconds?: number
  portrait?: boolean
}
function run(o: Play, each: (t: number, moved: THREE.Vector3, camera: THREE.PerspectiveCamera, layer: FootworkLayer) => void): void {
  const camera = new THREE.PerspectiveCamera(58, o.portrait ? 390 / 844 : 844 / 390, 0.1, 500)
  const layer = new FootworkLayer()
  const base = new THREE.Vector3()
  const aim = new THREE.Vector3()
  const scene: Scene = { dt: DT, live: true, off: 0, me: { x: 0, y: 0, z: 0 }, foes: [], charge: 0, threat: -1, posts: [], calm: false, solid: () => false, ground: () => 0 }
  for (let i = 0; i < (o.seconds ?? 3) * 60; i++) {
    const t = i * DT
    const p = o.me?.(t) ?? { x: 0, z: 0 }
    Object.assign(scene, { me: { x: p.x, y: 0, z: p.z }, foes: o.foes?.(t) ?? [{ x: 0, z: 5 }], ...o.more?.(t) })
    base.set(p.x, 2.7, p.z - 5)
    camera.position.copy(base)
    camera.lookAt(aim.set(p.x, 1.25, p.z + 0.8))
    layer.place(camera, scene)
    each(t, camera.position.clone().sub(base), camera, layer)
  }
}

// a dash of 20 m/s for 0.28 s, a charge let go, a foe gone on the spot: no frame jumps
for (const portrait of [false, true]) {
  let was: THREE.Vector3 | null = null
  let turned: THREE.Quaternion | null = null
  let far = 0
  run({
    portrait,
    seconds: 6,
    me: (t) => ({ x: t < 2 ? 0 : t < 2.28 ? (t - 2) * 20 : 5.6, z: 0 }),
    foes: (t) => (t < 5 ? [{ x: -3, z: 4 }, { x: 5, z: 6 }] : [{ x: 5, z: 6 }]),
    more: (t) => ({ charge: t > 3 && t < 4 ? t - 3 : 0 }),
  }, (t, m, camera) => {
    if (was) assert.ok(m.distanceTo(was) < 0.09, `the eye jumps ${m.distanceTo(was).toFixed(3)} m at ${t.toFixed(2)}`)
    if (turned) assert.ok(camera.quaternion.angleTo(turned) < 0.02, `the view jumps at ${t.toFixed(2)}`)
    was = m
    turned = camera.quaternion.clone()
    far = Math.max(far, m.length())
  })
  assert.ok(far > 0.3 && far < 3.5, `${far}`)
}

// charged: in on the player; and it lets go again
{
  let full = 0
  let after = 9
  run({ seconds: 5, foes: () => [{ x: 0, z: 10 }], more: (t) => ({ charge: t > 1 && t < 3 ? Math.min(1, t - 1) : 0 }) }, (t, m) => {
    if (Math.abs(t - 2.95) < DT / 2) full = m.z
    if (t > 4.9) after = Math.abs(m.z)
  })
  assert.ok(full > 0.45, `${full}`)
  assert.ok(after < 0.05, `${after}`)
}

// a wall right behind the camera, with three foes that ask for room: never in it, wherever the player goes
{
  let least = Infinity
  run({ seconds: 6, me: (t) => ({ x: 0, z: Math.sin(t) }), foes: () => [{ x: -9, z: 2 }, { x: 9, z: 2 }, { x: 0, z: 6 }], more: () => ({ solid: (_x, z, pad) => z < -6.6 + pad }) }, (_t, _m, camera) => {
    least = Math.min(least, camera.position.z + 6.6)
  })
  assert.ok(least >= FOOTWORK.hard - 1e-6, `${least}`)
  // nor under the ground
  run({ foes: () => [{ x: 0, z: 1 }], more: () => ({ ground: () => 1.9 }) }, (_t, _m, camera, layer) => assert.ok(layer.moved === 0 || camera.position.y >= 1.9 + 0.7 - 1e-6))
}

// running, sprinting and dashing past columns: the camera comes forward in good time and never stands in one
for (const speed of [5, 8, 20]) {
  let was: THREE.Vector3 | null = null
  const x = (t: number): number => (t < 2 ? 0 : (t - 2) * speed)
  const cols = [6, 16, 30].map((c) => ({ x: c, z: -6.2, r: 0.4 }))
  run({ me: (t) => ({ x: x(t), z: 0 }), foes: (t) => [{ x: x(t) - 9, z: 2 }, { x: x(t) + 9, z: 2 }], more: () => ({ solid: (px, pz, pad) => cols.some((c) => Math.hypot(px - c.x, pz - c.z) < c.r + pad) }) }, (t, m, camera) => {
    for (const c of cols) assert.ok(m.length() < 1e-6 || Math.hypot(camera.position.x - c.x, camera.position.z - c.z) >= c.r + FOOTWORK.hard - 1e-6)
    if (was) assert.ok(m.distanceTo(was) < 0.2, `${m.distanceTo(was).toFixed(2)} m at ${speed} m/s, ${t.toFixed(2)}`)
    was = m
  })
}

// a raised wall is looked over, rising to it softly
{
  const posts = [{ x: 0, z: -6, r: 0.6, top: 3 }]
  assert.equal(overPosts(0, 2, -6, posts), 3 + FOOTWORK.over)
  assert.equal(overPosts(0, 2, -9, posts), 2)
  assert.equal(overPosts(0, 5, -6, posts), 5)
  for (let z = -9, was = 2; z < -6; z += 0.05) {
    const y = overPosts(0, 2, z, posts)
    assert.ok(y >= was && y - was < 0.12)
    was = y
  }
}

// a filmed moment has the picture to itself after a breath, even one that begins with a cut; and a new round starts at rest
{
  let was: THREE.Vector3 | null = null
  run({ foes: () => [{ x: -9, z: 2 }, { x: 9, z: 2 }], seconds: 5, more: (t) => ({ off: t > 2 && t < 3 ? 3 : 0 }) }, (t, m) => {
    if (t > 2 + FOOTWORK.yield + 2 * DT && t < 3) assert.equal(m.length(), 0)
    if (was) assert.ok(m.distanceTo(was) < 0.16, `${m.distanceTo(was)} at ${t}`)
    was = m
  })
  run({ me: (t) => ({ x: t < 2 ? 0 : 12, z: 0 }), foes: (t) => [{ x: t < 2 ? 0 : 12, z: 5 }] }, (t, _m, _c, layer) => t > 2 && assert.ok(layer.info.run < 1e-6, 'being put on a mark is no dash'))
  // a Shed Step: four metres in one frame, and the camera's own part of it goes on as if nothing had been
  was = null
  run({ me: (t) => ({ x: t < 2 ? 0 : 4, z: 0 }), foes: () => [{ x: 0, z: 5 }, { x: 8, z: 3 }] }, (_t, m) => {
    if (was) assert.ok(m.distanceTo(was) < 0.09, `${m.distanceTo(was)}`)
    was = m
  })
  // the fight is over: softly back to the game's own camera
  let left = 9
  run({ foes: () => [{ x: 0, z: 2 }], more: (t) => ({ live: t < 2 }) }, (_t, m) => (left = m.length()))
  assert.ok(left < 0.01)
}

console.log('duel-footwork-camera: ok')
