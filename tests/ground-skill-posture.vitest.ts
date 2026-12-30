// Mountain Spikes and Frost Nova (src/features/ground-skill-posture), measured on the exported fighters' skeletons and clips with
// the plugin on and off.
import { expect, it } from 'vitest'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin from '../src/features/ground-skill-posture/register.ts'
import { SKILLS, soften } from '../src/features/ground-skill-posture/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import { MotionBody } from '../src/game/motion-body.ts'

const DEG = 180 / Math.PI
const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})
const libs = { earth: fighter('earth'), water: fighter('water'), fire: fighter('fire') }
type Body = keyof typeof libs

/** What each skill was, and what it must be: the head's lowest (m), the wrists' (m), and how far the back may fold (degrees). */
const CASES = [
  { clip: 'stone.spikes', body: 'earth', was: 0.6, head: 0.64, wrist: 0.24, back: 65 },
  { clip: 'ice.nova', body: 'water', was: 0.4, head: 0.56, wrist: 0.2, back: 60 },
] as const

interface Tick { head: number; fold: number; wrists: number[]; hands: number[]; ankles: number[]; turns: number[] }
interface Asked { hz?: number; slope?: number; rate?: number; run?: number; calm?: boolean; at?: (t: number) => Partial<CaptainState> }

/** Two thirds of a second on their feet, then the skill on the game's clock, then a second of rest. */
function play(body: Body, clip: string, on: boolean, { hz = 60, slope = 0, rate = 1, run = 0, calm = false, at }: Asked = {}): Tick[] {
  const off = put(on)
  try {
    const lib = libs[body]
    const h = new TestHero(lib, calm)
    h.drive.element = body
    if (!calm) h.state.foeDist = 2
    const ground = (_x: number, z: number): number => z * slope
    h.state.groundAt = ground
    const long = clip ? lib.get(clip as Parameters<typeof lib.get>[0]).clip.duration / rate : 1
    const rows: Tick[] = []
    for (let i = -Math.round(hz * 0.67); i < (long + 1) * hz; i++) {
      const t = i / hz
      h.holder.position.z = run * (t + 1)
      h.holder.position.y = ground(0, h.holder.position.z)
      Object.assign(h.state, { bend: clip && t >= 0 && t < long ? { clip, t: t * rate, serial: 1, lift: 0 } : null, speed: run }, t >= 0 ? at?.(t) : undefined)
      h.drive.wish(0, run ? 1 : 0, run > 6.4)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, 1 / hz)
      h.drive.update(1 / hz, h.state)
      h.holder.updateMatrixWorld(true)
      if (i < 0) continue
      const hips = h.at('pelvis', true)
      const neck = h.at('neck_01', true)
      const hands = [h.at('hand_l', true), h.at('hand_r', true)]
      rows.push({
        head: h.at('Head', true).y,
        fold: Math.atan2(Math.hypot(neck.x - hips.x, neck.z - hips.z), neck.y - hips.y) * DEG,
        wrists: hands.map((v) => v.y),
        hands: hands.flatMap((v) => v.toArray()),
        ankles: [...h.at('foot_l', true).toArray(), ...h.at('foot_r', true).toArray()],
        turns: h.turns(),
      })
    }
    return rows
  } finally {
    off()
  }
}
const most = (a: number[]): number => a.reduce((x, y) => Math.max(x, y), -Infinity)
const least = (a: number[]): number => -most(a.map((x) => -x))
const apart = (a: number[], b: number[]): number => most(a.map((x, i) => Math.abs(x - b[i])))
/** the sharpest turn of any bone from one tick to the next (degrees) */
const snap = (rows: Tick[]): number => most(rows.slice(1).map((r, k) => {
  const was = rows[k].turns
  let far = 0
  for (let i = 0; i < r.turns.length; i += 4) {
    const dot = Math.abs(r.turns[i] * was[i] + r.turns[i + 1] * was[i + 1] + r.turns[i + 2] * was[i + 2] + r.turns[i + 3] * was[i + 3])
    far = Math.max(far, 2 * Math.acos(Math.min(1, dot)) * DEG)
  }
  return far
}))

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('ground-skill-posture')
  const { update, write } = MotionBody.prototype
  put(true)()
  expect(MotionBody.prototype.update).toBe(update)
  expect(MotionBody.prototype.write).toBe(write)
})

it('softens without an edge', () => {
  expect(soften(0.3, 0.5, 1)).toBe(0.3)
  for (let x = 0; x < 3; x += 0.01) {
    expect(soften(x + 0.01, 0.5, 1)).toBeGreaterThan(soften(x, 0.5, 1))
    expect(soften(x, 0.5, 1)).toBeLessThan(1)
  }
})

it('knows the clips the two skills really play', () => {
  expect(Object.keys(SKILLS).sort()).toEqual(['ice.nova', 'stone.spikes'])
  expect(libs.earth.named('Stone_Mountain_Spikes_Twin_Fist')?.role).toBe('stone.spikes')
  expect(libs.water.named('Ice_Frost_Nova')?.role).toBe('ice.nova')
})

for (const c of CASES)
  for (const hz of [30, 60, 120])
    it(`${c.clip} at ${hz} Hz: the hands go into the ground, the face does not`, () => {
      for (const rate of [1, 1.65]) {
        const was = play(c.body, c.clip, false, { hz, rate })
        const now = play(c.body, c.clip, true, { hz, rate })
        const at = `${c.clip}, ${hz} Hz, x${rate}`
        const cm = (x: number): string => (x * 100).toFixed(0)
        console.log(`${at}: head ${cm(least(was.map((r) => r.head)))} -> ${cm(least(now.map((r) => r.head)))} cm, back ${most(was.map((r) => r.fold)).toFixed(0)} -> ${most(now.map((r) => r.fold)).toFixed(0)} deg, wrists ${cm(least(was.flatMap((r) => r.wrists)))} -> ${cm(least(now.flatMap((r) => r.wrists)))} cm, snap ${snap(was).toFixed(0)} -> ${snap(now).toFixed(0)} deg, boots ${cm(most(now.map((r, i) => apart(r.ankles, was[i].ankles))))} cm`)
        expect(least(was.map((r) => r.head)), `${at}: the clip alone`).toBeLessThan(c.was)
        expect(least(now.map((r) => r.head)), `${at}: the head`).toBeGreaterThan(c.head)
        expect(most(now.map((r) => r.fold)), `${at}: the back`).toBeLessThan(c.back)
        expect(least(now.flatMap((r) => r.wrists)), `${at}: the wrists`).toBeLessThan(c.wrist)
        expect(least(now.flatMap((r) => r.wrists)), `${at}: not through the ground`).toBeGreaterThan(0.08)
        now.forEach((r, i) => expect(apart(r.ankles, was[i].ankles), `${at}: the boots, tick ${i}`).toBeLessThan(0.015))
        expect(snap(now), `${at}: no snap that was not there`).toBeLessThan(snap(was) + 8 * (60 / hz))
        // before and after it they stand as ever
        expect(apart(now[0].turns, was[0].turns)).toBeLessThan(1e-6)
        expect(apart(now[now.length - 1].turns, was[was.length - 1].turns)).toBeLessThan(1e-6)
      }
    }, 60_000)

it('holds on a slope', () => {
  for (const c of CASES) for (const slope of [0.15, -0.15]) {
    const was = play(c.body, c.clip, false, { slope })
    const now = play(c.body, c.clip, true, { slope })
    expect(now.every((r) => r.turns.every(Number.isFinite))).toBe(true)
    expect(least(now.map((r) => r.head))).toBeGreaterThan(c.head - 0.08)
    now.forEach((r, i) => expect(apart(r.ankles, was[i].ankles)).toBeLessThan(0.02))
  }
}, 60_000)

it('lets go quickly when a blow lands on them in the middle of it', () => {
  const at = (t: number): Partial<CaptainState> => (t >= 0.65 ? { staggers: 1, hits: 1, hitSide: 'front', hitWeight: 1.2, staggered: t < 1.25, stunned: t < 1.25, staggerLen: 0.6 } as Partial<CaptainState> : {})
  const was = play('earth', 'stone.spikes', false, { at })
  const now = play('earth', 'stone.spikes', true, { at })
  expect(apart(now[39 + 24].turns, was[39 + 24].turns)).toBeLessThan(0.02)
  expect(snap(now)).toBeLessThan(snap(was) + 8)
}, 60_000)

it('leaves other skills, a stand, a jog, a sprint and the hero at home exactly as they were', () => {
  for (const [what, body, clip, more] of [
    ['a stand', 'earth', '', {}],
    ['Splitstone', 'earth', 'earth.splitstone', {}],
    ['Stone\'s heavy', 'earth', 'earth.fissure', {}],
    ['Ice Spikes', 'water', 'ice.spikes', {}],
    ['a kick', 'fire', 'fire.kick', {}],
    ['a jog', 'earth', '', { run: 4.6 }],
    ['a sprint', 'earth', '', { run: 9.74 }],
    ['the walk at home', 'water', '', { run: 1.6, calm: true }],
  ] as [string, Body, string, Asked][]) {
    const a = play(body, clip, true, more)
    const b = play(body, clip, false, more)
    expect(most(a.map((r, i) => apart(r.turns, b[i].turns))), what).toBe(0)
  }
}, 60_000)

it('adds next to nothing to a tick\'s garbage', () => {
  const h = new TestHero(libs.earth, false)
  h.drive.element = 'earth'
  h.state.foeDist = 2
  const show = { clip: 'stone.spikes', t: 0, serial: 1, lift: 0 }
  let n = 0
  const tick = (): void => {
    const at = n++ % 105
    if (at === 0) show.serial++
    show.t = at / 60
    h.state.bend = at < 98 ? show : null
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
  console.log(`one Mountain Spikes after another: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
}, 60_000)
