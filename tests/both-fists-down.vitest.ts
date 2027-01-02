// The Seismic Slam and the landing of a Ground Pound (src/features/both-fists-down), measured on the exported fighters' skeletons
// with the plugin on and off.
import { afterEach, expect, it } from 'vitest'
import plugin from '../src/features/both-fists-down/register.ts'
import { BLOWS, kneeling, soften } from '../src/features/both-fists-down/rules.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { framePose, type PoseClip } from '../src/game/motion-clip.ts'
import { makeJoints, makePose, placeJoints } from '../src/game/motion-pose.ts'
import { BONE, FINGER_START, type RigRest } from '../src/game/motion-rig.ts'
import { POUND_CLIP } from '../src/game/pound-pose.ts'
import { SLAM_CLIP } from '../src/game/seismic-slam-move.ts'

const DEG = 180 / Math.PI
const NAMES = ['earth', 'fire', 'water', 'air'] as const
type Name = (typeof NAMES)[number]
const libs = Object.fromEntries(NAMES.map((n) => [n, fighter(n)])) as Record<Name, ReturnType<typeof fighter>>
let off: (() => void) | null = null
const put = (on: boolean): void => {
  off?.()
  off = on ? (plugin.mount!({} as FeatureContext) as () => void) : null
}
afterEach(() => put(false))

/** One tick of a body with this library: that is when the plugin meets it. */
const meet = (name: Name): void => new TestHero(libs[name], false).frame(0)
const most = (a: number[]): number => a.reduce((x, y) => Math.max(x, y), -Infinity)
const least = (a: number[]): number => a.reduce((x, y) => Math.min(x, y), Infinity)
const apart = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let far = 0
  for (let i = 0; i < a.length; i++) far = Math.max(far, Math.abs(a[i] - b[i]))
  return far
}
/** the sharpest turn of any bone between two poses (degrees) */
const turn = (a: ArrayLike<number>, b: ArrayLike<number>, bones = a.length / 4): number => {
  let far = 0
  for (let i = 0; i < bones * 4; i += 4) {
    const dot = Math.abs(a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3])
    far = Math.max(far, 2 * Math.acos(Math.min(1, dot)) * DEG)
  }
  return far
}

interface Frame { hips: number; fold: number; head: number; wrists: number[]; knee: number; foot: number[]; toes: number[]; rot: Float32Array }
const frames = (c: PoseClip, rest: RigRest): Frame[] => Array.from({ length: c.frames }, (_, f) => {
  const j = placeJoints(makeJoints(), framePose(makePose(), c, f), rest)
  const at = (b: number): number[] => [...j.pos.slice(b * 3, b * 3 + 3)]
  const [h, n] = [at(BONE.pelvis), at(BONE.neck)]
  return {
    hips: h[1],
    fold: Math.atan2(Math.hypot(n[0] - h[0], n[2] - h[2]), n[1] - h[1]) * DEG,
    head: at(BONE.head)[1],
    wrists: [at(BONE.handL)[1], at(BONE.handR)[1]],
    knee: at(BONE.calfR)[1],
    foot: [...at(BONE.footL), ...at(BONE.ballL)],
    toes: at(BONE.ballR),
    rot: framePose(makePose(), c, f).rot.slice(),
  }
})

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('both-fists-down')
  const { update } = MotionBody.prototype
  const was = libs.earth.named(SLAM_CLIP)!.clip
  put(true)
  meet('earth')
  expect(libs.earth.named(SLAM_CLIP)!.clip).not.toBe(was)
  put(false)
  expect(MotionBody.prototype.update).toBe(update)
  expect(libs.earth.named(SLAM_CLIP)!.clip).toBe(was)
})

it('has no edges in its numbers', () => {
  expect(soften(0.3, 0.5, 1)).toBe(0.3)
  for (let x = 0; x < 3; x += 0.01) {
    expect(soften(x + 0.01, 0.5, 1)).toBeGreaterThan(soften(x, 0.5, 1))
    expect(soften(x, 0.5, 1)).toBeLessThan(1)
  }
  for (const { kneel } of Object.values(BLOWS)) for (let t = 0; t < 2; t += 1 / 240) {
    expect(Math.abs(kneeling(t + 1 / 240, kneel) - kneeling(t, kneel))).toBeLessThan(0.06)
  }
  expect(Object.keys(BLOWS).sort()).toEqual([POUND_CLIP, SLAM_CLIP].sort())
})

for (const name of NAMES) it(`${name}: a knee goes down, the back and the face stay up, the fists still land`, () => {
  const lib = libs[name]
  const k = lib.rest.leg / 0.86
  for (const clip of [SLAM_CLIP, POUND_CLIP]) {
    const m = lib.named(clip)!
    expect(m.from).toBe('made')
    const was = frames(m.clip, lib.rest)
    const { feet: before, strike } = m
    put(true)
    meet(name)
    const now = frames(m.clip, lib.rest)
    put(false)
    const what = `${name} ${clip}`
    expect(now.length).toBe(was.length)
    expect([m.strike, m.feet]).toEqual([strike, before])
    // on the ground: while the clip holds it
    const { kneel } = BLOWS[clip]
    const held = now.map((r, f) => ({ r, w: was[f], t: f / 30 })).filter(({ t }) => t >= Math.max(kneel[1], 2 / 30) && t <= kneel[2])
    expect(held.length).toBeGreaterThan(12)
    const cm = (x: number): string => (x * 100).toFixed(0)
    console.log(`${what}: head ${cm(least(was.map((r) => r.head)))} -> ${cm(least(now.map((r) => r.head)))} cm, back ${most(was.map((r) => r.fold)).toFixed(0)} -> ${most(now.map((r) => r.fold)).toFixed(0)} deg, wrists ${cm(most(held.map(({ w }) => most(w.wrists))))} -> ${cm(most(held.map(({ r }) => most(r.wrists))))} cm, knee ${cm(least(now.map((r) => r.knee)))} cm`)
    expect(least(was.map((r) => r.head)) / k, `${what}: the clip alone`).toBeLessThan(0.57)
    expect(least(now.map((r) => r.head)) / k, `${what}: the head`).toBeGreaterThan(0.62)
    expect(most(now.map((r) => r.fold)), `${what}: the back`).toBeLessThan(63.5)
    for (const { r, w } of held) {
      expect(r.knee, `${what}: the knee is on the ground`).toBeLessThan(0.09)
      expect(r.knee, `${what}: ... not in it`).toBeGreaterThan(0)
      expect(most(r.wrists), `${what}: the fists`).toBeLessThan(most(w.wrists) + 0.055)
      expect(least(r.wrists), `${what}: not in the ground`).toBeGreaterThan(0.1)
      expect(Math.abs(r.toes[1] - lib.rest.ball), `${what}: the back boot stands on its toes`).toBeLessThan(0.02)
    }
    expect(most(held.map(({ r }) => most(r.wrists))), `${what}: the fists stay down`).toBeLessThan(0.28)
    now.forEach((r, f) => {
      expect(apart(r.foot, was[f].foot), `${what}: the front boot, frame ${f}`).toBeLessThan(0.012)
      expect(r.toes[1], `${what}: the back boot is not in the ground`).toBeGreaterThan(-0.01)
      expect(r.toes[1], `${what}: ... nor up in the air`).toBeLessThan(0.14)
      expect(r.rot.every(Number.isFinite)).toBe(true)
    })
    // it comes out of the clip's own stand and goes back into it
    const last = now.length - 1
    expect(turn(now[last].rot, was[last].rot)).toBeLessThan(0.05)
    if (clip === SLAM_CLIP) for (let f = 0; f < 14; f++) expect(turn(now[f].rot, was[f].rot)).toBeLessThan(0.05)
    const snap = (rows: Frame[]): number => most(rows.slice(1).map((r, f) => turn(r.rot, rows[f].rot, FINGER_START)))
    console.log(`${what}: sharpest turn in a frame ${snap(was).toFixed(0)} -> ${snap(now).toFixed(0)} deg`)
    expect(snap(now), `${what}: no snap`).toBeLessThan(Math.max(snap(was) + 12, 75))
  }
})

it('leaves an exported clip of that name alone', () => {
  const lib = libs.fire
  const m = lib.named(SLAM_CLIP)!
  const { clip, from } = m
  m.from = 'pack'
  put(true)
  meet('fire')
  expect(m.clip).toBe(clip)
  m.from = from
})

interface Tick { head: number; turns: number[]; feet: number[] }
/** A fighter through one of them on the game's clock. `what` '': they only stand, walk or run. */
function play(name: Name, what: string, on: boolean, hz = 60, run = 0, calm = false): Tick[] {
  put(on)
  const lib = libs[name]
  const h = new TestHero(lib, calm)
  h.drive.element = name
  if (!calm) h.state.foeDist = 2
  const pound = what === POUND_CLIP
  const long = !what || pound ? 1.2 : lib.named(what)?.clip.duration ?? lib.get(what as Parameters<typeof lib.get>[0]).clip.duration
  const rows: Tick[] = []
  for (let i = -Math.round(hz * 0.6); i < (long + 0.8) * hz; i++) {
    const t = i / hz
    // (a dive of a quarter of a second)
    const dive = pound && t >= -0.25 && t < 0
    h.holder.position.set(0, dive ? -t * 8 : 0, run * (t + 1))
    Object.assign(h.state, {
      bend: what && !pound && t >= 0 && t < long ? { clip: what, t, serial: 1, lift: 0 } : null,
      speed: run, pounding: dive, grounded: !dive, vy: dive ? -8 : 0,
    } satisfies Partial<CaptainState>)
    h.drive.wish(0, run ? 1 : 0, run > 6.4)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / hz)
    h.drive.update(1 / hz, h.state)
    h.holder.updateMatrixWorld(true)
    if (i >= 0) rows.push({ head: h.at('Head', true).y, turns: h.turns(), feet: [...h.at('ball_l', true).toArray(), ...h.at('ball_r', true).toArray()] })
  }
  put(false)
  return rows
}

for (const hz of [30, 60, 120]) it(`in a fight at ${hz} Hz both are what the clips say, and end in the same stand`, () => {
  for (const [name, what] of [['earth', SLAM_CLIP], ['earth', POUND_CLIP], ['fire', POUND_CLIP], ['water', POUND_CLIP], ['air', POUND_CLIP]] as const) {
    const was = play(name, what, false, hz)
    const now = play(name, what, true, hz)
    const low = [was, now].map((rows) => least(rows.map((r) => r.head)))
    const snap = [was, now].map((rows) => most(rows.slice(1).map((r, i) => turn(r.turns, rows[i].turns))))
    console.log(`${name} ${what} ${hz} Hz: head ${(low[0] * 100).toFixed(0)} -> ${(low[1] * 100).toFixed(0)} cm, sharpest turn ${snap[0].toFixed(0)} -> ${snap[1].toFixed(0)} deg a tick`)
    expect(low[1]).toBeGreaterThan(low[0] + 0.1)
    expect(low[1]).toBeGreaterThan(0.6)
    expect(snap[1]).toBeLessThan(snap[0] + 12 * (60 / hz))
    expect(turn(now[now.length - 1].turns, was[was.length - 1].turns)).toBeLessThan(0.5)
    now.forEach((r) => expect(Math.min(r.feet[1], r.feet[4])).toBeGreaterThan(-0.03))
  }
}, 60_000)

it('leaves other moves, a stand, a jog, a sprint and the hero at home exactly as they were', () => {
  for (const [name, what, run, calm] of [
    ['earth', '', 0, false], ['earth', 'earth.splitstone', 0, false], ['fire', 'fire.kick', 0, false], ['water', 'ice.nova', 0, false],
    ['earth', '', 4.6, false], ['fire', '', 9.74, false], ['water', '', 1.6, true],
  ] as const) {
    const a = play(name, what, true, 60, run, calm)
    const b = play(name, what, false, 60, run, calm)
    expect(most(a.map((r, i) => apart(r.turns, b[i].turns))), `${name} ${what} ${run}`).toBe(0)
  }
}, 60_000)

it('adds next to nothing to a tick', () => {
  const h = new TestHero(libs.earth, false)
  h.state.foeDist = 2
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 200; i++) h.frame(0)
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 200)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  for (let i = 0; i < 8000; i++) h.frame(0)
  const was = median()
  put(true)
  for (let i = 0; i < 8000; i++) h.frame(0)
  const now = median()
  console.log(`${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(200)
}, 60_000)
