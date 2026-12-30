// A finishing kick thrown on the run is run into (src/features/running-kicks): measured on the exported fighters' skeletons and
// clips with the plugin on and off, beside the other feature that has a hand in a blow's feet.
import { afterAll, beforeAll, expect, it } from 'vitest'
import plugin from '../src/features/running-kicks/register.ts'
import { KICK, strideShare, takesOver } from '../src/features/running-kicks/rules.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import stepIn from '../src/features/strike-step-in/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { COMBOS, COMBO_LAST } from '../src/game/combo.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { Legs } from '../src/game/motion-legs.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const NAMES = { fire: 'Flame', water: 'Tide', earth: 'Stone', air: 'Gale' }
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})
let stepOff = (): void => {}
beforeAll(() => { stepOff = stepIn.mount!({} as FeatureContext) as () => void })
afterAll(() => stepOff())

interface Tick { t: number; balls: number[][]; up: number[]; own: number[][]; turns: number[] }
interface Asked { hz?: number; phase?: number; blow?: number; calm?: boolean; guard?: boolean; from?: number; slope?: number }

/** Over a second at `speed`, then blow `blow` (-1: none) at the same speed, and half a second more. Rows from two ticks before it. */
function play(body: Body, on: boolean, speed: number, { hz = 60, phase = 0, blow = COMBO_LAST, calm = false, guard = false, from = speed, slope = 0 }: Asked = {}): Tick[] {
  const off = put(on)
  try {
    const lib = libs.get(body)!
    const h = new TestHero(lib, calm)
    h.drive.element = body
    if (!calm) h.state.foeDist = 6
    const ground = (_x: number, z: number): number => z * slope
    h.state.groundAt = ground
    const dur = blow < 0 ? 0.5 : COMBOS[body][blow].dur
    const rows: Tick[] = []
    let z = 0
    for (let i = -Math.round((1.1 + phase) * hz); i < (dur + 0.5) * hz; i++) {
      const t = i / hz
      const v = i < 0 ? from : speed
      z += v / hz
      h.holder.position.set(0, ground(0, z), z)
      const striking = blow >= 0 && i >= 0 && t < dur - 1e-6
      Object.assign(h.state, { speed: v, comboStep: striking ? blow : -1, comboT: striking ? t : 0, comboDur: dur, blocking: guard })
      h.drive.wish(0, v ? 1 : 0, v > 6.4)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, 1 / hz)
      h.drive.update(1 / hz, h.state)
      h.holder.updateMatrixWorld(true)
      if (i < -2) continue
      const balls = [h.at('ball_l'), h.at('ball_r')]
      rows.push({
        t, balls: balls.map((b) => b.toArray()), up: balls.map((b) => b.y - ground(b.x, b.z) - lib.rest.ball),
        own: ['ball_l', 'ball_r', 'hand_l', 'hand_r', 'Head'].map((n) => h.at(n, true).toArray()), turns: h.turns(),
      })
    }
    return rows
  } finally {
    off()
  }
}
const most = (a: number[]): number => a.reduce((x, y) => Math.max(x, y), 0)
const gap = (a: number[], b: number[]): number => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0))
const apart = (a: number[], b: number[]): number => most(a.map((x, i) => Math.abs(x - b[i])))
const lands = (body: Body): number => COMBOS[body][COMBO_LAST].hitAt
/** metres the body is carried until the blow lands with both boots low over the floor and both going along it */
const skated = (r: Tick[], body: Body, speed: number, hz: number): number => r.slice(2).reduce((s, x, i) => {
  const was = r[i + 1]
  const go = [0, 1].map((k) => Math.hypot(x.balls[k][0] - was.balls[k][0], x.balls[k][2] - was.balls[k][2]) * hz)
  return s + (x.t <= lands(body) + 1e-6 && Math.min(...x.up) < 0.09 && Math.min(...go) > 1.5 ? speed / hz : 0)
}, 0)
/** how far a boot is from where its own way of the last two ticks would have it, at worst (m) */
const jolt = (r: Tick[]): number => most(r.slice(2).flatMap((x, i) => [0, 1].map((k) => Math.sqrt([0, 1, 2].reduce((s, n) => s + (x.balls[k][n] - 2 * r[i + 1].balls[k][n] + r[i].balls[k][n]) ** 2, 0)))))

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('running-kicks')
  const drive = MotionDrive.prototype as unknown as { moves: unknown }
  const legs = Legs.prototype as unknown as { hold: unknown }
  const { moves } = drive
  const { hold } = legs
  expect(typeof moves).toBe('function')
  expect(typeof hold).toBe('function')
  const off = put(true)
  expect(drive.moves).not.toBe(moves)
  expect(legs.hold).not.toBe(hold)
  off()
  expect(drive.moves).toBe(moves)
  expect(legs.hold).toBe(hold)
})

it('finds what it reads of the drive', () => {
  const h = new TestHero(libs.get('fire')!, false)
  Object.assign(h.state, { comboStep: COMBO_LAST, comboT: 0, comboDur: 0.74 })
  h.drive.element = 'fire'
  h.drive.update(1 / 60, h.state)
  expect(h.drive).toMatchObject({ speed: 0, own: { kind: 'combo', legs: true, t: 0 }, show: { legs: 0 } })
  expect((h.drive as unknown as { own: { plan: { lead: number } } }).own.plan.lead).toBeCloseTo(lands('fire'), 5)
})

it('hands the legs over in time, and sooner for a boot that lands', () => {
  const lead = 0.34
  const last = lead - KICK.own - KICK.over
  expect(takesOver(last - 0.02, lead, 9)).toBe(false)
  expect(takesOver(last + 1e-6, lead, 9)).toBe(true)
  expect(takesOver(last - 0.02, lead, 0.01)).toBe(true)
  expect(takesOver(last - KICK.sooner - 0.01, lead, 0.01)).toBe(false)
  expect(strideShare(-1, 5)).toBe(1)
  expect(strideShare(0, 5)).toBe(1)
  expect(strideShare(KICK.over, 5)).toBe(0)
  expect(strideShare(-1, KICK.going[0])).toBe(0)
  expect(strideShare(-1, KICK.thrown[1]), 'thrown at the foe').toBe(0)
  for (let t = 0, was = 1; t < 0.2; t += 0.01) {
    const now = strideShare(t, 5)
    expect(now).toBeLessThanOrEqual(was)
    was = now
  }
})

const PHASES = [0, 0.1, 0.2, 0.3, 0.4, 0.5]
for (const body of ['fire', 'air'] as const) for (const hz of [30, 60, 120])
  it(`${NAMES[body]} at ${hz} Hz: runs into the finishing kick instead of gliding`, () => {
    for (const speed of [3.6, 5, 6.5, 8]) {
      let [was, now, joltWas, joltNow] = [0, 0, 0, 0]
      for (const phase of PHASES) {
        const a = play(body, false, speed, { hz, phase })
        const b = play(body, true, speed, { hz, phase })
        was += skated(a, body, speed, hz) / PHASES.length
        now += skated(b, body, speed, hz) / PHASES.length
        joltWas = Math.max(joltWas, jolt(a))
        joltNow = Math.max(joltNow, jolt(b))
        const hit = Math.round(lands(body) * hz) + 2
        for (const n of [2, 3, 4]) expect(gap(a[hit].own[n], b[hit].own[n]), `${speed} m/s: hands and head as it lands`).toBeLessThan(hz === 30 ? 0.12 : 0.08)
        // the kick itself: the highest a boot goes, and when
        const top = (r: Tick[]): number => r.reduce((m, x, i) => (Math.max(...x.up) > Math.max(...r[m].up) ? i : m), 0)
        expect(top(b), `${speed} m/s: the kick is as high at the same time`).toBe(top(a))
        expect(gap(a[top(a)].own[0], b[top(a)].own[0])).toBeLessThan(0.04)
        expect(gap(a[top(a)].own[1], b[top(a)].own[1])).toBeLessThan(0.04)
      }
      console.log(`${NAMES[body]} at ${hz} Hz, ${speed} m/s: glides ${Math.round(was * 100)} -> ${Math.round(now * 100)} cm, hardest jolt ${Math.round(joltWas * 100)} -> ${Math.round(joltNow * 100)} cm`)
      if (body === 'fire') expect(now, `${speed} m/s`).toBeLessThan(was * 0.65)
      else if (speed > 6) expect(now, `${speed} m/s`).toBeLessThan(was * 0.85)
      expect(joltNow, `${speed} m/s: no boot jumps more`).toBeLessThan(joltWas * 1.35 + 0.02)
    }
  }, 60_000)

it('leaves all else exactly as it was', () => {
  for (const body of BODIES) {
    const cases: [string, number, Asked][] = [
      ['a stand', 0, { blow: -1 }], ['a walk', 1.6, { blow: -1 }], ['a jog', 4.6, { blow: -1 }], ['a sprint', 9.74, { blow: -1 }],
      ['the walk at home', 1.6, { blow: -1, calm: true }], ['the sprint at home', 9.1, { blow: -1, calm: true }],
      ['a guard on the move', 3, { blow: -1, guard: true }], ['the finisher from a stand', 0, {}], ['the finisher at a walk', 1.6, {}],
      ['a finisher that carries them in from a stand', 6, { from: 0 }],
      ...[0, 1, 2, 3].map((blow): [string, number, Asked] => [`blow ${blow + 1} on the run`, 5, { blow }]),
    ]
    // (Stone's and Tide's finishers are thrown with the arms, over legs that run already)
    if (body === 'earth' || body === 'water') cases.push(['the finisher on the run', 5, {}])
    for (const [what, speed, more] of cases) {
      const a = play(body, false, speed, more)
      const b = play(body, true, speed, more)
      expect(most(a.map((r, i) => apart(r.turns, b[i].turns))), `${NAMES[body]}: ${what}`).toBe(0)
    }
  }
}, 60_000)

it('holds on a slope', () => {
  for (const body of ['fire', 'air'] as const) for (const slope of [0.15, -0.15]) {
    const a = play(body, false, 5, { slope })
    const b = play(body, true, 5, { slope })
    expect(b.every((r) => r.turns.every(Number.isFinite))).toBe(true)
    const deep = (r: Tick[]): number => most(r.flatMap((x) => x.up.map((y) => -y)))
    expect(deep(b), 'not through the ground').toBeLessThan(deep(a) + 0.02)
  }
})

it('adds next to nothing to a tick\'s garbage', () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.drive.element = 'fire'
  h.state.foeDist = 6
  const { dur } = COMBOS.fire[COMBO_LAST]
  const all = Math.round((dur + 0.6) * 60)
  let n = 0
  let z = 0
  const tick = (): void => {
    const t = (n++ % all) / 60 - 0.6
    z += 5 / 60
    h.holder.position.z = z
    h.state.speed = 5
    h.state.comboStep = t >= 0 ? COMBO_LAST : -1
    h.state.comboT = Math.max(0, t)
    h.state.comboDur = dur
    h.drive.wish(0, 1, false)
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
  const off = put(true)
  for (let i = 0; i < 12_000; i++) tick()
  const now = median()
  off()
  console.log(`one finisher after another on the run: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
}, 60_000)
