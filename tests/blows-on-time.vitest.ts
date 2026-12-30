// Blows land as they are seen to land (src/features/blows-on-time): measured on the exported fighters' skeletons and clips with the
// plugin on and off.
import { expect, it } from 'vitest'
import plugin, { limbWay } from '../src/features/blows-on-time/register.ts'
import { SWUNG, blowAt, glide, inTime, swingTime, timeAt, wayAt } from '../src/features/blows-on-time/rules.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import runningKicks from '../src/features/running-kicks/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { COMBOS, COMBO_LAST } from '../src/game/combo.ts'
import { heavyMove, type HeavyKind } from '../src/game/heavy.ts'
import { FPS } from '../src/game/motion-clip.ts'
import { DRIVE, MotionDrive, strikePlan, type StrikePlan } from '../src/game/motion-drive.ts'
import type { MotionClip } from '../src/game/motion-types.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const NAMES = { fire: 'Flame', water: 'Tide', earth: 'Stone', air: 'Gale' }
const HEAVIES: readonly HeavyKind[] = ['neutral', 'rising', 'breaker', 'ender', 'surge']
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})
interface Inside { own: { kind: string; plan: StrikePlan | null; t: number } | null; show: { clip: string; t: number }; clipOf(n: string): MotionClip | null }

interface Tick { t: number; clip: string; at: number; hands: number[][]; feet: number[][]; turns: number[] }
type What = { blow: number; dur?: number } | { cast: string; lead: number } | null
interface Asked { hz?: number; speed?: number; calm?: boolean; guard?: boolean }

/** Two thirds of a second on their feet (or on the run), then `what`, and what comes after. */
function play(body: Body, on: boolean, what: What, { hz = 60, speed = 0, calm = false, guard = false }: Asked = {}): Tick[] {
  const off = put(on)
  try {
    const h = new TestHero(libs.get(body)!, calm)
    h.drive.element = body
    if (!calm) h.state.foeDist = speed ? 6 : 1.6
    const inside = h.drive as unknown as Inside
    const dur = what && 'blow' in what ? (what.dur ?? COMBOS[body][what.blow].dur) : 0
    const rows: Tick[] = []
    for (let i = -Math.round(hz * 0.67); i < (dur || 0.9) * hz + hz * 0.4; i++) {
      const t = i / hz
      const striking = !!what && 'blow' in what && i >= 0 && t < dur - 1e-6
      h.holder.position.z += speed / hz
      Object.assign(h.state, {
        speed, blocking: guard, comboStep: striking ? what.blow : -1, comboT: striking ? t : 0, comboDur: dur,
        cast: what && 'cast' in what && i === 0 ? what.cast : '', castLead: what && 'cast' in what ? what.lead : 0.1,
      })
      h.drive.wish(0, speed ? 1 : 0, speed > 6.4)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, 1 / hz)
      h.drive.update(1 / hz, h.state)
      h.holder.updateMatrixWorld(true)
      if (i < -1) continue
      const own = (n: string): number[] => h.at(n, true).toArray()
      rows.push({ t, clip: inside.own ? inside.show.clip : '', at: inside.show.t, hands: [own('hand_l'), own('hand_r')], feet: [own('ball_l'), own('ball_r')], turns: h.turns() })
    }
    return rows
  } finally {
    off()
  }
}
const most = (a: number[]): number => a.reduce((x, y) => Math.max(x, y), 0)
const gap = (a: number[], b: number[]): number => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0))
const same = (a: Tick[], b: Tick[]): boolean => a.length === b.length && a.every((r, i) => r.turns.every((x, k) => x === b[i].turns[k]))
/** the fastest hand of the blow (m/s) */
const fist = (r: Tick[], hz: number): number => most(r.slice(1).flatMap((x, i) => (x.clip ? x.hands.map((p, k) => gap(p, r[i].hands[k]) * hz) : [])))
/** when the clip comes to its true blow (s) */
const comes = (r: Tick[], blow: number): number => {
  const i = r.findIndex((x) => x.t >= 0 && x.clip !== '' && x.at >= blow - 1e-4)
  return i < 0 ? Infinity : i === 0 || r[i - 1].clip === '' ? r[i].t : r[i - 1].t + ((blow - r[i - 1].at) / (r[i].at - r[i - 1].at)) * (r[i].t - r[i - 1].t)
}

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('blows-on-time')
  const drive = MotionDrive.prototype as unknown as { moves: unknown }
  const { moves } = drive
  expect(typeof moves).toBe('function')
  const off = put(true)
  expect(drive.moves).not.toBe(moves)
  off()
  expect(drive.moves).toBe(moves)
})

it('takes the effect that can hit for the blow, not the first one', () => {
  const fx = [{ t: 0.13 }, { t: 0.63 }]
  expect(blowAt({ strike: 0.13, hit: [0.6, 0.7], fx })).toBe(0.63)
  expect(blowAt({ strike: 0.63, hit: [0.6, 0.7], fx })).toBe(0.63)
  expect(blowAt({ strike: 0.13, hit: null, fx })).toBe(0.13)
  expect(blowAt({ strike: 0.13, hit: [0.4, 0.5], fx }), 'none in the window').toBe(0.4)
  expect(inTime(0.63, 0.36)).toBe(true)
  expect(inTime(1, 0.1), 'nothing would be left of its wind-up').toBe(false)
})

it('spreads a swing without going back, and keeps the beginning, the blow and the end', () => {
  for (const [a, b] of [[0, 3], [0.4, 1.3], [2.4, 0.2], [3, 3]]) for (let u = 0; u < 1; u += 0.01) expect(glide(u + 0.01, a, b)).toBeGreaterThanOrEqual(glide(u, a, b))
  const lib = libs.get('earth')!
  for (const [clip, own] of Object.entries(SWUNG)) {
    const m = lib.get(clip as Parameters<typeof lib.get>[0])
    const way = limbWay(m.clip, lib.rest)
    for (let t = 0; t < m.clip.duration; t += 0.013) expect(timeAt(way, FPS, wayAt(way, FPS, t))).toBeCloseTo(t, 3)
    for (const lead of [0.18, 0.24, 0.36, 0.5]) {
      const p = strikePlan(own || m.strike, m.clip.duration, lead, lead * 2)
      expect(swingTime(way, FPS, p, 0)).toBeCloseTo(p.from, 3)
      expect(swingTime(way, FPS, p, lead)).toBeCloseTo(p.strike, 3)
      expect(swingTime(way, FPS, p, p.over)).toBeCloseTo(p.end, 3)
      for (let t = 0; t < p.over; t += 0.005) expect(swingTime(way, FPS, p, t + 0.005)).toBeGreaterThanOrEqual(swingTime(way, FPS, p, t))
    }
  }
})

it('shows every blow of the chain and every heavy as the game lands it', () => {
  const late: string[] = []
  for (const body of BODIES) {
    const lib = libs.get(body)!
    const told = (clip: string): MotionClip => (lib.extra(clip as never) ?? lib.named(clip) ?? lib.get(clip as never))!
    const all: [string, What, number][] = [
      ...COMBOS[body].map((c, blow): [string, What, number] => [`blow ${blow + 1}`, { blow }, c.hitAt]),
      ...HEAVIES.map((k): [string, What, number] => {
        const m = heavyMove(body, k)
        return [`heavy (${k})`, { cast: m.clip, lead: m.startup }, m.startup]
      }),
    ]
    for (const [name, what, lands] of all) {
      const a = play(body, false, what)
      const b = play(body, true, what)
      const { clip } = b.find((r) => r.clip !== '')!
      const m = told(clip)
      const blow = SWUNG[clip] || blowAt(m)
      if (!inTime(blow, lands) || lib.extra(clip as never) || !lib.named(clip) && blow === m.strike) continue
      if (blowAt(m) === m.strike) continue
      late.push(`${NAMES[body]} ${name}, ${clip}: ${Math.round((comes(a, blow) - lands) * 1000)} -> ${Math.round((comes(b, blow) - lands) * 1000)} ms after the damage`)
      expect(comes(a, blow) - lands, `${body} ${name}: it was late`).toBeGreaterThan(0.08)
      expect(Math.abs(comes(b, blow) - lands), `${body} ${name}`).toBeLessThan(0.012)
    }
  }
  console.log(late.join('\n'))
  expect(late.length).toBeGreaterThanOrEqual(12)
}, 60_000)

it('swings the fists of Stone and Tide where they went by in a frame', () => {
  for (const [body, blow, was, now] of [['earth', 0, 30, 21], ['earth', 1, 27, 21], ['earth', 4, 30, 21], ['water', 0, 33, 23], ['water', 1, 25, 16], ['water', 4, 26, 20]] as const) {
    const a = fist(play(body, false, { blow }), 60)
    const b = fist(play(body, true, { blow }), 60)
    console.log(`${NAMES[body]}, blow ${blow + 1}: the fist's fastest ${a.toFixed(1)} -> ${b.toFixed(1)} m/s`)
    expect(a).toBeGreaterThan(was)
    expect(b).toBeLessThan(now)
  }
  // the hand of each is out in front as it lands
  for (const [body, blow, hand] of [['earth', 0, 0], ['water', 0, 1], ['water', 4, 1]] as const) {
    const r = play(body, true, { blow }, { hz: 120 })
    const at = r.find((x) => x.t >= COMBOS[body][blow].hitAt - 1e-6)!.hands[hand]
    expect(at[2], `${body} ${blow}: ahead`).toBeGreaterThan(0.3)
    expect(Math.abs(at[0]), `${body} ${blow}: not past them`).toBeLessThan(0.25)
  }
}, 60_000)

it('is the same at 30, 60 and 120 frames a second, and in a blow of the computer\'s own length', () => {
  for (const body of ['earth', 'water'] as const) {
    const at = (hz: number): number[] => {
      const r = play(body, true, { blow: 0, dur: DRIVE.swing.dur }, { hz })
      return [0.1, 0.2, 0.3, 0.4].map((t) => r.reduce((m, x) => (Math.abs(x.t - t) < Math.abs(m.t - t) ? x : m)).at)
    }
    const [a, b, c] = [30, 60, 120].map(at)
    a.forEach((x, i) => {
      expect(x).toBeCloseTo(c[i], 2)
      expect(b[i]).toBeCloseTo(c[i], 2)
    })
  }
})

it('leaves all else exactly as it was', () => {
  const kept: Record<Body, number[]> = { fire: [0, 1, 2, 3], water: [2, 3], earth: [2, 3], air: [0, 1, 2, 3, 4] }
  for (const body of BODIES) {
    const cases: [string, What, Asked][] = [
      ['a stand', null, {}], ['a jog', null, { speed: 4.6 }], ['a sprint', null, { speed: 9.74 }], ['a guard on the move', null, { speed: 3, guard: true }],
      ['the walk at home', null, { speed: 1.6, calm: true }], ['the sprint at home', null, { speed: 9.1, calm: true }],
      ['a shot let go at once', { cast: 'Kata_Cannon', lead: 0.05 }, {}],
      ...kept[body].map((blow): [string, What, Asked] => [`blow ${blow + 1}`, { blow }, {}]),
    ]
    for (const [name, what, asked] of cases) expect(same(play(body, false, what, asked), play(body, true, what, asked)), `${NAMES[body]}: ${name}`).toBe(true)
  }
}, 60_000)

it('gets on with a finishing kick that is run into', () => {
  const off = runningKicks.mount!({} as FeatureContext) as () => void
  try {
    for (const speed of [0, 5]) {
      const r = play('fire', true, { blow: COMBO_LAST }, { speed })
      const top = r.filter((x) => x.clip).reduce((m, x) => (Math.max(x.feet[0][1], x.feet[1][1]) > Math.max(m.feet[0][1], m.feet[1][1]) ? x : m))
      expect(Math.abs(top.t - COMBOS.fire[COMBO_LAST].hitAt), `at ${speed} m/s the boot is highest as it lands`).toBeLessThan(0.09)
      expect(r.every((x) => x.turns.every(Number.isFinite))).toBe(true)
    }
  } finally {
    off()
  }
})

it('adds next to nothing to a tick\'s garbage', () => {
  const h = new TestHero(libs.get('earth')!, false)
  h.drive.element = 'earth'
  h.state.foeDist = 1.6
  const { dur } = COMBOS.earth[0]
  const all = Math.round((dur + 0.3) * 60)
  let n = 0
  const tick = (): void => {
    const t = (n++ % all) / 60
    h.state.comboStep = t < dur ? 0 : -1
    h.state.comboT = t < dur ? t : 0
    h.state.comboDur = dur
    h.drive.wish(0, 0, false)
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
  console.log(`one blow after another: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
}, 60_000)
