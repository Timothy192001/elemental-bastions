// Setting off from a stand (src/features/first-step): the game's own movement rules carry the exported fighters' real skeletons
// and clips, with the plugin on and off, beside the other features that plant or lift a boot.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import footwork from '../src/features/duel-sidestep-footwork/register.ts'
import reversals from '../src/features/fighting-reversals/register.ts'
import plugin from '../src/features/first-step/register.ts'
import { STEP, pivot } from '../src/features/first-step/steps.ts'
import guard from '../src/features/guard-on-the-run/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { Legs } from '../src/game/motion-legs.ts'
import { makeMoveState, stepMove } from '../src/game/move.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
/** the way they go (figure space: to the left, ahead) */
const WAYS = { ahead: [0, 1], back: [0, -1], left: [1, 0], right: [-1, 0], slant: [0.7, 0.7], away: [-0.7, -0.7] } as const
type Way = keyof typeof WAYS
const ALL = Object.keys(WAYS) as Way[]

const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})
let off: (() => void)[] = []
beforeAll(() => { off = [footwork, reversals, guard].map((f) => f.mount!({} as FeatureContext) as () => void) })
afterAll(() => off.reverse().forEach((f) => f()))

interface Row { t: number; x: number; z: number; v: number; balls: number[][]; own: number[][]; turns: number[] }
interface Opts { hz?: number; top?: number; calm?: boolean; end?: number; from?: number; more?: (t: number) => Partial<CaptainState> }

/** They stand, and at 0 the stick is pushed for `held` seconds. */
function play(body: Body, on: boolean, way: Way, held: number, { hz = 60, top = 6, calm = false, end = 0.8, from = 1.2, more }: Opts = {}): Row[] {
  const undo = put(on)
  try {
    const h = new TestHero(libs.get(body)!, calm)
    h.drive.element = body
    if (!calm) h.state.foeDist = 6
    const mv = makeMoveState()
    const [ux, uz] = WAYS[way]
    const rows: Row[] = []
    let [x, z] = [0, 0]
    for (let i = -Math.round(from * hz); i < end * hz; i++) {
      const go = i >= 0 && i / hz < held - 1e-6
      stepMove(mv, { wantX: go ? ux * top : 0, wantZ: go ? uz * top : 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }, 1 / hz)
      x += mv.vx / hz
      z += mv.vz / hz
      h.holder.position.set(x, 0, z)
      h.holder.updateMatrixWorld(true)
      const v = Math.hypot(mv.vx, mv.vz)
      Object.assign(h.state, { speed: v }, more?.(i / hz))
      h.drive.follow(h.holder.matrixWorld.elements, 1 / hz)
      h.drive.wish(go ? ux : 0, go ? uz : 0, false)
      h.drive.update(1 / hz, h.state)
      h.holder.updateMatrixWorld(true)
      if (i < -1) continue
      rows.push({
        t: i / hz, x, z, v, turns: h.turns(), balls: ['ball_l', 'ball_r'].map((n) => h.at(n).toArray()),
        own: ['ball_l', 'ball_r', 'calf_l', 'calf_r', 'hand_l', 'hand_r', 'pelvis', 'Head'].map((n) => h.at(n, true).toArray()),
      })
    }
    return rows
  } finally {
    undo()
  }
}
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length
const flat = (a: number[], b: number[]): number => Math.hypot(a[0] - b[0], a[2] - b[2])
/** metres the boots go along the floor, no higher than 3 cm and faster than half a metre a second */
const dragged = (r: Row[], hz = 60): number => {
  const floor = Math.min(...r.flatMap((x) => x.balls.map((b) => b[1])))
  let sum = 0
  for (let i = 1; i < r.length; i++) for (const k of [0, 1]) {
    const by = flat(r[i].balls[k], r[i - 1].balls[k])
    if (by * hz > 0.5 && Math.min(r[i].balls[k][1], r[i - 1].balls[k][1]) < floor + 0.03) sum += by
  }
  return sum
}
/** the hardest jolt of a joint from one frame to the next */
const jolt = (r: Row[]): number => Math.max(...r.slice(2).flatMap((x, i) => x.own.map((p, k) => Math.hypot(...[0, 1, 2].map((n) => p[n] - 2 * r[i + 1].own[k][n] + r[i].own[k][n])))))
const every = (on: boolean, held: number[], o?: Opts): Row[][] => BODIES.flatMap((b) => held.flatMap((h) => ALL.map((w) => play(b, on, w, h, o))))

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('first-step')
  const legs = Legs.prototype as unknown as Record<'update' | 'reset' | 'hold' | 'aim', unknown>
  const had = [MotionBody.prototype.update, legs.update, legs.reset, legs.hold, legs.aim]
  expect(had.every((f) => typeof f === 'function')).toBe(true)
  const undo = put(true)
  const now = [MotionBody.prototype.update, legs.update, legs.reset, legs.hold, legs.aim]
  now.forEach((f, i) => expect(f).not.toBe(had[i]))
  undo()
  expect([MotionBody.prototype.update, legs.update, legs.reset, legs.hold, legs.aim]).toEqual(had)
})

it('turns a boot that stays only when the hips have come far round', () => {
  expect(pivot(0.2, 0.7)).toBe(0.2)
  expect(pivot(0, 1.6)).toBeCloseTo((1.6 - STEP.twist) * STEP.turn, 9)
  expect(pivot(0, -1.6)).toBeCloseTo(-(1.6 - STEP.twist) * STEP.turn, 9)
  expect(pivot(3.1, -3.1)).toBe(3.1)
})

describe('a nudge of the stick', () => {
  const NUDGES = [0.05, 0.085, 0.12]
  it('is stepped, where the boots were dragged along the floor', () => {
    const [was, is] = [false, true].map((on) => every(on, NUDGES))
    const [a, b] = [was, is].map((rs) => mean(rs.map((r) => dragged(r))))
    console.info(`a nudge drags the boots ${(a * 100).toFixed(0)} -> ${(b * 100).toFixed(0)} cm; hardest jolt ${(Math.max(...was.map(jolt)) * 100).toFixed(0)} -> ${(Math.max(...is.map(jolt)) * 100).toFixed(0)} cm`)
    expect(a).toBeGreaterThan(0.45)
    expect(b).toBeLessThan(0.16)
    expect(Math.max(...is.map(jolt))).toBeLessThan(0.16)
    expect(Math.max(...was.map(jolt))).toBeGreaterThan(0.19)
    // they go as far, and end in the same stance
    was.forEach((r, i) => {
      expect(is[i].at(-1)!.x).toBe(r.at(-1)!.x)
      expect(is[i].at(-1)!.z).toBe(r.at(-1)!.z)
      for (const k of [0, 1]) expect(flat(is[i].at(-1)!.balls[k], r.at(-1)!.balls[k])).toBeLessThan(0.1)
    })
  })

  it('is stepped at 30 and at 120 frames a second', () => {
    for (const hz of [30, 120]) {
      const [a, b] = [false, true].map((on) => mean(every(on, [0.1], { hz }).map((r) => dragged(r, hz))))
      expect(b).toBeLessThan(a * 0.5)
    }
  })
})

it('drags and jerks less when somebody is pushed about in little nudges, as an opponent at the edge of their reach is', () => {
  let seed = 5
  const rnd = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647
  const jostle = (body: Body, on: boolean, ticks: number, gap: number): { drag: number; jerks: number } => {
    seed = 5
    const undo = put(on)
    try {
      const h = new TestHero(libs.get(body)!, false)
      h.drive.element = body
      h.state.foeDist = 3
      let [x, z, left, rest] = [0, 0, 0, 40]
      let d: readonly number[] = WAYS.ahead
      const rows: Row[] = []
      for (let i = 0; i < 900; i++) {
        if (left <= 0 && rest-- <= 0) {
          left = Math.max(1, Math.round(ticks * (0.5 + rnd())))
          rest = Math.round(gap * (0.5 + rnd()))
          d = WAYS[ALL[Math.floor(rnd() * ALL.length)]]
        }
        // (the game moves them at full pace, or not at all)
        const v = left-- > 0 ? 4.4 : 0
        x += (d[0] * v) / 60
        z += (d[1] * v) / 60
        h.holder.position.set(x, 0, z)
        h.holder.updateMatrixWorld(true)
        h.state.speed = v * Math.hypot(d[0], d[1])
        h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
        h.drive.wish(v ? d[0] : 0, v ? d[1] : 0, false)
        h.drive.update(1 / 60, h.state)
        h.holder.updateMatrixWorld(true)
        rows.push({ t: i / 60, x, z, v, turns: [], balls: ['ball_l', 'ball_r'].map((n) => h.at(n).toArray()), own: ['ball_l', 'ball_r', 'calf_l', 'calf_r'].map((n) => h.at(n, true).toArray()) })
      }
      return { drag: dragged(rows), jerks: rows.slice(2).filter((_, i) => jolt(rows.slice(i, i + 3)) > 0.25).length }
    } finally {
      undo()
    }
  }
  const [was, is] = [false, true].map((on) => {
    const all = [[1, 4], [2, 5], [3, 10], [6, 10], [12, 15]].flatMap(([a, b]) => BODIES.map((body) => jostle(body, on, a, b)))
    return { drag: mean(all.map((x) => x.drag)), jerks: all.reduce((n, x) => n + x.jerks, 0) }
  })
  console.info(`pushed about: dragged ${was.drag.toFixed(0)} -> ${is.drag.toFixed(0)} m, jerks ${was.jerks} -> ${is.jerks}`)
  expect(is.drag).toBeLessThan(was.drag * 0.85)
  expect(is.jerks).toBeLessThan(was.jerks)
})

describe('a run', () => {
  it('is pushed off a boot that stays where it stands, until the other one is down or its leg is out', () => {
    for (const body of BODIES) {
      const [was, is] = [false, true].map((on) => play(body, on, 'ahead', 9))
      // (the back boot of the stance)
      const back = was[0].balls[0][2] < was[0].balls[1][2] ? 0 : 1
      const until = (r: Row[]): number => r.find((x) => flat(x.balls[back], r[0].balls[back]) > 0.03)!.t
      expect(until(was)).toBeLessThan(0.11)
      expect(until(is)).toBeGreaterThan(0.17)
    }
  })

  it('drags the boots less, and is no rougher', () => {
    for (const [top, share] of [[2.2, 0.6], [6, 0.6], [9.8, 0.8]]) {
      const [was, is] = [false, true].map((on) => every(on, [9], { top, end: 0.5 }))
      expect(mean(is.map((r) => dragged(r)))).toBeLessThan(mean(was.map((r) => dragged(r))) * share)
      expect(mean(is.map(jolt))).toBeLessThan(mean(was.map(jolt)) * 1.02)
    }
    // straight ahead, the way of a sprint
    const [was, is] = [false, true].map((on) => Math.max(...BODIES.map((b) => jolt(play(b, on, 'ahead', 9, { top: 9.8, end: 0.5 })))))
    expect(is).toBeLessThan(was + 0.01)
  })

  it('is the same stride again within a second', () => {
    const apart = (a: Row, b: Row): number => Math.max(...a.own.map((p, k) => Math.hypot(...p.map((n, j) => n - b.own[k][j]))))
    for (const body of BODIES) for (const way of ALL) {
      const [was, is] = [false, true].map((on) => play(body, on, way, 9, { end: 2 }))
      // (straight ahead the stride takes over from a clip of its own, wherever the boots are then: a moment sooner or later)
      const shifts = way === 'ahead' ? [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5] : [0]
      const off = shifts.map((n) => mean(was.slice(-50, -10).map((r, i) => apart(r, is[was.length - 50 + i + n]))))
      expect(Math.min(...off)).toBeLessThan(way === 'ahead' ? 0.07 : 0.002)
    }
  })
})

it('leaves everybody else alone, to the last bone', () => {
  const same = (body: Body, way: Way, held: number, o: Opts): void => {
    const [was, is] = [false, true].map((on) => play(body, on, way, held, o).map((r) => r.turns))
    expect(is).toEqual(was)
  }
  for (const body of BODIES) {
    // the hero of the walkable base: a stroll, a sprint
    for (const top of [1.6, 7.2]) for (const held of [0.1, 9]) same(body, 'ahead', held, { calm: true, top })
    // who stands, blocks where they stand, is hit there
    same(body, 'ahead', 0, {})
    same(body, 'ahead', 0, { more: (t) => ({ blocking: t > 0.1 && t < 0.4 }) })
    // who is in the air as the stick is pushed
    same(body, 'ahead', 0.3, { more: (t) => ({ grounded: t < -0.3, vy: 0 }) })
  }
})

it('lets go at once when they jump, and flings no boot about', () => {
  for (const body of BODIES) for (const at of [0.05, 0.1, 0.15]) {
    const [was, is] = [false, true].map((on) => play(body, on, 'ahead', 9, { more: (t) => ({ grounded: t < at, vy: t < at ? 0 : 6, jumped: Math.abs(t - at) < 0.008 }) }))
    expect(jolt(is)).toBeLessThan(Math.max(0.3, jolt(was) * 1.15))
  }
})

it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.drive.element = 'fire'
  h.state.foeDist = 6
  let n = 0
  let v = 0
  const tick = (): void => {
    // (a nudge every half second, this way and that)
    const go = n % 30 < 6
    const side = Math.floor(n++ / 30) % 2 ? 1 : -1
    v = go ? Math.min(3.4, v + 0.6) : Math.max(0, v - 0.6)
    h.state.speed = v
    h.drive.wish(go ? side : 0, 0, false)
    h.holder.position.x += (side * v) / 60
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
  for (let i = 0; i < 6000; i++) tick()
  const plain = median()
  const undo = put(true)
  try {
    for (let i = 0; i < 6000; i++) tick()
    const bytes = median()
    console.info(`a nudge every half second: ${plain.toFixed(0)} -> ${bytes.toFixed(0)} bytes a tick`)
    expect(bytes).toBeLessThan(6000)
  } finally {
    undo()
  }
})
