// A guard raised in the middle of a run (src/features/guard-on-the-run): measured on the exported fighters' skeletons and clips with
// the plugin on and off, beside the other feature that plants a boot.
import { afterAll, beforeAll, expect, it } from 'vitest'
import reversals from '../src/features/fighting-reversals/register.ts'
import plugin from '../src/features/guard-on-the-run/register.ts'
import { PLANT, ahead, brakesOn, runsIntoGuard } from '../src/features/guard-on-the-run/rules.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { Legs } from '../src/game/motion-legs.ts'
import type { MotionInput } from '../src/game/motion-types.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})
let off = (): void => {}
beforeAll(() => { off = reversals.mount!({} as FeatureContext) as () => void })
afterAll(() => off())

/** how they go (figure space, m/s: to the left, ahead), and whether the guard is up */
interface Gait { x?: number; z?: number; guard?: boolean }
interface Row { t: number; v: number; hips: number; stands: boolean; own: number[][]; turns: number[] }
const RUN = { z: 5 }
const SPRINT = { z: 9.8 }
const ON = { z: 2.2, guard: true }
const STOP = { guard: true }
const BACK = { z: -2.2, guard: true }

/** Over a second one way, then another; the game changes a speed by about a metre a second in each 60th. */
function play(body: Body, on: boolean, a: Gait, b: Gait, { hz = 60, phase = 0, calm = false } = {}): Row[] {
  const undo = put(on)
  try {
    const h = new TestHero(libs.get(body)!, calm)
    h.drive.element = body
    if (!calm) h.state.foeDist = 6
    const { feet } = (h.drive.body.graph as unknown as { legs: Legs }).legs
    const rows: Row[] = []
    let [x, z, vx, vz] = [0, 0, a.x ?? 0, a.z ?? 0]
    for (let i = -Math.round((1.2 + phase) * hz); i < 0.9 * hz; i++) {
      const to = i < 0 ? a : b
      const [dx, dz] = [(to.x ?? 0) - vx, (to.z ?? 0) - vz]
      const d = Math.hypot(dx, dz)
      const k = d > 60 / hz ? 60 / hz / d : 1
      vx += dx * k
      vz += dz * k
      x += vx / hz
      z += vz / hz
      h.holder.position.set(x, 0, z)
      const v = Math.hypot(vx, vz)
      Object.assign(h.state, { speed: v, blocking: !!to.guard })
      const w = Math.hypot(to.x ?? 0, to.z ?? 0) || 1
      h.drive.wish((to.x ?? 0) / w, (to.z ?? 0) / w, w > 6.4)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, 1 / hz)
      h.drive.update(1 / hz, h.state)
      h.holder.updateMatrixWorld(true)
      if (i < -2) continue
      rows.push({ t: i / hz, v, hips: h.at('pelvis').y, stands: feet[0].held || feet[1].held, own: ['hand_l', 'hand_r', 'ball_l', 'ball_r'].map((n) => h.at(n, true).toArray()), turns: h.turns() })
    }
    return rows
  } finally {
    undo()
  }
}
const PHASES = [0, 0.05, 0.1, 0.15, 0.2, 0.25]
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length
/** metres they go with neither boot on the ground while they brake */
const glided = (r: Row[], hz = 60): number => r.reduce((s, x) => s + (x.t >= 0 && x.t < 0.22 && !x.stands ? x.v / hz : 0), 0)
/** how far the hips sink below where they come to rest */
const sunk = (r: Row[]): number => r.at(-1)!.hips - Math.min(...r.map((x) => x.hips))
/** the hardest jolt of one of these joints from one frame to the next */
const jolt = (r: Row[], joints: number[]): number => Math.max(...r.slice(2).flatMap((x, i) => joints.map((k) => Math.hypot(...[0, 1, 2].map((n) => x.own[k][n] - 2 * r[i + 1].own[k][n] + r[i].own[k][n])))))
const all = (on: boolean, a: Gait, b: Gait, hz = 60): Row[][] => BODIES.flatMap((body) => PHASES.map((phase) => play(body, on, a, b, { hz, phase })))

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('guard-on-the-run')
  const { update } = MotionBody.prototype
  const legs = Legs.prototype as unknown as { hold: unknown }
  const { hold } = legs
  const undo = put(true)
  expect(MotionBody.prototype.update).not.toBe(update)
  expect(legs.hold).not.toBe(hold)
  undo()
  expect(MotionBody.prototype.update).toBe(update)
  expect(legs.hold).toBe(hold)
})

it('knows who runs into a guard', () => {
  const i = { vx: 0, vz: 4, grounded: true, guard: true, calm: false, move: null } as MotionInput
  expect(runsIntoGuard(i, 5, 'loco', 0)).toBe(true)
  for (const no of [{ guard: false }, { grounded: false }, { calm: true }, { move: {} }]) expect(runsIntoGuard({ ...i, ...no } as MotionInput, 5, 'loco', 0)).toBe(false)
  expect(runsIntoGuard(i, 2.2, 'guard:loco', 0)).toBe(false)
  expect(runsIntoGuard(i, 5, 'evade:dodge', 0)).toBe(false)
  expect(runsIntoGuard(i, 5, 'loco', 9)).toBe(false)
  expect(ahead(2, 0.9)).toBeCloseTo(PLANT.room * 0.9, 9)
  expect(ahead(8, 0.9)).toBeGreaterThan(ahead(5, 0.9))
  expect(ahead(30, 0.9)).toBeCloseTo(PLANT.most * 0.9, 9)
  expect([brakesOn(2, 0, 0.1), brakesOn(2, 1, 0.1), brakesOn(5, 1, 0.1), brakesOn(5, 1, 1)]).toEqual([true, false, true, false])
})

it('sets a boot down to brake on, for a guard walked on with', () => {
  for (const [from, most] of [[RUN, 0.72], [SPRINT, 0.8]] as const) {
    const [was, is] = [false, true].map((on) => mean(all(on, from, ON).map((r) => glided(r))))
    expect(was).toBeGreaterThan(0.25)
    expect(is).toBeLessThan(was * most)
  }
  const [was, is] = [false, true].map((on) => mean(all(on, RUN, ON, 30).map((r) => glided(r, 30))))
  expect(is).toBeLessThan(was * 0.75)
})

it('no longer sinks into a squat when they stop behind it', () => {
  for (const from of [RUN, SPRINT]) {
    const [was, is] = [false, true].map((on) => Math.max(...all(on, from, STOP).map(sunk)))
    expect(was).toBeGreaterThan(0.15)
    expect(is).toBeLessThan(0.09)
  }
})

it('brings the hands up without a jerk, and flings no boot about', () => {
  const [was, is] = [false, true].map((on) => all(on, RUN, BACK))
  expect(Math.max(...was.map((r) => jolt(r, [0, 1])))).toBeGreaterThan(0.4)
  expect(Math.max(...is.map((r) => jolt(r, [0, 1])))).toBeLessThan(0.32)
  const [before, now] = [false, true].map((on) => Math.max(...all(on, SPRINT, STOP).map((r) => jolt(r, [2, 3]))))
  expect(before).toBeGreaterThan(0.55)
  expect(now).toBeLessThan(0.45)
})

it('leaves everything else alone, to the last bone', () => {
  const cases: [Gait, Gait, boolean?][] = [
    [{}, STOP], [{ z: 1.6 }, ON], [ON, BACK], [ON, { z: 5 }], [RUN, SPRINT], [SPRINT, SPRINT], [RUN, {}], [{ x: 4.2 }, { x: -4.2 }], [{ z: 1.6 }, { z: 1.6 }, true], [{ z: 7.2 }, { z: 1.6 }, true],
  ]
  for (const body of BODIES) for (const [a, b, calm] of cases) {
    const [was, is] = [false, true].map((on) => play(body, on, a, b, { calm }).map((r) => r.turns))
    expect(is).toEqual(was)
  }
})

it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.drive.element = 'fire'
  h.state.foeDist = 6
  let n = 0
  let v = 5
  const tick = (): void => {
    // (a guard every second, in the middle of a run)
    const guard = n++ % 60 < 20
    v = guard ? Math.max(2.2, v - 1) : Math.min(5, v + 0.6)
    h.state.speed = v
    h.state.blocking = guard
    h.drive.wish(0, 1, false)
    h.holder.position.z += v / 60
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 180; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 180)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  const undo = put(true)
  try {
    for (let i = 0; i < 9000; i++) tick()
    const bytes = median()
    console.log(`a guard on the run every second: ${bytes.toFixed(0)} bytes a tick`)
    expect(bytes).toBeLessThan(6000)
  } finally {
    undo()
  }
})
