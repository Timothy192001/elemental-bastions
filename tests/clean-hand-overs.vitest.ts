// A boot in the air goes on from where it is when one move gives way to the next (src/features/clean-hand-overs): measured on the
// exported fighters' skeletons and clips with the plugin on and off, beside the other feature that has a hand in a blow's feet.
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { FeatureContext } from '../src/features/types.ts'
import plugin from '../src/features/clean-hand-overs/register.ts'
import { HAND_OVER, handsOver, makeAim } from '../src/features/clean-hand-overs/rules.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import stepIn from '../src/features/strike-step-in/register.ts'
import type { CaptainState } from '../src/game/captain.ts'
import { COMBOS } from '../src/game/combo.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import { Legs, type FootPath } from '../src/game/motion-legs.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const NAMES = { fire: 'Flame', water: 'Tide', earth: 'Stone', air: 'Gale' }
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})
let stepOff = (): void => {}
beforeAll(() => { stepOff = stepIn.mount!({} as FeatureContext) as () => void })
afterAll(() => stepOff())

interface Tick { balls: number[][]; up: number[]; own: number[]; hands: number[]; turns: number[] }
interface Asked { hz?: number; run?: number; calm?: boolean; slope?: number }
type Told = Partial<CaptainState>

/** A second on their feet, then `told` for so many seconds. The first two rows are the last of the stand. */
function play(body: Body, on: boolean, told: (t: number) => Told, seconds: number, { hz = 60, run = 0, calm = false, slope = 0 }: Asked = {}): Tick[] {
  const off = put(on)
  try {
    const lib = libs.get(body)!
    const h = new TestHero(lib, calm)
    h.drive.element = body
    if (!calm) h.state.foeDist = 2
    const ground = (_x: number, z: number): number => z * slope
    h.state.groundAt = ground
    const rows: Tick[] = []
    for (let i = -hz; i < seconds * hz; i++) {
      const t = i / hz
      h.holder.position.z = run * (t + 1)
      h.holder.position.y = ground(0, h.holder.position.z)
      Object.assign(h.state, { speed: run, comboStep: -1, comboT: 0, bend: null, blocking: false } as Told, t >= 0 ? told(t) : undefined)
      h.drive.wish(0, run ? 1 : 0, run > 6.4)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, 1 / hz)
      h.drive.update(1 / hz, h.state)
      h.holder.updateMatrixWorld(true)
      if (i < -2) continue
      const balls = [h.at('ball_l'), h.at('ball_r')]
      rows.push({
        balls: balls.map((v) => v.toArray()),
        up: balls.map((v) => v.y - ground(v.x, v.z) - lib.rest.ball),
        own: [...h.at('ball_l', true).toArray(), ...h.at('ball_r', true).toArray()],
        hands: [...h.at('hand_l', true).toArray(), ...h.at('hand_r', true).toArray()],
        turns: h.turns(),
      })
    }
    return rows
  } finally {
    off()
  }
}
const most = (a: number[]): number => a.reduce((x, y) => Math.max(x, y), 0)
const apart = (a: number[], b: number[]): number => most(a.map((x, i) => Math.abs(x - b[i])))
const cm = (m: number): number => Math.round(m * 100)
/** how far a boot is from where its own way of the last two ticks would have it (m) */
const jolt = (r: Tick[], i: number): number => (i < 2 || i >= r.length ? 0 : most([0, 1].map((k) => Math.sqrt([0, 1, 2].reduce((s, n) => s + (r[i].balls[k][n] - 2 * r[i - 1].balls[k][n] + r[i - 2].balls[k][n]) ** 2, 0)))))
/** metres both boots go along the floor, no more than 2.5 cm up and faster than 1 m/s */
const slid = (r: Tick[], hz: number): number => r.slice(1).reduce((s, x, i) => s + [0, 1].reduce((a, k) => {
  const go = Math.hypot(x.balls[k][0] - r[i].balls[k][0], x.balls[k][2] - r[i].balls[k][2])
  return a + (x.up[k] < 0.025 && go * hz > 1 ? go : 0)
}, 0), 0)
/** the sharpest turn of any bone from one tick to the next (degrees) */
const snap = (rows: Tick[]): number => most(rows.slice(1).map((r, k) => {
  let far = 0
  for (let i = 0; i < r.turns.length; i += 4) {
    const w = rows[k].turns
    const dot = Math.abs(r.turns[i] * w[i] + r.turns[i + 1] * w[i + 1] + r.turns[i + 2] * w[i + 2] + r.turns[i + 3] * w[i + 3])
    far = Math.max(far, (2 * Math.acos(Math.min(1, dot)) * 180) / Math.PI)
  }
  return far
}))

/** The five blows one after the other, each begun when the last is so far through (the game lets the next press in early). */
function chain(body: Body, part: number): { told: (t: number) => Told; ends: number[]; strikes: number[] } {
  const starts = [0]
  COMBOS[body].forEach(({ dur }, i) => starts.push(starts[i] + dur * part))
  return {
    ends: starts.slice(1),
    strikes: COMBOS[body].map(({ hitAt }, i) => starts[i] + hitAt),
    told: (t) => {
      let s = 0
      while (s < 5 && t >= starts[s + 1] - 1e-6) s++
      return s < 5 ? { comboStep: s, comboT: t - starts[s], comboDur: COMBOS[body][s].dur } : {}
    },
  }
}
const CASTS: Record<Body, readonly string[]> = {
  fire: ['fire.lightning', 'fire.ball', 'fire.arc.l', 'fire.kick', 'fire.dash'],
  water: ['ice.spikes', 'ice.nova', 'water.jet', 'water.whip.4', 'water.tide.surge'],
  earth: ['earth.slab', 'earth.stomp', 'stone.spikes', 'earth.fissure', 'earth.boulder'],
  air: ['air.cyclone', 'air.blade', 'air.push', 'air.leap', 'air.slam'],
}
/** Five skills, each cut off so far through by the next, the last by the stance. */
function casts(body: Body, part: number): { told: (t: number) => Told; ends: number[] } {
  const starts = [0]
  CASTS[body].forEach((c, i) => starts.push(starts[i] + libs.get(body)!.get(c as never).clip.duration * part))
  return {
    ends: starts.slice(1),
    told: (t) => {
      let s = 0
      while (s < 5 && t >= starts[s + 1] - 1e-6) s++
      return s < 5 ? ({ bend: { clip: CASTS[body][s], t: t - starts[s], serial: s + 1, lift: 0 } } as Told) : {}
    },
  }
}
/** the hardest jolt in the three ticks from each change on */
const atEnds = (r: Tick[], ends: number[], hz: number): number[] => ends.map((e) => {
  const i = Math.ceil(e * hz - 1e-6) + 2
  return most([0, 1, 2].map((n) => jolt(r, i + n)))
})

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('clean-hand-overs')
  const { update } = MotionBody.prototype
  const step = Legs.prototype.update
  put(true)()
  expect(MotionBody.prototype.update).toBe(update)
  expect(Legs.prototype.update).toBe(step)
})

it('finds what it reads of the library', () => {
  const g = new TestHero(libs.get('fire')!, false).drive.body.graph as FullGraph
  expect(typeof (g as unknown as { aimAt: unknown }).aimAt).toBe('function')
  expect(g.legs).toMatchObject({ home: false, fresh: true, feet: [{ p: -1 }, { p: -1 }] })
})

it('knows a hand-over when it sees one', () => {
  const [one, two] = [{} as FootPath, {} as FootPath]
  const here = new Float32Array([0.1, 0.2, 0, -0.1, -0.2, 0])
  const there = new Float32Array([0.1, 0.2, 0, -0.1, 0.4, 0])
  const a = makeAim()
  const tell = (path: FootPath, t: number, goal: Float32Array, placed = true): boolean => {
    a.path = path
    a.t = t
    return handsOver(a, placed, goal)
  }
  expect(tell(one, 0, here), 'the first tick').toBe(false)
  expect(tell(one, 0.016, there), 'the clip itself moves a foot').toBe(false)
  expect(tell(two, 0, here), 'another clip').toBe(true)
  expect(tell(two, 0.016, here)).toBe(false)
  expect(tell(one, 0, here), 'another clip that has them in the same place').toBe(false)
  expect(tell(one, 0.5, there), 'a cut').toBe(true)
  expect(tell(one, 0.5 - HAND_OVER.back / 2, here), 'the sway of a guard').toBe(false)
  expect(tell(one, 0, there), 'begun anew').toBe(true)
  expect(tell(two, 0, here, false), 'a stride').toBe(false)
  expect(tell(one, 0, there), 'out of a stride the library sees to it').toBe(false)
})

for (const body of BODIES) for (const hz of [30, 60, 120])
  it(`${NAMES[body]} at ${hz} Hz: no boot jumps from one blow or skill into the next`, () => {
    // (a kick swings a boot fast too, and the longer the tick the more of that is in one)
    const least = { 30: 0.95, 60: 0.32, 120: 0.14 }[hz]!
    let [was, now, slideWas, slideNow, snapWas, snapNow] = [0, 0, 0, 0, 0, 0]
    for (const [what, make] of [['blows', chain], ['skills', casts]] as const) for (const part of [0.6, 0.8, 1]) {
      const { told, ends } = make(body, part)
      const a = play(body, false, told, ends[4] + 0.8, { hz })
      const b = play(body, true, told, ends[4] + 0.8, { hz })
      const [x, y] = [atEnds(a, ends, hz), atEnds(b, ends, hz)]
      if (hz === 60) console.log(`${NAMES[body]}, ${what} cut at ${part}: ${x.map(cm).join(' ')} -> ${y.map(cm).join(' ')} cm`)
      was = Math.max(was, ...x)
      now = Math.max(now, ...y)
      slideWas += slid(a, hz)
      slideNow += slid(b, hz)
      snapWas = Math.max(snapWas, snap(a))
      snapNow = Math.max(snapNow, snap(b))
      expect(apart(a[a.length - 1].own, b[b.length - 1].own), `${what} cut at ${part}: they stand as ever at the end`).toBeLessThan(0.05)
    }
    console.log(`${NAMES[body]} at ${hz} Hz: jolt ${cm(was)} -> ${cm(now)} cm, slid ${cm(slideWas)} -> ${cm(slideNow)} cm, sharpest turn ${snapWas.toFixed(0)} -> ${snapNow.toFixed(0)} degrees`)
    expect(was, 'the fault itself').toBeGreaterThan(0.5)
    expect(now, 'the jolt').toBeLessThan(Math.min(least, was * 0.75))
    expect(slideNow, 'no more sliding').toBeLessThan(slideWas * 1.08)
    expect(snapNow, 'no limb is thrown round harder').toBeLessThan(snapWas + 5)
  }, 60_000)

it('strikes land where they did', () => {
  for (const body of BODIES) for (const part of [0.6, 0.8, 1]) {
    const { told, ends, strikes } = chain(body, part)
    const a = play(body, false, told, ends[4])
    const b = play(body, true, told, ends[4])
    strikes.forEach((s, n) => {
      const i = Math.round(s * 60) + 2
      const at = `${NAMES[body]}, blow ${n + 1}, cut at ${part}`
      expect(apart(a[i].hands, b[i].hands), `${at}: the hands`).toBeLessThan(0.04)
      for (const k of [0, 1]) if (a[i].up[k] > 0.3) expect(apart(a[i].own.slice(k * 3, k * 3 + 3), b[i].own.slice(k * 3, k * 3 + 3)), `${at}: the boot that kicks`).toBeLessThan(0.03)
      expect(Math.min(...b[i].up), `${at}: the boot they stand on`).toBeLessThan(Math.max(0.1, Math.min(...a[i].up) + 0.02))
    })
  }
}, 60_000)

it('holds on a slope', () => {
  for (const slope of [0.15, -0.15]) for (const body of BODIES) {
    const { told, ends } = chain(body, 0.8)
    const a = play(body, false, told, ends[4] + 0.8, { slope })
    const b = play(body, true, told, ends[4] + 0.8, { slope })
    expect(b.every((r) => r.turns.every(Number.isFinite))).toBe(true)
    expect(Math.max(...atEnds(b, ends, 60))).toBeLessThan(0.32)
    const deep = (r: Tick[]): number => most(r.flatMap((x) => x.up.map((y) => -y)))
    expect(deep(b), 'not through the ground').toBeLessThan(deep(a) + 0.01)
  }
}, 60_000)

it('leaves all else exactly as it was', () => {
  const nothing = (): Told => ({})
  for (const body of BODIES) for (const [what, told, more] of [
    ['a stand', nothing, {}],
    ['a guard held up', () => ({ blocking: true }), {}],
    ['a walk', nothing, { run: 1.6 }],
    ['a jog', nothing, { run: 4.6 }],
    ['a sprint', nothing, { run: 9.74 }],
    ['the walk at home', nothing, { run: 1.6, calm: true }],
    ['the sprint at home', nothing, { run: 9.1, calm: true }],
  ] as [string, (t: number) => Told, Asked][]) {
    const a = play(body, false, told, 1.5, more)
    const b = play(body, true, told, 1.5, more)
    expect(most(a.map((r, i) => apart(r.turns, b[i].turns))), `${NAMES[body]}: ${what}`).toBe(0)
  }
}, 60_000)

it('adds next to nothing to a tick\'s garbage', () => {
  const h = new TestHero(libs.get('air')!, false)
  h.drive.element = 'air'
  h.state.foeDist = 2
  const { told, ends } = chain('air', 0.8)
  const all = Math.round(ends[4] * 60)
  const rows = Array.from({ length: all }, (_, i) => told(i / 60))
  let n = 0
  const tick = (): void => {
    const r = rows[n++ % all]
    h.state.comboStep = r.comboStep!
    h.state.comboT = r.comboT!
    h.state.comboDur = r.comboDur!
    h.drive.wish(0, 0)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 210; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 210)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  for (let i = 0; i < 12_000; i++) tick()
  const was = median()
  const off = put(true)
  for (let i = 0; i < 12_000; i++) tick()
  const now = median()
  off()
  console.log(`one chain after another: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
}, 60_000)
