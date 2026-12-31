// A kick that carries its fighter in is a leap: the exported fighters' skeletons and clips, moved by the game's own rules for moves,
// with the plugin on and off.
import { expect, it } from 'vitest'
import type { FeatureContext } from '../src/features/types.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin from '../src/features/kick-leap-in/register.ts'
import { LEAP_IN, leapHigh, leapShare, waysIn } from '../src/features/kick-leap-in/rules.ts'
import { press, type BendCtx } from '../src/game/bending.ts'
import { carryFighter, newBendFighter, newCarry, stepFighter } from '../src/game/bending-fight.ts'
import { followWindow } from '../src/game/bending-follow.ts'
import { BEND_MOVES, clipAt, defaultPlan, frameTime, type BendMoveId } from '../src/game/bending-moves.ts'
import { newBendWorld, stepBendWorld } from '../src/game/bending-world.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'

const ok: BendCtx = { grounded: true, stun: 0, live: true }
const libs = { fire: fighter('fire'), air: fighter('air') }
const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})
type El = keyof typeof libs
const elOf = (id: string): El => (id.startsWith('fire') ? 'fire' : 'air')

interface Kick { slid: number; jolt: number; sink: number; high: number; went: number; turns: number[]; end: number[] }
/** One kick at somebody `d` metres away, after a second on their feet; `again`: with the kick that follows it. */
function kick(id: BendMoveId, on: boolean, { d = 4, hz = 60, again = false, slope = 0, cut = Infinity } = {}): Kick {
  const off = put(on)
  try {
    const lib = libs[elOf(id)]
    const h = new TestHero(lib, false)
    const ground = (_x: number, z: number): number => z * slope
    h.drive.element = elOf(id)
    Object.assign(h.state, { foeDist: d, groundAt: ground })
    const dt = 1 / hz
    const w = newBendWorld(3)
    const f = newBendFighter(1, 0)
    const foe = newBendFighter(2, 1).body
    foe.z = d
    const c = newCarry()
    const show = { clip: '', t: 0, serial: 1, lift: 0, legs: 0, lean: 0 }
    const plan = defaultPlan(id)
    const next = again ? (followWindow(id, plan)[0] + 1) / 30 / plan.rate : -1
    const o: Kick = { slid: 0, jolt: 0, sink: 0, high: 0, went: 0, turns: [], end: [] }
    let last = [h.at('ball_l'), h.at('ball_r')]
    let hips = [0, 0]
    for (let i = -hz; i < 2 * hz; i++) {
      const t = i * dt
      if (i === 0 || (again && t >= next && t - dt < next)) press(f.state, id)
      if (i >= 0) {
        stepFighter(w, f, dt, ok, 0, [f.body, foe])
        carryFighter(w, f, dt, 0, 0, foe, c)
        f.body.x += c.vx * dt
        f.body.z += c.vz * dt
        stepBendWorld(w, dt, [f.body, foe])
        w.hits.length = w.fx.length = 0
      }
      const s = f.state
      h.state.bend = null
      if (s.id && s.plan && t < cut) {
        const a = clipAt(s.plan, s.frame, s.mirrored)
        h.state.bend = Object.assign(show, { clip: a.clip, t: frameTime(a.frame), serial: s.serial, lift: 0 })
      }
      h.holder.position.set(f.body.x, ground(0, f.body.z), f.body.z)
      h.holder.rotation.y = s.id ? s.yaw : 0
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, dt)
      h.drive.update(dt, h.state)
      h.holder.updateMatrixWorld(true)
      const now = [h.at('ball_l'), h.at('ball_r')]
      if (i >= 0) {
        for (const k of [0, 1]) {
          const up = now[k].y - ground(0, now[k].z) - lib.rest.ball
          const go = Math.hypot(now[k].x - last[k].x, now[k].z - last[k].z)
          if (up < 0.025 && go * hz > 1 && Math.hypot(c.vx, c.vz) > 2.5) o.slid += go
          o.sink = Math.max(o.sink, -up)
        }
        const y = h.at('pelvis').y - ground(0, f.body.z)
        if (i > 1) o.jolt = Math.max(o.jolt, Math.abs(y - 2 * hips[0] + hips[1]))
        hips = [y, hips[0]]
        o.high = Math.max(o.high, (h.drive.body.graph as FullGraph).lift)
        o.turns.push(...h.turns(), y)
      }
      last = now
    }
    o.went = f.body.z
    o.end = [...h.at('ball_l').toArray(), ...h.at('ball_r').toArray(), h.at('pelvis').y]
    return o
  } finally {
    off()
  }
}
const apart = (a: number[], b: number[]): number => a.reduce((most, x, i) => Math.max(most, Math.abs(x - b[i])), 0)

it('is one of the features', () => {
  expect(plugin.id).toBe('kick-leap-in')
})

it('takes the ways in from the game: every kick of Flame and Gale that closes in, but those that fly', () => {
  const ways = waysIn()
  expect([...ways.keys()].sort()).toEqual([
    'Air_Back_Snap_Kick', 'Air_Butterfly_Kick', 'Air_Crescent_Kick', 'Air_Flying_Double_Kick', 'Fire_Axe_Kick', 'Fire_Finisher',
    'Fire_Jet_Dash', 'Fire_Roundhouse_Kick', 'Fire_Spin_Kick', 'Fire_Spinning_Heel_Kick', 'Fire_Tornado_Kick',
  ])
  for (const way of ways.values()) {
    expect(leapHigh(way, frameTime(way.from))).toBe(0)
    expect(leapHigh(way, frameTime(way.to + LEAP_IN.down))).toBe(0)
    expect(leapHigh(way, frameTime((way.from + way.to + LEAP_IN.down) / 2))).toBeCloseTo(LEAP_IN.high)
  }
  // a fighter who is only walked along by the clip's own small steps stays on the ground
  expect(leapShare(2)).toBe(0)
  expect(leapShare(5)).toBe(1)
})

// what slid before, and at most what is left (cm), 3 m from the foe
const KICKS: readonly [BendMoveId, boolean, number, number][] = [
  ['fire-roundhouse', false, 130, 20], ['fire-roundhouse', true, 130, 20], ['fire-axe', false, 105, 15],
  ['air-crescent', false, 105, 22], ['air-crescent', true, 105, 22], ['air-double', false, 24, 14],
]
for (const [id, again, was, most] of KICKS)
  it(`${id}${again ? ' and the kick after it' : ''}: no boot slides along the floor on the way in`, () => {
    for (const hz of [60, 30, 120]) {
      const a = kick(id, false, { d: 3, hz, again })
      const b = kick(id, true, { d: 3, hz, again })
      console.log(`${id}${again ? '+' : ''} at ${hz} Hz: ${(a.slid * 100).toFixed(0)} cm slid before, ${(b.slid * 100).toFixed(0)} now; hips jolted ${(a.jolt * 100).toFixed(1)} -> ${(b.jolt * 100).toFixed(1)} cm`)
      if (hz === 60) expect(a.slid * 100).toBeGreaterThan(was)
      // (at 30 Hz the first tick, in which they push off, is twice as long)
      expect(b.slid * 100).toBeLessThan(hz === 30 ? most * 2 : most)
      expect(b.went).toBe(a.went)
      expect(b.high).toBeGreaterThan(0.07)
      expect(b.high).toBeLessThan(LEAP_IN.high + 1e-6)
      expect(b.sink).toBeLessThan(Math.max(0.006, a.sink + 0.003))
      if (hz === 60) expect(b.jolt).toBeLessThan(0.034)
      // and they stand as they did afterwards
      expect(apart(a.end, b.end)).toBeLessThan(0.03)
    }
  }, 60_000)

it('the other kicks that close in slide no more than before', () => {
  for (const id of ['fire-dash', 'fire-spin', 'fire-finisher', 'air-butterfly'] as const)
    for (const d of [1.6, 3, 4]) {
      const a = kick(id, false, { d })
      const b = kick(id, true, { d })
      expect(b.slid, `${id} from ${d} m`).toBeLessThan(a.slid + 0.001)
      expect(b.jolt, `${id} from ${d} m`).toBeLessThan(a.jolt + 0.01)
      expect(b.went).toBe(a.went)
    }
}, 60_000)

it('up and down a slope', () => {
  for (const slope of [0.15, -0.15])
    for (const id of ['fire-axe', 'air-crescent'] as const) {
      const a = kick(id, false, { d: 3, slope })
      const b = kick(id, true, { d: 3, slope })
      expect(b.slid).toBeLessThan(a.slid * 0.3)
      expect(b.sink).toBeLessThan(Math.max(0.01, a.sink + 0.005))
    }
}, 60_000)

it('leaves alone, to the last bone: a kick at arm\'s length, the moves that fly, and every move without a way in', () => {
  const near = 1.2
  for (const id of ['fire-roundhouse', 'fire-axe', 'air-crescent'] as const) expect(kick(id, true, { d: near }).turns, id).toEqual(kick(id, false, { d: near }).turns)
  for (const id of ['air-leap', 'fire-jabs', 'fire-ball', 'air-push', 'air-tunnel'] as const) expect(kick(id, true).turns, id).toEqual(kick(id, false).turns)
}, 60_000)

it('a kick cut short in the middle of the leap ends on the ground', () => {
  for (const cut of [0.5, 0.55, 0.6]) {
    const a = kick('fire-axe', false, { d: 3, cut })
    const b = kick('fire-axe', true, { d: 3, cut })
    expect(apart(a.end, b.end)).toBeLessThan(0.03)
    expect(b.sink).toBeLessThan(Math.max(0.006, a.sink + 0.003))
  }
}, 60_000)

it('walking, jogging and sprinting are the same to the last bone', () => {
  const run = (on: boolean, calm: boolean, ahead: number, sprint: boolean): number[] => {
    const off = put(on)
    try {
      const h = new TestHero(libs.fire, calm)
      const out: number[] = []
      for (let i = 0; i < 120; i++) {
        h.frame(ahead, 0, sprint)
        out.push(...h.turns(), h.walk.z)
      }
      return out
    } finally {
      off()
    }
  }
  for (const [calm, ahead, sprint] of [[true, 0.4, false], [false, 0.6, false], [false, 1, true]] as const) expect(run(true, calm, ahead, sprint)).toEqual(run(false, calm, ahead, sprint))
}, 60_000)

it('taken away, it leaves nothing behind', () => {
  const was = kick('fire-axe', false, { d: 3 })
  put(true)()
  expect(kick('fire-axe', false, { d: 3 }).turns).toEqual(was.turns)
})

/** What a tick leaves behind (bytes): the middle of 15 rounds, once everything has been compiled. */
function settled(tick: () => void): number {
  for (let i = 0; i < 20_000; i++) tick()
  const got: number[] = []
  for (let k = 0; got.length < 15 && k < 60; k++) {
    const from = process.memoryUsage().heapUsed
    for (let i = 0; i < 200; i++) tick()
    const bytes = process.memoryUsage().heapUsed - from
    if (bytes > 0) got.push(bytes / 200)
  }
  expect(got).toHaveLength(15)
  return got.sort((a, b) => a - b)[7]
}

it('adds next to nothing to a tick\'s garbage', () => {
  const h = new TestHero(libs.fire, false)
  h.drive.element = 'fire'
  const show = { clip: 'Fire_Axe_Kick', t: 0, serial: 1, lift: 0, legs: 0, lean: 0 }
  const frames = BEND_MOVES['fire-axe'].plans[0].cancel
  let n = 0
  const tick = (): void => {
    const f = n++ % frames
    if (!f) show.serial++
    show.t = f / 30
    h.state.bend = show
    h.holder.position.z += f > 17 && f < 23 ? 0.2 : 0
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const was = settled(tick)
  const off = put(true)
  const now = settled(tick)
  off()
  console.log(`one axe kick after another: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(200)
}, 60_000)
