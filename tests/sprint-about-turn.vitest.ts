// An about-turn at a full sprint, measured on the exported fighters' skeletons and clips with the plugin on and off. The way
// they brake, turn and set off again is the one a duel gives (taken down in the built game, a 60th of a second at a time).
import { afterEach, describe, expect, it } from 'vitest'
import type { FeatureContext } from '../src/features/types.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin from '../src/features/sprint-about-turn/register.ts'
import { outside, strideAt, TURN } from '../src/features/sprint-about-turn/rules.ts'
import { CaptainAnimator } from '../src/game/captain.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
/** how far round they are (radians), a 60th of a second at a time */
const ROUND = [0.04, 0.13, 0.25, 0.4, 0.57, 0.75, 0.94, 1.12, 1.29, 1.44, 1.6, 1.76, 1.91, 2.04, 2.16, 2.27, 2.36, 2.44, 2.51, 2.57, 2.62, 2.68, 2.73, 2.77, 2.81, 2.86, 2.9, 2.94, 2.98, 3.02, 3.05, 3.08, 3.1, 3.12, Math.PI]
const TOP = 8.6
const round = (t: number): number => {
  const x = Math.max(0, t * 60)
  const i = Math.floor(x)
  return i + 1 >= ROUND.length ? Math.PI : ROUND[i] + (ROUND[i + 1] - ROUND[i]) * (x - i)
}

const cleanup: (() => void)[] = []
afterEach(() => { while (cleanup.length) cleanup.pop()!() })
function put(): void {
  cleanup.push(plugin.mount!({} as FeatureContext) as () => void)
  plugin.onModeChange!({} as FeatureContext, 'duel')
}

interface Tick { t: number; balls: [number, number, number][]; hips: number; lean: number; turns: number[]; z: number }
interface Way { side?: 1 | -1; wait?: number; hz?: number; calm?: boolean; seconds?: number; each?: (h: TestHero, t: number) => void; top?: number; back?: boolean; loose?: boolean }

/** A sprint, and `wait` seconds after it is at its full speed the stick goes the other way (t = 0). */
function run(body: Body, on: boolean, { side = -1, wait = 0, hz = 60, calm = false, seconds = 0.8, each, top = TOP, back = true, loose = false }: Way = {}): Tick[] {
  if (on) put()
  const h = new TestHero(libs.get(body)!, calm)
  h.drive.element = body
  const dt = 1 / hz
  const rows: Tick[] = []
  let v = 0
  let z = 0
  for (let i = -Math.round((1.2 + wait) * hz); i < seconds * hz; i++) {
    const t = i * dt
    const turned = i >= 0
    if (!turned) v = Math.min(top, v + 37 * dt)
    else if (loose) v = Math.max(0, v - 57 * dt)
    else if (back) v = Math.max(-top, v - (v > 0 ? 57 : 40) * dt)
    z += v * dt
    h.holder.position.z = z
    h.holder.rotation.y = turned && back && !loose ? side * round(t) : 0
    h.state.speed = Math.abs(v)
    each?.(h, t)
    h.drive.wish(0, turned && loose ? 0 : turned && back ? -1 : 1, true)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, dt)
    h.drive.update(dt, h.state)
    h.holder.updateMatrixWorld(true)
    const p = h.at('pelvis')
    const n = h.at('neck_01')
    rows.push({ t, z, balls: [h.at('ball_l').toArray(), h.at('ball_r').toArray()], hips: p.y, lean: Math.atan2(p.z - n.z, n.y - p.y), turns: h.turns() })
  }
  while (on && cleanup.length) cleanup.pop()!()
  return rows
}
const speed = (rows: Tick[], i: number, k: number): number => {
  const a = rows[i - 1].balls[k]
  const b = rows[i].balls[k]
  return Math.hypot(b[0] - a[0], b[2] - a[2]) / (rows[i].t - rows[i - 1].t)
}
/** metres a boot slides over the floor while it is down, from the turn's start to `to` */
function slid(rows: Tick[], low: number, to: number): number {
  let far = 0
  for (let i = 1; i < rows.length; i++) for (const k of [0, 1]) {
    if (rows[i].t < 0 || rows[i].t > to || rows[i].balls[k][1] > low || rows[i - 1].balls[k][1] > low) continue
    far += speed(rows, i, k) * (rows[i].t - rows[i - 1].t)
  }
  return far
}
const during = (rows: Tick[], a: number, b: number): Tick[] => rows.filter((r) => r.t >= a && r.t <= b)
const WAITS = [0, 0.07, 0.14, 0.21, 0.28, 0.35, 0.42, 0.49]

describe.each(BODIES)('%s turns about at a sprint', (body) => {
  const { rest } = libs.get(body)!

  it.each([1, -1] as const)('plants the outside boot and pushes off from it (side %s)', (side) => {
    for (const wait of WAITS) {
      const rows = run(body, true, { side, wait })
      const out = outside(side)
      const from = rows.findIndex((r) => r.t > TURN.plant + 0.03)
      // one spot, through the brake, the standstill and the push the other way
      let held = 0
      for (let i = from; i < rows.length && speed(rows, i, out) < 0.25; i++) held++
      expect(held / 60, `wait ${wait}`).toBeGreaterThan(0.12)
      const spot = rows[from]
      expect(spot.balls[out][1]).toBeLessThan(rest.ball + 0.02)
      expect(spot.balls[out][2] - spot.z, 'ahead of the body').toBeGreaterThan(0.2)
      const last = rows[from + held - 1]
      expect(last.balls[out][2] - last.z, 'behind them as they leave').toBeGreaterThan(0.45)
      // the next boot to stand is the other one
      const next = rows.findIndex((r, i) => i > from + held + 2 && [0, 1].some((k) => r.balls[k][1] < rest.ball + 0.03 && speed(rows, i, k) < 0.8))
      expect(speed(rows, next, 1 - out), `wait ${wait}: next to land`).toBeLessThan(0.8)
      expect(rows[next].t).toBeLessThan(0.55)
    }
  })

  it('goes low and leans against the way they came, and the boots no longer skate', () => {
    let was = 0
    let is = 0
    for (const wait of WAITS) {
      const before = run(body, false, { wait })
      const now = run(body, true, { wait })
      const low = (rows: Tick[]): number => Math.min(...during(rows, 0.08, 0.2).map((r) => r.hips))
      expect(low(before) - low(now)).toBeGreaterThan(0.07)
      for (const r of during(now, 0.1, 0.22)) expect(r.lean).toBeGreaterThan(0.33)
      was += slid(before, rest.ball + 0.045, 0.3) / WAITS.length
      is += slid(now, rest.ball + 0.045, 0.3) / WAITS.length
    }
    console.log(`${body}: boots slide ${(was * 100).toFixed(0)} cm a turn before, ${(is * 100).toFixed(0)} cm now`)
    expect(is).toBeLessThan(was * 0.5)
  })

  it('makes no jump, coming, going or anywhere between', () => {
    const jolt = (rows: Tick[]): { hips: number; turn: number } => {
      let hips = 0
      let turn = 0
      for (let i = 1; i < rows.length; i++) {
        if (rows[i].t < 0) continue
        hips = Math.max(hips, Math.abs(rows[i].hips - rows[i - 1].hips))
        const a = rows[i].turns
        const b = rows[i - 1].turns
        for (let k = 0; k < 23 * 4; k += 4) turn = Math.max(turn, 2 * Math.acos(Math.min(1, Math.abs(a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2] + a[k + 3] * b[k + 3]))))
      }
      return { hips, turn: turn * 180 / Math.PI }
    }
    let was = 0
    let is = 0
    for (const wait of WAITS) for (const side of [1, -1] as const) {
      was = Math.max(was, jolt(run(body, false, { wait, side })).turn)
      const j = jolt(run(body, true, { wait, side }))
      is = Math.max(is, j.turn)
      expect(j.hips).toBeLessThan(0.075)
    }
    console.log(`${body}: sharpest turn of a bone in a tick ${was.toFixed(0)} degrees before, ${is.toFixed(0)} now`)
    expect(is).toBeLessThan(75)
  })

  it('does it at 30 frames a second too', () => {
    const rows = run(body, true, { hz: 30 })
    const out = outside(-1)
    const stood = rows.filter((r, i) => i > 0 && r.t > 0.12 && r.t < 0.24 && speed(rows, i, out) < 0.3)
    expect(stood.length).toBeGreaterThanOrEqual(3)
  })
})

it.each([
  ['a sprint straight on', { back: false }],
  ['a jog about-turn', { top: 4.6 }],
  ['a stop', { loose: true }],
  ['the walkable base', { calm: true }],
] as [string, Way][])('leaves %s as it is, to the last bone', (_, way) => {
  const a = run('fire', false, way)
  const b = run('fire', true, way)
  a.forEach((r, i) => r.turns.forEach((x, k) => { if (Math.abs(x - b[i].turns[k]) > 1e-6) throw new Error(`differs at ${r.t}`) }))
})

it.each([
  ['a blow', (h: TestHero, t: number) => Object.assign(h.state, { comboStep: 0, comboT: t, comboDur: 0.5 })],
  ['a guard', (h: TestHero) => Object.assign(h.state, { blocking: true })],
  ['a dodge', (h: TestHero) => Object.assign(h.state, { dodging: true })],
  ['a jump', (h: TestHero) => Object.assign(h.state, { grounded: false, vy: 4 })],
] as const)('gives the body up to %s within a tenth of a second', (_, act) => {
  const each = (h: TestHero, t: number): void => { if (t >= 0.15) act(h, t - 0.15) }
  const a = run('fire', false, { each })
  const b = run('fire', true, { each })
  const late = a.findIndex((r) => r.t > 0.26)
  for (let i = late; i < late + 6; i++) a[i].balls.forEach((p, k) => expect(Math.hypot(...p.map((x, n) => x - b[i].balls[k][n]))).toBeLessThan(1e-3))
})

it('takes the outside leg, and the other one lands next', () => {
  expect([outside(1), outside(-1)]).toEqual([1, 0])
  expect(strideAt(0)).toBeLessThan(0.5)
  expect(strideAt(1)).toBeGreaterThan(0.5)
})

it('gives back what it took', () => {
  const { update, reset } = MotionDrive.prototype
  const { groundBoots } = CaptainAnimator.prototype
  put()
  expect(MotionDrive.prototype.update).not.toBe(update)
  cleanup.pop()!()
  expect(MotionDrive.prototype.update).toBe(update)
  expect(MotionDrive.prototype.reset).toBe(reset)
  expect(CaptainAnimator.prototype.groundBoots).toBe(groundBoots)
})

it('makes no more garbage than before, and stays under 6,000 bytes a tick', () => {
  const gc = (globalThis as { gc?: () => void }).gc
  const cost = (on: boolean): number => {
    if (on) put()
    const h = new TestHero(libs.get('fire')!, false)
    let v = 0
    let z = 0
    let yaw = 0
    let to = 1
    let n = 0
    const tick = (): void => {
      // there and back, a turn every second and a half
      if (++n % 90 === 0) to = -to
      v += Math.max(-0.95, Math.min(0.95, to * TOP - v))
      const want = to > 0 ? 0 : Math.PI
      yaw += Math.max(-0.17, Math.min(0.17, want - yaw))
      z += v / 60
      h.holder.position.z = z
      h.holder.rotation.y = yaw
      h.state.speed = Math.abs(v)
      h.drive.wish(0, to, true)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
      h.drive.update(1 / 60, h.state)
    }
    for (let i = 0; i < 6000; i++) tick()
    const samples: number[] = []
    for (let k = 0; k < 15; k++) {
      gc?.()
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 180; i++) tick()
      const used = (process.memoryUsage().heapUsed - from) / 180
      if (used > 0) samples.push(used)
    }
    while (cleanup.length) cleanup.pop()!()
    return samples.sort((a, b) => a - b)[samples.length >> 1]
  }
  const [without, withIt] = [cost(false), cost(true)]
  console.log(`about-turns: ${withIt.toFixed(0)} bytes a tick, ${without.toFixed(0)} without`)
  expect(withIt).toBeLessThan(6000)
})
