// A punch thrown on the move is walked through (src/features/punch-on-the-move): measured on the exported fighters' skeletons and
// clips with the plugin on and off, beside the other features that have a hand in a blow's feet.
import { afterAll, beforeAll, expect, it } from 'vitest'
import footwork from '../src/features/duel-sidestep-footwork/register.ts'
import { Footwork } from '../src/features/duel-sidestep-footwork/steps.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin from '../src/features/punch-on-the-move/register.ts'
import { WALK, makeGait, stepGait, turnPelvis } from '../src/features/punch-on-the-move/rules.ts'
import kicks from '../src/features/running-kicks/register.ts'
import stepIn from '../src/features/strike-step-in/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { COMBOS } from '../src/game/combo.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const NAMES = { fire: 'Flame', water: 'Tide', earth: 'Stone', air: 'Gale' }
/** how fast each goes in a fight (m/s) */
const PACE = { fire: 5.3, water: 5.2, earth: 4.58, air: 5.98 }
const WAYS = { ahead: [0, 1], aside: [1, 0], 'the other side': [-1, 0], back: [0, -1], slantwise: [0.6, 0.8] } as const
type Way = keyof typeof WAYS
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const mount = (p: typeof plugin): (() => void) => p.mount!({} as FeatureContext) as () => void
let others: (() => void)[] = []
beforeAll(() => { others = [stepIn, kicks, footwork].map(mount) })
afterAll(() => others.reverse().forEach((off) => off()))

/** blows of the arms, but for the one that goes into the ground: that is in the knees */
const arms = (body: Body): number[] => [0, 1, 2, 3, 4].filter((n) => COMBOS[body][n].limb === 'fist' && COMBOS[body][n].kind !== 'slam')

interface Tick { balls: number[][]; up: number[]; own: number[][]; turns: number[]; hips: number; v: number }
interface Asked { hz?: number; phase?: number; slope?: number; calm?: boolean; guard?: boolean; from?: number; stop?: boolean }
/** Going at a fight's pace (or at `from`) one way for a second, then blow `blow` (-1: none) at `speed`. Rows from two ticks before it. */
function play(body: Body, on: boolean, way: Way, speed: number, blow: number, { hz = 60, phase = 0, slope = 0, calm = false, guard = false, from, stop = false }: Asked = {}): Tick[] {
  const off = on ? mount(plugin) : () => {}
  try {
    const lib = libs.get(body)!
    const h = new TestHero(lib, calm)
    h.drive.element = body
    if (!calm) h.state.foeDist = 3
    const [dx, dz] = WAYS[way]
    const ground = (_x: number, z: number): number => z * slope
    h.state.groundAt = ground
    const dur = blow < 0 ? 0.45 : COMBOS[body][blow].dur
    const first = from ?? Math.min(PACE[body], speed / 0.42)
    const rows: Tick[] = []
    let p = 0
    let v = first
    for (let i = -Math.round((1.1 + phase) * hz); i < (dur + 0.2) * hz; i++) {
      const t = i / hz
      const want = i < 0 ? first : stop && t > dur / 2 ? 0 : speed
      v += Math.sign(want - v) * Math.min(Math.abs(want - v), 44 / hz)
      p += v / hz
      h.holder.position.set(dx * p, ground(0, dz * p), dz * p)
      const striking = blow >= 0 && i >= 0 && t < dur - 1e-6
      Object.assign(h.state, { speed: v, comboStep: striking ? blow : -1, comboT: striking ? t : 0, comboDur: dur, blocking: guard })
      h.drive.wish(want ? dx : 0, want ? dz : 0, false)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, 1 / hz)
      h.drive.update(1 / hz, h.state)
      h.holder.updateMatrixWorld(true)
      if (i < -2) continue
      const balls = [h.at('ball_l'), h.at('ball_r')]
      rows.push({
        balls: balls.map((b) => b.toArray()), up: balls.map((b) => b.y - ground(b.x, b.z) - lib.rest.ball), v,
        own: ['hand_l', 'hand_r', 'Head'].map((n) => h.at(n, true).toArray()), turns: h.turns(), hips: h.at('pelvis', true).y,
      })
    }
    return rows
  } finally {
    off()
  }
}
const most = (a: number[]): number => a.reduce((x, y) => Math.max(x, y), -Infinity)
const gap = (a: number[], b: number[]): number => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0))
const apart = (a: number[], b: number[]): number => most(a.map((x, i) => Math.abs(x - b[i])))
/** the rows of the blow itself */
const during = (r: Tick[], dur: number, hz = 60): [Tick, Tick, Tick][] => r.slice(2, 2 + Math.round(dur * hz)).map((x, i) => [x, r[i + 1], r[i]])
/** metres the boots go along the floor (no more than 2.5 cm up, faster than 0.5 m/s), and metres the body goes */
function slid(r: Tick[], dur: number, hz = 60): [number, number] {
  let [s, w] = [0, 0]
  for (const [x, was] of during(r, dur, hz)) {
    w += x.v / hz
    for (const k of [0, 1]) {
      const go = Math.hypot(x.balls[k][0] - was.balls[k][0], x.balls[k][2] - was.balls[k][2])
      if (x.up[k] < 0.025 && go * hz > 0.5) s += go
    }
  }
  return [s, w]
}
/** how far a boot is from where its own way of the last two ticks would have it, at worst (m) */
const jolt = (r: Tick[], dur: number, hz = 60): number => most(during(r, dur + 0.15, hz).flatMap(([x, a, b]) => [0, 1].map((k) => gap(x.balls[k], a.balls[k].map((n, i) => 2 * n - b.balls[k][i])))))

const PHASES = [0, 0.13, 0.26, 0.39]
/** a share of the way, over every blow of the arms and four places of the stride */
function share(body: Body, on: boolean, way: Way, speed: number, hz = 60, walk = false): number {
  let [s, w] = [0, 0]
  for (const blow of walk ? [-1] : arms(body)) for (const phase of PHASES) {
    const [a, b] = slid(play(body, on, way, speed, blow, { hz, phase }), blow < 0 ? 0.45 : COMBOS[body][blow].dur, hz)
    s += a
    w += b
  }
  return s / w
}

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('punch-on-the-move')
  const h = new TestHero(libs.get('fire')!, false)
  const drive = MotionDrive.prototype as unknown as Record<string, unknown>
  const graph = Object.getPrototypeOf(h.drive.body.graph) as Record<string, unknown>
  const parts: [Record<string, unknown>, string][] = [[drive, 'moves'], [graph, 'legsShare'], [graph, 'turnHips'], [graph, 'standPose'], [graph, 'swivel'], [Footwork.prototype as unknown as Record<string, unknown>, 'apply']]
  const was = parts.map(([o, k]) => o[k])
  for (const f of was) expect(typeof f).toBe('function')
  const off = mount(plugin)
  h.drive.update(1 / 60, h.state)
  parts.forEach(([o, k], i) => expect(o[k], k).not.toBe(was[i]))
  off()
  parts.forEach(([o, k], i) => expect(o[k], k).toBe(was[i]))
})

it('knows a blow thrown on the move from one that throws them at a foe', () => {
  const blow = {}
  const after = (speed: number, seconds: number, own: object = blow, arm = true, at = speed): ReturnType<typeof makeGait> => {
    const g = makeGait()
    for (let t = 0; t < seconds; t += 1 / 60) stepGait(g, null, false, speed, true, 1 / 60)
    stepGait(g, own, arm, at, true, 1 / 60)
    return g
  }
  expect(after(2, 0.5).on).toBe(true)
  expect(after(0, 0.5).on, 'a stand').toBe(false)
  expect(after(0, 0.5, blow, true, 14).on, 'thrown at the foe').toBe(false)
  expect(after(2, 0.1).on, 'only just gone').toBe(false)
  expect(after(2, 0.5, blow, false).on, 'a kick').toBe(false)
  const g = after(2, 0.5)
  stepGait(g, blow, true, 0, true, 1 / 60)
  expect(g.on, 'come to a stand in it').toBe(true)
  const thrown = after(2, 0.5)
  stepGait(thrown, blow, true, 14, true, 1 / 60)
  expect(thrown.on, 'thrown at the foe a tick later').toBe(false)
  stepGait(g, blow, true, 2, false, 1 / 60)
  expect(g.on, 'off the ground').toBe(false)
})

it('turns the pelvis no further than hip joints do, and back', () => {
  const turn = { x: 0, v: 0 }
  for (let i = 0; i < 60; i++) turnPelvis(turn, true, 0.4, -1.4, 0.7, 0.07, 1 / 60)
  expect(turn.x).toBeCloseTo(-WALK.joint, 2)
  for (let i = 0; i < 60; i++) turnPelvis(turn, true, 0.4, 0.5, 0.7, 0.07, 1 / 60)
  expect(Math.abs(turn.x), 'the waist gives as much').toBeLessThan(1e-3)
})

/** the slowest a foe goes, a foe's or a half stick's pace, and a hero's */
const SPEEDS = [1.1, 1.9, 3.8]
for (const body of BODIES)
  it(`${NAMES[body]}: steps through a punch instead of skating`, () => {
    for (const way of Object.keys(WAYS) as Way[]) {
      const said: string[] = []
      for (const speed of SPEEDS) {
        const [walk, was, now] = [share(body, false, way, speed, 60, true), share(body, false, way, speed), share(body, true, way, speed)]
        said.push(`${speed} m/s ${[was, now].map((x) => Math.round(x * 100)).join(' -> ')} (${Math.round(walk * 100)})`)
        const at = `${way} at ${speed} m/s`
        expect(now, `${at}: hardly more than walking without a blow`).toBeLessThan(walk + 0.16)
        expect(now, `${at}: less than before`).toBeLessThan(was * (way === 'ahead' && speed > 3 ? 1.02 : 0.85))
      }
      console.log(`${NAMES[body]}, ${way}: boots slide, % of the way, before -> now (walking): ${said.join(', ')}`)
    }
  }, 60_000)

for (const body of BODIES)
  it(`${NAMES[body]}: the punch itself is the same, and no boot is torn along`, () => {
    let [reach, head, was, now] = [0, 0, 0, 0]
    for (const way of Object.keys(WAYS) as Way[]) for (const speed of [1.9, 3.8]) for (const blow of arms(body)) for (const phase of PHASES.slice(0, 2)) {
      const { dur, hitAt } = COMBOS[body][blow]
      const [a, b] = [false, true].map((on) => play(body, on, way, speed, blow, { phase }))
      const hit = Math.round(hitAt * 60) + 2
      const fist = (r: Tick[]): number => most([0, 1].map((k) => r[hit].own[k][2]))
      reach = Math.max(reach, fist(a) - fist(b))
      head = Math.max(head, gap(a[hit].own[2], b[hit].own[2]))
      was = Math.max(was, jolt(a, dur))
      now = Math.max(now, jolt(b, dur))
    }
    console.log(`${NAMES[body]}: the fist comes at worst ${(reach * 100).toFixed(1)} cm less far, the head is ${(head * 100).toFixed(1)} cm away; hardest jolt of a boot ${Math.round(was * 100)} -> ${Math.round(now * 100)} cm`)
    expect(reach).toBeLessThan(0.08)
    expect(now).toBeLessThan(0.22)
    expect(now).toBeLessThan(was)
  }, 60_000)

it('holds at 30 and 120 frames a second, on a slope, and when they stop in the middle of it', () => {
  const stops: string[] = []
  for (const body of BODIES) {
    for (const hz of [30, 120]) expect(share(body, true, 'aside', 2.4, hz), `${NAMES[body]} at ${hz}`).toBeLessThan(share(body, false, 'aside', 2.4, hz) * 0.7)
    for (const slope of [0.15, -0.15]) for (const way of ['ahead', 'slantwise'] as const) {
      const [a, b] = [false, true].map((on) => play(body, on, way, 1.9, 0, { slope }))
      const deep = (r: Tick[]): number => most(r.flatMap((x) => x.up.map((y) => -y)))
      expect(b.every((r) => r.turns.every(Number.isFinite))).toBe(true)
      expect(deep(b), 'not into the ground').toBeLessThan(Math.max(deep(a), 0) + 0.02)
    }
    const { dur } = COMBOS[body][0]
    for (const way of ['ahead', 'aside', 'back'] as const) {
      const [a, b] = [false, true].map((on) => play(body, on, way, 2.4, 0, { stop: true }))
      stops.push(`${Math.round(jolt(a, dur) * 100)} -> ${Math.round(jolt(b, dur) * 100)}`)
      expect(jolt(b, dur), `${NAMES[body]}, ${way}: comes to a stand`).toBeLessThan(Math.max(0.2, jolt(a, dur)))
    }
  }
  console.log(`hardest jolt as they stop in it, cm: ${stops.join(', ')}`)
}, 60_000)

it('leaves all else exactly as it was', () => {
  for (const body of BODIES) {
    const cases: [string, Way, number, number, Asked][] = [
      ['a stand', 'ahead', 0, -1, { from: 0 }], ['a walk', 'ahead', 1.6, -1, { from: 1.6 }], ['a jog', 'ahead', 4.6, -1, { from: 4.6 }],
      ['a sprint', 'ahead', 9.74, -1, { from: 9.74 }], ['the walk at home', 'ahead', 1.6, -1, { from: 1.6, calm: true }],
      ['the sprint at home', 'ahead', 9.1, -1, { from: 9.1, calm: true }], ['a sidestep', 'aside', 3, -1, { from: 3 }],
      ['a guard on the move', 'aside', 2, -1, { from: 2, guard: true }], ['a punch from a stand', 'ahead', 0, 0, { from: 0 }],
      ['a punch that throws them at a foe', 'ahead', 14, 0, { from: 0 }], ['a punch that throws a walker at a foe', 'ahead', 14, 0, { from: 14 }], ['a kick on the move', 'aside', 3, 3, { from: 3 }],
    ]
    if (body === 'earth') cases.push(['both fists into the ground', 'ahead', 0.7, 4, {}])
    for (const [what, way, speed, blow, more] of cases) {
      const [a, b] = [false, true].map((on) => play(body, on, way, speed, blow, more))
      expect(most(a.map((r, i) => apart(r.turns, b[i].turns))), `${NAMES[body]}: ${what}`).toBe(0)
    }
  }
}, 60_000)

it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.drive.element = 'fire'
  h.state.foeDist = 3
  let n = 0
  let p = 0
  const tick = (): void => {
    const t = (n++ % 60) / 60 - 0.5
    p += 2.2 / 60
    h.holder.position.x = p
    h.state.speed = 2.2
    h.state.comboStep = t >= 0 && t < 0.4 ? 0 : -1
    h.state.comboT = h.state.comboStep < 0 ? 0 : t
    h.state.comboDur = 0.4
    h.drive.wish(1, 0, false)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 240; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 240)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  for (let i = 0; i < 12_000; i++) tick()
  const was = median()
  const off = mount(plugin)
  for (let i = 0; i < 12_000; i++) tick()
  const now = median()
  off()
  console.log(`a punch a second on the move: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
}, 60_000)
