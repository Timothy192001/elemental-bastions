// A fighter who circles or backs off has a boot on the ground (src/features/circling-steps): measured on the exported fighters'
// skeletons and clips, with the plugin on and off, beside the feature that lifts the boot that swings.
import { afterAll, beforeAll, expect, it } from 'vitest'
import plugin from '../src/features/circling-steps/register.ts'
import { Boots, CIRCLE, circles, reach, stays } from '../src/features/circling-steps/rules.ts'
import footwork from '../src/features/duel-sidestep-footwork/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import { Legs } from '../src/game/motion-legs.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const mount = (p: typeof plugin): (() => void) => p.mount!({} as FeatureContext) as () => void
let other = (): void => {}
beforeAll(() => { other = mount(footwork) })
afterAll(() => other())

/** degrees to the left of where they face, and m/s */
type Way = (t: number) => [number, number]
interface Asked { hz?: number; slope?: number; calm?: boolean; guard?: boolean; seconds?: number }
interface Walk {
  /** the share of the way on which both boots are on the move */
  both: number
  /** the share of the way that boots slide along the floor (no more than 2.5 cm up, faster than 0.5 m/s) */
  slid: number
  /** the share of the way that boots creep while they stand */
  slip: number
  /** how far a boot is from where its own way would have it, at worst, less what the body does (m in 1/60 s) */
  jolt: number
  /** how far a boot is in the floor at the worst (m) */
  sink: number
  hips: number[]
  turns: number[]
}
/** Along `way`; the first second and a half is not counted. */
function walk(body: Body, on: boolean, way: Way, { hz = 60, slope = 0, calm = false, guard = false, seconds = 4 }: Asked = {}): Walk {
  const off = on ? mount(plugin) : () => {}
  try {
    const lib = libs.get(body)!
    const h = new TestHero(lib, calm)
    const { legs } = h.drive.body.graph as FullGraph
    const dt = 1 / hz
    const ground = (x: number): number => x * slope
    h.state.groundAt = ground
    h.state.blocking = guard
    let [gone, both, slid, slip, jolt, sink] = [0, 0, 0, 0, 0, 0]
    const hips = [Infinity, -Infinity]
    let last: number[][] = []
    let before: number[][] = []
    let stood = [false, false]
    for (let i = 0; i < seconds * hz; i++) {
      const [deg, v] = way(i * dt)
      const a = (deg * Math.PI) / 180
      const p = h.holder.position
      p.x += Math.sin(a) * v * dt
      p.z += Math.cos(a) * v * dt
      p.y = ground(p.x)
      h.state.speed = v
      h.drive.wish(v > 0 ? Math.sin(a) : 0, v > 0 ? Math.cos(a) : 0)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, dt)
      h.drive.update(dt, h.state)
      h.holder.updateMatrixWorld(true)
      const now = [h.at('ball_l'), h.at('ball_r')].map((b) => b.toArray())
      const held = [legs.stands(0), legs.stands(1)]
      if (i > 1.5 * hz) {
        const go = now.map((b, k) => Math.hypot(b[0] - last[k][0], b[2] - last[k][2]))
        gone += v * dt
        both += Math.min(...go)
        now.forEach((b, k) => {
          const up = b[1] - ground(b[0]) - lib.rest.ball
          if (up < 0.025 && go[k] / dt > 0.5) slid += go[k]
          if (held[k] && stood[k]) slip += go[k]
          sink = Math.max(sink, -up)
          jolt = Math.max(jolt, Math.hypot(...b.map((n, c) => n - 2 * last[k][c] + before[k][c])) * (hz / 60) ** 2)
        })
        const y = h.at('pelvis').y - p.y
        hips[0] = Math.min(hips[0], y)
        hips[1] = Math.max(hips[1], y)
      }
      before = last
      last = now
      stood = held
    }
    return { both: both / gone, slid: slid / gone, slip: slip / gone, jolt, sink, hips, turns: h.turns() }
  } finally {
    off()
  }
}
const steady = (deg: number, v: number): Way => () => [deg, v]
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length

it('is a feature that adds nothing to the page', () => {
  expect(plugin.id).toBe('circling-steps')
  expect(plugin.label).toBeTruthy()
})

it('is for who goes round or back, not for who goes ahead or stands', () => {
  for (const [x, z] of [[2, 0], [-2, 0], [1.5, -1.5], [0, -3], [5.2, 0.5]]) expect(circles(x, z), `${x}, ${z}`).toBe(true)
  for (const [x, z] of [[0, 0], [0.5, 0], [0, 1.6], [0, 8.6], [2, 2], [-3, 1.5], [9, 0]]) expect(circles(x, z), `${x}, ${z}`).toBe(false)
})

it('the last boot stands until its leg is out', () => {
  expect(stays(false, 0.9)).toBe(true)
  expect(stays(false, CIRCLE.leg + 0.01)).toBe(false)
  expect(stays(true, 0.9)).toBe(false)
  // (a sole that the pose has 4 cm under the floor stands on the floor: the leg is not as long as it looks)
  expect(reach(0, -0.9, 0, -0.04, 0.9)).toBeCloseTo(0.86 / 0.9, 6)
  expect(reach(0, -0.9, 0, 0.04, 0.9)).toBeCloseTo(1, 6)
})

it('a boot let go of early is not set down behind them again, and is carried until it swings', () => {
  const b = new Boots()
  b.on = true
  expect(b.sure(0, 0.7, true, false)).toBe(1)
  expect(b.sure(0, 0.3, true, true)).toBeCloseTo(0.5, 6)
  expect(b.sure(0, 0.9, false, true)).toBe(0) // torn off while the clips still have it down
  for (let i = 0; i < 30; i++) b.carry(0, false, 1 / 60)
  expect(b.lift[0]).toBeGreaterThan(CIRCLE.high * 0.95)
  expect(b.sure(0, 0.9, false, false)).toBe(1) // (nobody stands: any boot will do)
  b.sure(0, 0.1, false, true)
  expect(b.sure(0, 0.9, false, true)).toBe(1)
  for (let i = 0; i < 60; i++) b.carry(0, false, 1 / 60)
  expect(b.lift[0]).toBe(0)
})

for (const body of BODIES)
  it(`${body}: a boot stands while they circle or back off`, () => {
    for (const deg of [90, -90, 125, -125, 180]) {
      const [was, now] = [false, true].map((on) => [1.6, 2.2, 2.7, 3.3].map((v) => walk(body, on, steady(deg, v))))
      const at = `${body}, ${deg} degrees`
      const [b0, b1] = [was, now].map((l) => mean(l.map((w) => w.both)))
      expect(b1, `${at}: both boots on the move, ${b0.toFixed(2)} before`).toBeLessThan(b0 * 0.55)
      expect(b1, at).toBeLessThan(0.2)
      expect(mean(now.map((w) => w.slid)), `${at}: sliding`).toBeLessThan(mean(was.map((w) => w.slid)))
      now.forEach((w, i) => {
        // (a leg that gives its last few centimetres: some of what was a glide of both boots)
        expect(w.slip, `${at}: creeping`).toBeLessThan(0.035)
        expect(w.sink, `${at}: into the floor`).toBeLessThan(was[i].sink + 0.006)
        expect(w.jolt, `${at}: a boot's jolt`).toBeLessThan(0.16)
        // (they come down a little to reach, no more)
        expect(w.hips[0], `${at}: hips`).toBeGreaterThan(was[i].hips[0] - 0.045)
      })
    }
  }, 60_000)

it('at a full run aside boots slide less, and none is flung', () => {
  for (const body of BODIES)
    for (const deg of [90, -90]) {
      const [was, now] = [false, true].map((on) => walk(body, on, steady(deg, 5.26)))
      expect(now.slid, `${body} ${deg}`).toBeLessThan(was.slid * 0.7)
      expect(now.jolt, `${body} ${deg}`).toBeLessThan(0.2)
    }
}, 60_000)

it('behind a guard too', () => {
  for (const body of ['fire', 'earth'] as const)
    for (const deg of [90, -90, 180]) {
      const [was, now] = [false, true].map((on) => walk(body, on, steady(deg, 2), { guard: true }))
      expect(now.both, `${body} ${deg}`).toBeLessThan(was.both * 0.6)
      expect(now.slid, `${body} ${deg}`).toBeLessThan(was.slid * 0.7)
    }
}, 60_000)

it('leaves everybody else as they were, to the last bone', () => {
  const same: [string, Way, Asked][] = [
    ['a stand', steady(0, 0), {}],
    ['a walk', steady(0, 1.6), {}],
    ['a jog', steady(0, 3.9), {}],
    ['a run', steady(0, 5.26), {}],
    ['a sprint', steady(0, 9.8), {}],
    ['slantwise ahead', steady(45, 5), {}],
    ['slantwise ahead the other way', steady(-60, 5), {}],
    ['ahead behind a guard', steady(0, 2), { guard: true }],
    ['the walk at home', steady(0, 1.6), { calm: true }],
    ['the sprint at home', steady(0, 7.2), { calm: true }],
    ['aside at home', steady(90, 1.6), { calm: true }],
  ]
  for (const [name, way, more] of same) expect(walk('fire', true, way, more).turns, name).toEqual(walk('fire', false, way, more).turns)
})

it('holds when the way changes, on a slope and at 30 frames a second', () => {
  // (`k`: how long each lasts. Where in the stride a change comes is chance, so it is five of them)
  const ways: Record<string, (k: number) => Way> = {
    'back and forth': (k) => (t) => [Math.floor(t / k) % 2 ? 90 : -90, 2.6],
    'in and out': (k) => (t) => [Math.floor(t / k) % 2 ? 180 : 0, 2.6],
    'round and round': (k) => (t) => [t * 90 * k, 3],
    'go and stop': (k) => (t) => [90, t % (2 * k) < k ? 2.6 : 0],
    'faster and slower': (k) => (t) => [90, 3.2 + 2.6 * Math.sin(t * 2 * k)],
  }
  for (const [name, way] of Object.entries(ways))
    for (const more of [{}, { hz: 30 }, { hz: 120 }, { slope: 0.18 }]) {
      const at = `${name} ${JSON.stringify(more)}`
      const [was, now] = [false, true].map((on) => [0.7, 0.8, 0.9, 1, 1.1].map((k) => walk('earth', on, way(k), { seconds: 5, ...more })))
      expect(now.every((w) => w.turns.every(Number.isFinite)), at).toBe(true)
      expect(mean(now.map((w) => w.both)), `${at}: both on the move`).toBeLessThan(mean(was.map((w) => w.both)) + 0.02)
      expect(Math.max(...now.map((w) => w.jolt)), `${at}: jolt`).toBeLessThan(Math.max(...was.map((w) => w.jolt * 1.3), 0.2))
      expect(Math.max(...now.map((w) => w.sink)), `${at}: sink`).toBeLessThan(Math.max(...was.map((w) => w.sink)) + 0.01)
    }
}, 60_000)

it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(libs.get('fire')!, false)
  let n = 0
  const tick = (): void => {
    // (round one way, then the other, with a guard now and then)
    const side = n++ % 120 < 60 ? 1 : -1
    h.state.speed = 2.6
    h.state.blocking = n % 300 < 60
    h.drive.wish(side, 0, false)
    h.holder.position.x += (side * 2.6) / 60
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 300; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 300)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  for (let i = 0; i < 6000; i++) tick()
  const was = median()
  const off = mount(plugin)
  try {
    for (let i = 0; i < 6000; i++) tick()
    const now = median()
    console.log(`circling: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
    expect(now).toBeLessThan(6000)
  } finally {
    off()
  }
}, 60_000)

it('gives everything back', () => {
  const inside = Legs.prototype as unknown as Record<string, unknown>
  const had = [MotionBody.prototype.update, inside.update, inside.hold, inside.aim]
  const off = mount(plugin)
  expect(inside.hold).not.toBe(had[2])
  off()
  expect([MotionBody.prototype.update, inside.update, inside.hold, inside.aim]).toEqual(had)
})
