// A fighter who goes one way and then another with their eyes on a foe, measured on the exported fighters' skeletons and
// clips with the plugin on and off.
import { afterEach, describe, expect, it } from 'vitest'
import plugin from '../src/features/change-of-direction/register.ts'
import { SWAP, Shown, ease } from '../src/features/change-of-direction/rules.ts'
import strideLayer from '../src/features/astra-sprint-biomechanics/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { MotionBody } from '../src/game/motion-body.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const JOINTS = ['ball_l', 'ball_r', 'calf_l', 'calf_r', 'hand_l', 'hand_r'] as const
/** ahead, to the left */
const WAYS = { F: [1, 0], FR: [1, -1], R: [0, -1], BR: [-1, -1], B: [-1, 0], BL: [-1, 1], L: [0, 1], FL: [1, 1] } as const
type To = keyof typeof WAYS
const ALL = Object.keys(WAYS) as To[]
const WAITS = [0, 0.14, 0.28, 0.42]

const cleanup: (() => void)[] = []
const undo = (): void => { while (cleanup.length) cleanup.pop()!() }
afterEach(undo)
const put = (p: typeof plugin): void => void cleanup.push(p.mount!({} as FeatureContext) as () => void)

interface Tick { t: number; jump: number; turns: number[]; slid: number }
interface How { wait?: number; hz?: number; seconds?: number; calm?: boolean; top?: number }

/** They go `a`, and from t = 0 `b`, always facing the same way, as a fighter locked on to a foe does. */
function run(body: Body, on: boolean, a: To, b: To, { wait = 0, hz = 60, seconds = 0.5, calm = false, top = 5.6 }: How = {}): Tick[] {
  // (the layer every running fighter wears in the game; it has a jump of its own to give away)
  put(strideLayer)
  if (on) put(plugin)
  const h = new TestHero(libs.get(body)!, calm)
  h.drive.element = body
  const dt = 1 / hz
  let [vx, vz, x, z] = [0, 0, 0, 0]
  let last: number[][] | null = null
  let feet: number[][] | null = null
  const rows: Tick[] = []
  for (let i = -Math.round((0.9 + wait) * hz); i < seconds * hz; i++) {
    const [ahead, left] = WAYS[i < 0 ? a : b]
    const n = Math.sqrt(ahead * ahead + left * left)
    const pace = ahead > 0 ? top : top * 0.75
    const ex = (left / n) * pace - vx
    const ez = (ahead / n) * pace - vz
    const far = Math.sqrt(ex * ex + ez * ez)
    const k = far ? Math.min(1, (45 * dt) / far) : 0
    vx += ex * k
    vz += ez * k
    x += vx * dt
    z += vz * dt
    h.holder.position.set(x, 0, z)
    h.state.speed = Math.sqrt(vx * vx + vz * vz)
    h.drive.wish(left / n, ahead / n, true)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, dt)
    h.drive.update(dt, h.state)
    h.holder.updateMatrixWorld(true)
    const hips = h.at('pelvis', true)
    const now = JOINTS.map((j) => h.at(j, true).sub(hips).toArray())
    const balls = [h.at('ball_l').toArray(), h.at('ball_r').toArray()]
    let jump = 0
    let slid = 0
    if (last) now.forEach((p, j) => { jump = Math.max(jump, Math.hypot(p[0] - last![j][0], p[1] - last![j][1], p[2] - last![j][2])) })
    if (feet) balls.forEach((p, j) => { if (p[1] < 0.06 && feet![j][1] < 0.06) slid += Math.hypot(p[0] - feet![j][0], p[2] - feet![j][2]) })
    last = now
    feet = balls
    rows.push({ t: i * dt, jump, slid, turns: h.turns() })
  }
  undo()
  return rows
}
const worst = (rows: Tick[]): number => Math.max(...rows.filter((r) => r.t >= 0).map((r) => r.jump))
const same = (a: Tick[], b: Tick[]): void => a.forEach((r, i) => r.turns.forEach((x, k) => { if (x !== b[i].turns[k]) throw new Error(`differs at ${r.t}`) }))

describe.each(BODIES)('%s changes direction', (body) => {
  it('steps into the new stride instead of jumping there, and slides no more than before', () => {
    const was: number[] = []
    const is: number[] = []
    let slidWas = 0
    let slidIs = 0
    for (const a of ALL) for (const b of ALL) for (const wait of WAITS) {
      if (a === b) continue
      const before = run(body, false, a, b, { wait })
      const now = run(body, true, a, b, { wait })
      was.push(worst(before))
      is.push(worst(now))
      for (const r of before) if (r.t >= 0) slidWas += r.slid
      for (const r of now) if (r.t >= 0) slidIs += r.slid
    }
    const over = (all: number[]): number => all.filter((x) => x > 0.35).length
    const cm = (all: number[]): string => (Math.max(...all) * 100).toFixed(0)
    console.log(`${body}: ${is.length} changes; furthest jump of a joint in a tick ${cm(was)} cm before, ${cm(is)} now; over 35 cm ${over(was)} before, ${over(is)} now; boots slide ${((slidWas / was.length) * 100).toFixed(0)} cm before, ${((slidIs / is.length) * 100).toFixed(0)} now`)
    expect(Math.max(...is)).toBeLessThan(0.5)
    expect(Math.max(...is)).toBeLessThan(Math.max(...was) * 0.75)
    expect(over(was)).toBeGreaterThan(8)
    expect(over(is)).toBeLessThan(over(was) * 0.25)
    expect(slidIs).toBeLessThan(slidWas * 1.08)
  }, 30000)

  it('is in the new stride, to the last bone, by the time the next one is due', () => {
    // (whoever goes on the new way long enough ends in the steady stride of that way: no jump, nothing held back)
    const late = run(body, true, 'F', 'B', { seconds: 1.4 }).filter((r) => r.t > 0.7)
    for (const r of late) expect(r.jump).toBeLessThan(0.17)
  })
})

describe('leaves alone', () => {
  it.each(ALL)('whoever keeps going %s, from the first step on', (a) => {
    same(run('fire', false, a, a), run('fire', true, a, a))
  })
  it('a run that gets faster, up to a sprint', () => {
    same(run('earth', false, 'F', 'F', { top: 8.6 }), run('earth', true, 'F', 'F', { top: 8.6 }))
  })
  it('the hero of the walkable base', () => {
    same(run('fire', false, 'F', 'L', { calm: true, top: 1.6 }), run('fire', true, 'F', 'L', { calm: true, top: 1.6 }))
  })
})

it('works at 30 frames a second too', () => {
  for (const [a, b] of [['F', 'B'], ['BL', 'F'], ['R', 'BL']] as const) expect(worst(run('fire', true, a, b, { hz: 30 }))).toBeLessThan(0.6)
})

describe('the rules', () => {
  const mix = (at: number): { w: Float32Array; still: number; ahead: number } => {
    const w = new Float32Array(9)
    w[at] = 1
    return { w, still: 0, ahead: at % 4 === 0 ? 1 : 0 }
  }
  it('let one way give way to another in SWAP.time, and a walk to a jog the same way at once', () => {
    const s = new Shown()
    s.hold(mix(4), 1 / 60)
    const jog = mix(8)
    s.hold(jog, 1 / 60)
    expect(jog.w[8]).toBe(1)
    expect(s.due).toBe(1)
    let n = 0
    for (let m = mix(6); n < 60; n++) {
      m = mix(6)
      s.hold(m, 1 / 60)
      expect(m.w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5)
      if (m.w[6] > 0.999) break
    }
    expect((n + 1) / 60).toBeCloseTo(SWAP.time, 1)
    expect(s.due).toBeLessThan(1)
  })
  it('do not stretch a foot across its own way', () => {
    const s = new Shown()
    const t = { ux: 0, uz: 1, tx: 0, tz: -1 }
    s.stretch(t, 1 / 60)
    expect([t.tx, t.tz]).toEqual([0, 1])
    const ahead = { ux: 0, uz: 1, tx: 0, tz: 1.3 }
    for (let i = 0; i < 20; i++) s.stretch(Object.assign(ahead, { tz: 1.3 }), 1 / 60)
    expect(ahead.tz).toBe(1.3)
  })
  it('blend turns the short way round', () => {
    const rot = new Float32Array([0, 0, 0, -1])
    ease(rot, new Float64Array([0, 0, 0, 1]), 0, 1, 0.5)
    expect(Math.abs(rot[3])).toBeCloseTo(1)
  })
})

it('gives back what it took', () => {
  const { update } = MotionBody.prototype
  put(strideLayer)
  const layer = MotionBody.strideLayer
  const h = new TestHero(libs.get('fire')!, false)
  const graph = Object.getPrototypeOf(h.drive.body.graph) as Record<string, unknown>
  const own = [graph.weigh, graph.gaitClock, graph.footing]
  put(plugin)
  h.frame(1)
  expect(MotionBody.prototype.update).not.toBe(update)
  expect(graph.weigh).not.toBe(own[0])
  cleanup.pop()!()
  expect(MotionBody.prototype.update).toBe(update)
  expect([graph.weigh, graph.gaitClock, graph.footing]).toEqual(own)
  expect(MotionBody.strideLayer).toBe(layer)
})

it('makes no garbage of its own to speak of, and stays under 6,000 bytes a tick', () => {
  const v8 = process.getBuiltinModule('node:v8')
  const vm = process.getBuiltinModule('node:vm')
  v8.setFlagsFromString('--expose-gc')
  const gc = vm.runInNewContext('gc') as () => void
  const cost = (on: boolean): number => {
    put(strideLayer)
    if (on) put(plugin)
    const h = new TestHero(libs.get('fire')!, false)
    let x = 0
    const go = (n: number): void => {
      for (let i = 0; i < n; i++) {
        const s = i % 60 < 30 ? 1 : -1
        x += s * 0.08
        h.holder.position.set(0, 0, x)
        h.state.speed = 4.8
        h.drive.wish(0, s, true)
        h.holder.updateMatrixWorld(true)
        h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
        h.drive.update(1 / 60, h.state)
      }
    }
    go(1500)
    let least = Infinity
    for (let k = 0; k < 5; k++) {
      gc()
      const from = process.memoryUsage().heapUsed
      go(200)
      least = Math.min(least, (process.memoryUsage().heapUsed - from) / 200)
    }
    undo()
    return least
  }
  // (the first round is the compiler's)
  cost(false)
  const was = cost(false)
  const is = cost(true)
  console.log(`bytes a tick: ${was.toFixed(0)} before, ${is.toFixed(0)} now`)
  expect(is).toBeLessThan(6000)
  expect(is - was).toBeLessThan(400)
})
