// Stone's blow into the ground (src/features/stone-slam-posture), measured on the exported fighters' skeletons and clips with the
// plugin on and off.
import { expect, it } from 'vitest'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin from '../src/features/stone-slam-posture/register.ts'
import { SLAM, soften } from '../src/features/stone-slam-posture/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import { MotionBody } from '../src/game/motion-body.ts'

const BODIES = ['earth', 'fire', 'water', 'air'] as const
type Body = (typeof BODIES)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const DEG = 180 / Math.PI
const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})

interface Tick { head: number; fold: number; fists: [number, number]; ankles: number[]; knee: number; hips: number; turns: number[] }
interface Asked { cast?: string; hz?: number; slope?: number; seconds?: number; run?: number; calm?: boolean; at?: (t: number) => Partial<CaptainState> }
/** A second on their feet, then the blow. */
function play(body: Body, on: boolean, { cast = 'Kata_StompPunch', hz = 60, slope = 0, seconds = 1.8, run = 0, calm = false, at }: Asked = {}): Tick[] {
  const off = put(on)
  try {
    const h = new TestHero(libs.get(body)!, calm)
    h.drive.element = 'earth'
    if (!calm) h.state.foeDist = 2
    const ground = (_x: number, z: number): number => z * slope
    h.state.groundAt = ground
    const rows: Tick[] = []
    for (let i = -hz; i < seconds * hz; i++) {
      h.holder.position.z = run * (i / hz + 1)
      h.holder.position.y = ground(0, h.holder.position.z)
      Object.assign(h.state, { cast: i === 0 ? cast : '', castLead: 0.5, speed: run }, i >= 0 ? at?.(i / hz) : undefined)
      h.drive.wish(0, run ? 1 : 0, run > 6.4)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, 1 / hz)
      h.drive.update(1 / hz, h.state)
      h.holder.updateMatrixWorld(true)
      if (i < 0) continue
      const hips = h.at('pelvis', true)
      const neck = h.at('neck_01', true)
      rows.push({
        head: h.at('Head', true).y,
        fold: Math.atan2(Math.hypot(neck.x - hips.x, neck.z - hips.z), neck.y - hips.y) * DEG,
        fists: [h.at('hand_l', true).y, h.at('hand_r', true).y],
        ankles: [...h.at('foot_l', true).toArray(), ...h.at('foot_r', true).toArray()],
        knee: Math.min(h.at('calf_l', true).y, h.at('calf_r', true).y),
        hips: hips.y,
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
  expect(plugin.id).toBe('stone-slam-posture')
  const { update, write } = MotionBody.prototype
  put(true)()
  expect(MotionBody.prototype.update).toBe(update)
  expect(MotionBody.prototype.write).toBe(write)
})

it('softens without an edge', () => {
  expect(soften(0.3, 0.5, 1)).toBe(0.3)
  expect(soften(0.5001, 0.5, 1)).toBeCloseTo(0.5001, 6)
  for (let x = 0; x < 3; x += 0.01) {
    expect(soften(x + 0.01, 0.5, 1)).toBeGreaterThan(soften(x, 0.5, 1))
    expect(soften(x, 0.5, 1)).toBeLessThan(1)
  }
})

it('adds next to nothing to a tick\'s garbage', () => {
  const h = new TestHero(libs.get('earth')!, false)
  h.drive.element = 'earth'
  h.state.foeDist = 2
  let n = 0
  const tick = (): void => {
    h.state.cast = n++ % 70 === 0 ? 'Kata_StompPunch' : ''
    h.state.castLead = 0.5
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
  for (let i = 0; i < 15_000; i++) tick()
  const was = median()
  const off = put(true)
  for (let i = 0; i < 15_000; i++) tick()
  const now = median()
  off()
  console.log(`one slam after another: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
}, 60_000)

for (const body of BODIES)
  it(`${body}: the fist goes into the ground, the face does not`, () => {
    for (const hz of [60, 30, 120]) {
      const was = play(body, false, { hz })
      const now = play(body, true, { hz })
      const at = `${body}, ${hz} Hz`
      console.log(`${at}: head ${(least(was.map((r) => r.head)) * 100).toFixed(0)} -> ${(least(now.map((r) => r.head)) * 100).toFixed(0)} cm, back ${most(was.map((r) => r.fold)).toFixed(0)} -> ${most(now.map((r) => r.fold)).toFixed(0)} deg, fist ${(least(was.map((r) => r.fists[1])) * 100).toFixed(0)} -> ${(least(now.map((r) => r.fists[1])) * 100).toFixed(0)} cm, snap ${snap(was).toFixed(0)} -> ${snap(now).toFixed(0)} deg`)
      // (the fault this is for: below knee height, folded past level)
      expect(least(was.map((r) => r.head)), `${at}: the clip alone`).toBeLessThan(0.45)
      expect(least(now.map((r) => r.head)), `${at}: the head`).toBeGreaterThan(0.62)
      expect(most(now.map((r) => r.fold)), `${at}: the back`).toBeLessThan(68)
      expect(least(now.map((r) => r.fists[1])), `${at}: the wrist over the stone it holds`).toBeLessThan(0.2)
      expect(least(now.map((r) => r.fists[1])), `${at}: the wrist`).toBeGreaterThan(0.03)
      expect(least(now.map((r) => r.knee)), `${at}: the knee behind`).toBeGreaterThan(0.045)
      now.forEach((r, i) => expect(apart(r.ankles, was[i].ankles), `${at}: the boots, tick ${i}`).toBeLessThan(0.012))
      expect(snap(now), `${at}: no snap that was not there`).toBeLessThan(snap(was) + 8 * (60 / hz))
      // before and after it they stand as ever
      expect(apart(now[0].turns, was[0].turns)).toBe(0)
      expect(apart(now[now.length - 1].turns, was[was.length - 1].turns)).toBeLessThan(1e-6)
    }
  }, 60_000)

it('holds on a slope', () => {
  for (const slope of [0.15, -0.15]) {
    const was = play('earth', false, { slope })
    const now = play('earth', true, { slope })
    expect(now.every((r) => r.turns.every(Number.isFinite))).toBe(true)
    expect(least(now.map((r) => r.head))).toBeGreaterThan(0.55)
    now.forEach((r, i) => expect(apart(r.ankles, was[i].ankles)).toBeLessThan(0.012))
  }
}, 60_000)

it('lets go quickly when a blow lands on them in the middle of it', () => {
  const at = (t: number): Partial<CaptainState> => (t >= 0.6 ? { staggers: 1, hits: 1, hitSide: 'front', hitWeight: 1.2, staggered: t < 1.2, stunned: t < 1.2, staggerLen: 0.6 } as Partial<CaptainState> : {})
  const was = play('earth', false, { at })
  const now = play('earth', true, { at })
  expect(apart(now[36 + 24].turns, was[36 + 24].turns)).toBeLessThan(0.02)
  expect(snap(now)).toBeLessThan(snap(was) + 8)
}, 60_000)

it('leaves every other blow, a stand, a jog, a sprint and the hero at home exactly as they were', () => {
  for (const [what, more] of Object.entries<Asked>({
    'a stand': { cast: '' },
    'a palm': { cast: 'Kata_Cannon' },
    'a boulder': { cast: 'Kata_LiftThrow' },
    'a kick': { cast: 'Kata_FrontKick' },
    'a jog': { cast: '', run: 4.6 },
    'a sprint': { cast: '', run: 9.74 },
    'the walk at home': { cast: '', run: 1.6, calm: true },
  })) {
    const a = play('earth', true, more)
    const b = play('earth', false, more)
    expect(most(a.map((r, i) => apart(r.turns, b[i].turns))), what).toBe(0)
  }
}, 60_000)

it('is the clip that is meant', () => {
  expect(libs.get('earth')!.get(SLAM.role).clip.duration).toBeGreaterThan(1)
})
