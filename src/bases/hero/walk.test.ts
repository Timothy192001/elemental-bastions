// Run: node --experimental-transform-types --disable-warning=ExperimentalWarning src/bases/hero/walk.test.ts
// The base hero's arms from standing to a sprint: the rules by themselves, then the five exported fighters' real skeletons
// and clips on the real walk, with the plugins that also touch a hero's stride switched on.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import motion from '../../features/astra-hero-motion-v7/register.ts'
import breathing from '../../features/hero-breathing-micro-motion/register.ts'
import polish from '../../features/hero-locomotion-polish/register.ts'
import telegraph from '../../features/hero-combat-telegraph-poses/register.ts'
import { armDepth } from '../../features/hero-locomotion-polish/clearance.ts'
import { TestHero, fighter } from '../../features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../../features/types.ts'
import { WALKER } from '../walker/walker.ts'
import { CITY_GAIT, CityWalk, armSwing, gaitMix, naturalArms, type ArmSwing } from './walk.ts'

const DEG = 180 / Math.PI
const JOG = WALKER.speed
const RUN = WALKER.speed * WALKER.sprint

// ---- one gait goes over into the next: no step, no gap, none skipped
assert.deepEqual(gaitMix(0), { move: 0, jog: 0, run: 0 })
assert.deepEqual(gaitMix(1.5), { move: 1, jog: 0, run: 0 }, 'a walk is only a walk')
assert.deepEqual(gaitMix(JOG), { move: 1, jog: 1, run: 0 }, 'the stick all the way over jogs')
assert.deepEqual(gaitMix(RUN), { move: 1, jog: 0, run: 1 }, 'and a sprint is all of a run, not half of one')
const KEYS = Object.keys(CITY_GAIT.stand) as (keyof ArmSwing)[]
let before = { ...armSwing(gaitMix(0)) }
for (let v = 0; v <= RUN + 1; v += 0.01) {
  const m = gaitMix(v)
  for (const x of [m.move, m.jog, m.run, m.jog + m.run]) assert.ok(x >= 0 && x <= 1 + 1e-9, `shares at ${v}`)
  const a = { ...armSwing(m) }
  for (const k of KEYS) assert.ok(Math.abs(a[k] - before[k]) < 1.2, `${k} goes on smoothly at ${v.toFixed(2)}`)
  assert.ok(a.elbow >= before.elbow - 1e-9, `the elbow only closes with speed (${v.toFixed(2)})`)
  if (v > CITY_GAIT.walkAt[1]) assert.ok(a.swing >= before.swing - 1e-9, `the swing only grows with speed (${v.toFixed(2)})`)
  before = a
}

// ---- the arms' own bounds, at every speed and wherever the legs are
const o = new Float64Array(12)
const ahead = (i: number): number => Math.atan2(o[i + 2], -o[i + 1]) * DEG
const elbow = (i: number): number => Math.acos(Math.min(1, o[i] * o[i + 3] + o[i + 1] * o[i + 4] + o[i + 2] * o[i + 5])) * DEG
for (let v = 0; v <= RUN; v += 0.05)
  for (let lead = -1.2; lead <= 1.2; lead += 0.05) {
    naturalArms(o, lead, gaitMix(v))
    for (const i of [0, 6]) {
      assert.ok(ahead(i) > -56 && ahead(i) < 26, `shoulder ${ahead(i)} at ${v}`)
      assert.ok(elbow(i) > 12 && elbow(i) < 97, `elbow ${elbow(i)} at ${v}`)
      assert.ok(ahead(i + 3) > ahead(i), 'an elbow never bends backward')
      assert.ok(Math.abs(Math.hypot(o[i], o[i + 1], o[i + 2]) - 1) < 1e-9)
    }
    // the other arm does the same half a stride later
    const l = [...o.slice(0, 6)]
    naturalArms(o, -lead, gaitMix(v))
    l.forEach((x, k) => assert.ok(Math.abs(x * (k % 3 ? 1 : -1) - o[6 + k]) < 1e-9, 'left and right are alike'))
  }

// ---- on the drawn skeletons, plugins and all
const ctx = { scene: new THREE.Scene(), element: 'fire', mode: 'city', phase: 'menu', player: () => null, hook: () => undefined } as unknown as FeatureContext
const off = [motion, breathing, telegraph, polish].map((p) => p.mount?.(ctx))

const Q = new THREE.Quaternion()
const P = new THREE.Quaternion()
class Hero extends TestHero {
  constructor(lib: ReturnType<typeof fighter>, calm: boolean) {
    super(lib, calm)
    this.holder.name = 'base-hero-flame'
  }

  readonly gait = new CityWalk()
  private readonly was = new Map<string, THREE.Quaternion>()
  /** the most any arm joint turned in this frame (degrees) */
  jolt = 0

  go(stick: number, sprint = false): void {
    this.frame(stick, 0, sprint)
    this.gait.update(1 / 60, this.drive.body, this.state)
    this.holder.updateMatrixWorld(true)
    this.jolt = 0
    for (const n of ['upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r']) {
      const q = this.bone(n).quaternion
      const w = this.was.get(n)
      if (w) this.jolt = Math.max(this.jolt, w.angleTo(q) * DEG)
      this.was.set(n, q.clone())
    }
  }

  bone(n: string): THREE.Object3D {
    return this.holder.getObjectByName(n)!
  }

  arm(s: 'l' | 'r'): { swing: number; fore: number; out: number; elbow: number; hinge: number; roll: number; hand: THREE.Vector3 } {
    const k = s === 'l' ? 1 : -1
    const a = this.at(`upperarm_${s}`, true)
    const e = this.at(`lowerarm_${s}`, true)
    const h = this.at(`hand_${s}`, true)
    const u = e.clone().sub(a).normalize()
    const f = h.clone().sub(e).normalize()
    // the elbow's hinge is the upper arm's own x: how far the arm folds away from it
    const x = new THREE.Vector3(1, 0, 0).applyQuaternion(this.bone(`upperarm_${s}`).getWorldQuaternion(Q)).applyQuaternion(this.holder.getWorldQuaternion(P).invert())
    // and what the forearm turns about its own length, against how it rests
    const r = this.bone(`lowerarm_${s}`).quaternion
    return {
      swing: Math.atan2(u.z, -u.y) * DEG,
      fore: Math.atan2(f.z, -f.y) * DEG,
      out: Math.asin(u.x * k) * DEG,
      elbow: u.angleTo(f) * DEG,
      hinge: u.clone().cross(f).angleTo(x) * DEG,
      roll: Math.abs(2 * Math.atan2(r.y, r.w)) * DEG,
      hand: h.sub(this.at('pelvis', true)).multiply(new THREE.Vector3(k, 1, 1)),
    }
  }

  lean(): number {
    const d = this.at('neck_01', true).sub(this.at('pelvis', true))
    return Math.atan2(d.z, d.y) * DEG
  }
}

const span = (x: number[]): [number, number] => [Math.min(...x), Math.max(...x)]
const within = (x: number[], lo: number, hi: number, what: string): void => {
  const [a, b] = span(x)
  assert.ok(a >= lo && b <= hi, `${what}: ${a.toFixed(1)}..${b.toFixed(1)} is not in ${lo}..${hi}`)
}

for (const name of ['stone', 'earth', 'fire', 'air', 'water']) {
  const lib = fighter(name)
  const { leg } = lib.rest
  const bob: number[] = []
  for (const [gait, stick, sprint, elbows, swings, lean] of [
    ['walk', 0.3, false, [18, 36], [-22, 22], [1, 4]],
    ['brisk walk', 0.45, false, [18, 36], [-24, 24], [1, 4]],
    ['jog', 1, false, [69, 86], [-42, 12], [3, 6]],
    ['run', 1, true, [81, 96], [-56, 26], [5, 9]],
  ] as const) {
    const h = new Hero(lib, true)
    for (let i = 0; i < 120; i++) h.go(stick, sprint)
    const all = { l: [] as ReturnType<Hero['arm']>[], r: [] as ReturnType<Hero['arm']>[] }
    const leans: number[] = []
    const hips: number[] = []
    let against = 0
    const crossings: number[] = []
    let lastLead = 0
    for (let i = 0; i < 120; i++) {
      h.go(stick, sprint)
      assert.ok(h.jolt < 12, `${name} ${gait}: no arm flips (${h.jolt.toFixed(1)} degrees in a frame)`)
      all.l.push(h.arm('l'))
      all.r.push(h.arm('r'))
      leans.push(h.lean())
      hips.push(h.at('pelvis', true).y)
      const lead = h.at('calf_r', true).z - h.at('calf_l', true).z
      against += (all.l[i].swing - all.r[i].swing) * lead
      if (i && lastLead <= 0 && lead > 0) crossings.push(i - lead / (lead - lastLead))
      lastLead = lead
      if (stick === 1) for (const a of [0, 1] as const) assert.ok(armDepth(h.drive.body.graph.pose, lib.rest, a) < 0.005, `${name} ${gait}: arm clear of the body`)
    }
    const msg = `${name} ${gait}`
    for (const a of [all.l, all.r]) {
      within(a.map((x) => x.elbow), elbows[0], elbows[1], `${msg} elbow`)
      within(a.map((x) => x.swing), swings[0], swings[1], `${msg} shoulder`)
      within(a.map((x) => x.out), 8, 19, `${msg} shoulder out`)
      within(a.map((x) => x.hinge), 0, stick === 1 ? 6 : 15, `${msg} folds on the hinge`)
      within(a.map((x) => x.roll), 0, 2, `${msg} forearm roll`)
      // (leg lengths) on its own side, from the hip to the chest
      within(a.map((x) => x.hand.x / leg), 0.2, 0.46, `${msg} hand beside the body`)
      within(a.map((x) => x.hand.y / leg), stick === 1 ? 0.06 : -0.06, 0.62, `${msg} hand height`)
      const [back, front] = span(a.map((x) => x.swing))
      assert.ok(front - back > (stick === 1 ? 35 : 20), `${msg}: the arm really swings`)
    }
    assert.ok(against > 0, `${msg}: arms go against the legs`)
    // One positive crossing per full stride, measured on the rendered knees.
    if (stick === 1) {
      const cadence = 120 * 60 * (crossings.length - 1) / (crossings[crossings.length - 1] - crossings[0])
      assert.ok(cadence > 175 && cadence < 200, `${msg} cadence ${cadence}`)
    }
    within(leans, lean[0], lean[1], `${msg} lean`)
    const [low, high] = span(hips)
    bob.push(high - low)
  }
  assert.ok(bob[2] > bob[0] * 1.4 && bob[2] < 0.1, `${name}: a jog bounces (${bob.map((x) => x.toFixed(3))})`)

  // ---- up through every speed and back, then a dead stop out of a sprint
  const h = new Hero(lib, true)
  const drive = (n: number, stick: (u: number) => number, sprint = false): void => {
    for (let i = 0; i < n; i++) {
      h.go(stick(i / n), sprint)
      assert.ok(h.jolt < 12, `${name} between gaits: no snap (${h.jolt.toFixed(1)} at ${h.walk.speed.toFixed(2)} m/s)`)
      for (const s of ['l', 'r'] as const) {
        const a = h.arm(s)
        assert.ok(a.elbow > 12 && a.elbow < 97 && a.swing > -56 && a.swing < 26 && a.roll < 2 && a.hand.x > 0.2 * leg && a.hinge < 15,
          `${name} at ${h.walk.speed.toFixed(2)} m/s: ${JSON.stringify(a)}`)
      }
    }
  }
  drive(60, () => 0)
  drive(300, (u) => u)
  drive(90, () => 1, true)
  assert.ok(h.gait.mix.run > 0.99)
  drive(90, () => 1)
  assert.ok(h.gait.mix.jog > 0.99 && h.gait.mix.run < 0.01)
  drive(90, () => 1, true)
  drive(120, () => 0)
  assert.ok(h.gait.mix.move < 0.01, 'and stands at ease again')
  within([h.arm('l').elbow, h.arm('r').elbow], 14, 28, `${name} at ease`)

  // ---- the legs stay the library's: nothing here moves a boot
  const a = new Hero(lib, true)
  const b = new TestHero(lib, true)
  b.holder.name = a.holder.name
  for (let i = 0; i < 150; i++) {
    a.go(1, i > 80)
    b.frame(1, 0, i > 80)
    for (const n of ['foot_l', 'foot_r', 'ball_l', 'ball_r']) assert.ok(a.at(n).distanceTo(b.at(n)) < 1e-4, `${name}: ${n} where the library put it`)
  }

  // ---- a hero who is not at ease is left alone
  const c = new Hero(lib, false)
  c.go(1)
  for (let i = 0; i < 30; i++) c.go(1)
  assert.equal(c.gait.update(1 / 60, c.drive.body, c.state), false)
}

// ---- one gait and no second one laid over it: the combat layer that also meets this body adds nothing to a stride
{
  const lib = fighter('fire')
  const route = (): number[] => {
    const h = new Hero(lib, true)
    const all: number[] = []
    for (let i = 0; i < 300; i++) {
      h.frame(i < 220 ? 1 : 0, i > 120 && i < 170 ? 0.8 : 0, i > 80)
      h.gait.update(1 / 60, h.drive.body, h.state)
      h.holder.updateMatrixWorld(true)
      if (i % 10 === 0) all.push(...h.turns())
    }
    return all
  }
  const on = route()
  const [layer] = off.splice(0, 1)
  if (typeof layer === 'function') layer()
  route().forEach((x, i) => assert.ok(Math.abs(x - on[i]) < 1e-6, 'the same stride without it'))
}

// ---- what a frame of it leaves for the garbage man
{
  const h = new Hero(fighter('fire'), true)
  const { body, place } = h.drive
  const pose = body.update.bind(body)
  let input!: Parameters<typeof body.update>[1]
  body.update = (dt, i, at) => {
    input = i
    pose(dt, i, at)
  }
  h.go(1)
  const node = (globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }).process
  const run = (n: number): void => {
    for (let i = 0; i < n; i++) {
      place.vz = input.vz = 3 + 2 * Math.sin(i / 40)
      place.z += place.vz / 60
      body.graph.update(1 / 60, input, place)
    }
  }
  run(12000)
  const left: number[] = []
  for (let k = 0; k < 9; k++) {
    const heap = node.memoryUsage().heapUsed
    run(480)
    left.push((node.memoryUsage().heapUsed - heap) / 480)
  }
  const kept = left.sort((a, b) => a - b)[4]
  console.log(`base hero's motion graph: ${kept.toFixed(0)} bytes a tick`)
  assert.ok(kept < 6000, `${kept} bytes a tick`)
}
for (const f of off) if (typeof f === 'function') f()
console.log('base hero walk, jog, run: ok')
