// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/karate-flip-biomechanics/karate-flip.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { BONES, PARENT } from '../../../game/motion-rig.ts'
import { FLIP_KINDS, FLIP_PHASES, JOINT_LIMITS, KarateFlip, LandingDust, DUST, armWays, evaluateBackflip, evaluateFlip, evaluateSideFlipLeft, evaluateSideFlipRight, flipDuration, flipEvents, footTimes, makeFlipSample, phaseStart, spinRate, timingOf, type FlipKind, type FootPlant } from './index.ts'

const DEG = 180 / Math.PI
const near = (a: number, b: number, by: number, what: string): void => assert(Math.abs(a - b) <= by, `${what}: ${a} is not ${b} (within ${by})`)
const vec = (l: ArrayLike<number>, i: number): THREE.Vector3 => new THREE.Vector3(l[i], l[i + 1], l[i + 2])

// ---- the pure part ----

for (const kind of FLIP_KINDS) {
  const T = timingOf(kind)
  const total = flipDuration(kind)
  const first = evaluateFlip(kind, 0)
  const last = evaluateFlip(kind, total)
  for (const [s, spin, travel] of [[first, 0, 0], [last, 1, T.reach]] as const) {
    near(s.spin, spin, 1e-9, `${kind} spin at an end`)
    near(s.travel, travel, 1e-9, `${kind} travel at an end`)
    near(s.rise, 0, 1e-9, `${kind} height at an end`)
    near(s.hold, 0, 1e-9, `${kind} hold at an end`)
    assert(s.feet.every((f) => f.contact === 1), `${kind} stands at both ends`)
  }

  // the four phases, in order
  const seen: string[] = []
  const was = makeFlipSample()
  const now = makeFlipSample()
  evaluateFlip(kind, 0, was)
  let apex = 0
  const h = 1 / 480
  for (let t = h; t <= total; t += h) {
    evaluateFlip(kind, t, now)
    if (seen[seen.length - 1] !== now.phase) seen.push(now.phase)
    assert(now.spin >= was.spin && now.travel >= was.travel, `${kind} never turns or goes back (${t})`)
    // nothing jumps: 9 m/s, 3 turns a second, 1800 degrees a second of any limb are all more than it needs
    assert(Math.abs(now.rise - was.rise) < 9 * h, `${kind} height jumps at ${t}`)
    assert(now.spin - was.spin < 3 * h, `${kind} turn jumps at ${t}`)
    for (let i = 0; i < 30; i += 3) {
      near(vec(now.pose.limbs, i).length(), 1, 1e-6, `${kind} limb ${i}`)
      assert(vec(now.pose.limbs, i).angleTo(vec(was.pose.limbs, i)) * DEG < 1800 * h, `${kind} limb ${i / 3} jumps at ${t}`)
    }
    // no elbow or knee past its limits
    for (const side of [0, 15]) {
      const elbow = vec(now.pose.limbs, side).angleTo(vec(now.pose.limbs, side + 3)) * DEG
      assert(elbow > JOINT_LIMITS.elbow[0] - 1e-3 && elbow < JOINT_LIMITS.elbow[1] + 1e-3, `${kind} elbow ${elbow} at ${t}`)
      const knee = vec(now.pose.limbs, side + 6).angleTo(vec(now.pose.limbs, side + 9)) * DEG
      assert(knee > JOINT_LIMITS.knee[0] - 1e-3 && knee < JOINT_LIMITS.knee[1] + 1e-3, `${kind} knee ${knee} at ${t}`)
    }
    apex = Math.max(apex, now.rise)
    for (const k of ['spin', 'travel', 'rise'] as const) was[k] = now[k]
    was.pose.limbs.set(now.pose.limbs)
  }
  assert.deepEqual(seen, [...FLIP_PHASES], `${kind} phases`)
  assert(apex > 0.7 && apex < 1.1, `${kind} rises ${apex} m`)

  // it dips before it goes up, turns quickest as a ball, and gives in the landing
  assert(evaluateFlip(kind, T.coil).rise < -0.15, `${kind} coils`)
  assert(evaluateFlip(kind, phaseStart(kind, 'land') + T.absorb).rise < -0.2, `${kind} gives in the landing`)
  const ball = spinRate(kind, phaseStart(kind, 'rotate') + T.rotate * 0.42)
  assert(ball > 1.5 * spinRate(kind, phaseStart(kind, 'rotate') + 0.01) && ball > 1.3 * spinRate(kind, phaseStart(kind, 'land') - 0.01), `${kind} turns quickest as a ball`)
}

// the hands and feet trail; an elbow folds ahead of a hanging arm, never behind it
{
  const out = new Float64Array(6)
  for (let raise = -90; raise <= 200; raise += 10) for (const elbow of [-60, 0, 5, 90, 200]) {
    armWays(raise, 10, elbow, 0, 1, out, 0)
    // about the axis from the body outward, ahead is a turn below zero
    assert(new THREE.Vector3().crossVectors(vec(out, 0), vec(out, 3)).x < 0, `an elbow asked for ${elbow} at ${raise} folds the right way`)
  }
}

// right is left, mirrored
for (let t = 0; t < flipDuration('side-left'); t += 0.037) {
  const l = evaluateSideFlipLeft(t)
  const r = evaluateSideFlipRight(t)
  for (let i = 0; i < 15; i += 3) {
    near(l.pose.limbs[i], -r.pose.limbs[i + 15], 1e-9, 'mirrored x')
    near(l.pose.limbs[i + 1], r.pose.limbs[i + 16], 1e-9, 'mirrored y')
  }
  near(l.feet[0].contact, r.feet[1].contact, 1e-9, 'mirrored feet')
}
assert.deepEqual(evaluateBackflip(0.4), evaluateFlip('backflip', 0.4))

// ---- on a skeleton ----

/** The shared skeleton with every bone's own axes turned some odd way, as exported ones are. */
function makeFigure(): THREE.Group {
  const at: Record<string, [number, number, number]> = {
    root: [0, 0, 0], pelvis: [0, 0.95, 0], spine_01: [0, 1.05, 0], spine_02: [0, 1.17, 0], spine_03: [0, 1.3, 0], neck_01: [0, 1.5, 0], Head: [0, 1.6, 0.02],
    thigh: [0.09, 0.92, 0], calf: [0.11, 0.5, 0.09], foot: [0.12, 0.09, 0], ball: [0.13, 0.02, 0.14],
    clavicle: [0.03, 1.44, 0], upperarm: [0.18, 1.44, 0], lowerarm: [0.26, 1.18, 0.02], hand: [0.22, 1.24, 0.26],
  }
  const world = new Map<string, THREE.Matrix4>()
  const made = new Map<string, THREE.Object3D>()
  const figure = new THREE.Group()
  BONES.forEach((name, i) => {
    const m = /^(.*)_([lr])$/.exec(name)
    const p = at[name] ?? (m && at[m[1]])
    if (!p) return
    const o = new THREE.Object3D()
    o.name = name
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(i * 0.7, i * 1.3, i * 0.4))
    const w = new THREE.Matrix4().compose(new THREE.Vector3(m && m[2] === 'r' ? -p[0] : p[0], p[1], p[2] + (m && m[2] === 'r' && /foot|ball/.test(name) ? -0.12 : 0)), turn, new THREE.Vector3(1, 1, 1))
    const parent = PARENT[i] < 0 ? null : BONES[PARENT[i]]
    const local = parent ? world.get(parent)!.clone().invert().multiply(w) : w.clone()
    local.decompose(o.position, o.quaternion, o.scale)
    world.set(name, w)
    made.set(name, o)
    ;(parent ? made.get(parent)! : figure).add(o)
  })
  return figure
}
const point = (f: THREE.Object3D, n: string): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(f.getObjectByName(n)!.matrixWorld)

for (const kind of FLIP_KINDS) for (const fps of [30, 60, 144]) {
  const what = `${kind} at ${fps}`
  const figure = makeFigure()
  figure.scale.setScalar(1.09)
  figure.position.set(3, 0.5, -2)
  figure.rotation.y = 0.8
  figure.updateMatrixWorld(true)
  const bones = BONES.flatMap((n) => figure.getObjectByName(n) ?? [])
  const rest = bones.map((b) => b.quaternion.clone())
  const start = figure.position.clone()
  const log: string[] = []
  const plants: FootPlant[] = []
  const flip = KarateFlip.find(figure, { onPhase: (p) => log.push(p), onTakeoff: () => log.push('takeoff'), onFootPlant: (p) => { log.push('plant'); plants.push(p) }, onEnd: () => log.push('end') })!
  const stood = { l: point(figure, 'ball_l'), r: point(figure, 'ball_r') }
  assert(flip.start(kind) && !flip.start(kind), `${what}: one at a time`)
  const times = footTimes(kind)
  const down: Record<string, THREE.Vector3> = {}
  let highest = 0
  let n = 0
  while (flip.update(1 / fps)) {
    n++
    assert(n < 1000, 'it ends')
    ;(['l', 'r'] as const).forEach((s, i) => {
      const ball = point(figure, `ball_${s}`)
      assert(ball.y > 0.5 - 0.01, `${what}: a foot sinks to ${ball.y - 0.5}`)
      // planted: it stays where it is (the last toe may peel off a little sooner)
      if (flip.time < times[i].off - 0.03) assert(ball.distanceTo(stood[s]) < 0.004, `${what}: foot ${s} slides ${ball.distanceTo(stood[s])} at ${flip.time}`)
      if (flip.time >= times[i].on) assert(ball.distanceTo((down[s] ??= ball)) < 0.004, `${what}: foot ${s} slides ${ball.distanceTo(down[s])} after landing at ${flip.time}`)
      const [a, b, c] = ['upperarm', 'lowerarm', 'hand'].map((j) => point(figure, `${j}_${s}`))
      assert(b.clone().sub(a).angleTo(c.sub(b)) * DEG > JOINT_LIMITS.elbow[0] - 0.1, `${what}: elbow ${s} locks at ${flip.time}`)
    })
    highest = Math.max(highest, point(figure, 'pelvis').y)
  }
  assert(highest > 0.5 + 0.95 * 1.09 + 0.7, `${what}: rises to ${highest}`)
  assert.deepEqual(log, flipEvents(kind).map((e) => (e.type === 'phase' ? e.phase : e.type)), `${what}: events`)
  assert.equal(plants.length, 2)
  for (const p of plants) {
    assert(Math.abs(p.y - 0.5) < 0.05 && p.strength > 0.5 && p.strength <= 1, `${what}: a plant on the ground`)
    near(p.at, times[p.foot === 'left' ? 0 : 1].on, 1e-9, `${what}: the exact moment`)
  }
  // carried the right way: behind them, or to a side
  const went = figure.position.clone().sub(start).applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.8)
  assert(kind === 'backflip' ? went.z < -1.3 && Math.abs(went.x) < 1e-6 : went.x * (kind === 'side-left' ? 1 : -1) > 1.2 && Math.abs(went.z) < 1e-6, `${what}: went ${went.toArray()}`)
  // and every bone is the clip's again
  bones.forEach((b, i) => assert(b.quaternion.angleTo(rest[i]) < 1e-6, `${what}: ${b.name} is given back`))
}

// one long frame still tells everything in order; a wall in the way is the carrier's; letting go is quick, and only once down
{
  const figure = makeFigure()
  let ends = 0
  let plants = 0
  let asked = 0
  const flip = KarateFlip.find(figure, { carry: (x, z) => { asked += Math.hypot(x, z) }, onEnd: () => ends++, onFootPlant: (p) => { plants++; assert([p.x, p.y, p.z].every(Number.isFinite)) } })!
  flip.start('backflip')
  assert(flip.update(5) === false && ends === 1 && plants === 2, 'one long frame')
  assert(asked > 1.3 && figure.position.length() === 0, 'the carrier moves it')
  flip.start('side-left')
  while (!flip.airborne) flip.update(1 / 60)
  flip.letGo()
  assert(!flip.landed && !flip.start('backflip'), 'nothing in the air')
  while (!flip.landed) flip.update(1 / 60)
  flip.letGo()
  let n = 0
  while (flip.update(1 / 60)) n++
  assert(n <= 11, `let go in ${n} frames`)
  flip.start('backflip')
  for (let i = 0; i < 30; i++) flip.update(1 / 60)
  flip.cancel()
  assert(!flip.active && ends === 2, 'cancelled without a word')
}
assert.equal(KarateFlip.find(new THREE.Group()), null)

// a clip that runs every frame, or only now and then: the flip never piles up on itself
{
  const poses = [1, 4].map((every) => {
    const figure = makeFigure()
    const spine = figure.getObjectByName('spine_02')!
    const own = spine.quaternion.clone()
    const flip = KarateFlip.find(figure)!
    flip.start('backflip')
    for (let i = 0; i < 40; i++) {
      if (i % every === 0) spine.quaternion.copy(own)
      flip.update(1 / 60)
    }
    return spine.quaternion.clone()
  })
  assert(poses[0].angleTo(poses[1]) < 1e-6, 'the same with a slow clip')
}

// ---- the dust ----
{
  const dust = new LandingDust({ quality: 'low' })
  assert(!dust.live && dust.object.geometry.drawRange.count === 0)
  dust.burst({ x: 1, y: 0, z: 2 })
  assert(dust.live && dust.object.geometry.drawRange.count === DUST.pool)
  const born = dust.object.geometry.getAttribute('aLook')
  assert.equal(Array.from({ length: DUST.pool }, (_, i) => born.getX(i)).filter((t) => t >= 0).length, DUST.count.low)
  for (let i = 0; i < 60; i++) dust.update(1 / 60)
  assert(!dust.live && dust.object.geometry.drawRange.count === 0, 'it settles')
  dust.burst({ x: 0, y: 0, z: 0, strength: 0 })
  assert(!dust.live)
  dust.dispose()
}
const kinds: FlipKind[] = [...FLIP_KINDS]
console.log(`karate-flip: ${kinds.join(', ')} ok`)
