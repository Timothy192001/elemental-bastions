// A runner stopped by a blow catches themselves on their boots (src/features/hit-mid-run): measured on the exported fighters'
// skeletons and clips, with the plugin on and off.
import { expect, it } from 'vitest'
import plugin from '../src/features/hit-mid-run/register.ts'
import { Catch } from '../src/features/hit-mid-run/catch.ts'
import { CAUGHT, braced, down, ease, give, height, shoved, stepHeight } from '../src/features/hit-mid-run/rules.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CaptainAnimator } from '../src/game/captain.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))

interface Asked { hz?: number; phase?: number; stun?: number; knock?: number; slope?: number; hit?: boolean; act?: number; calm?: boolean }
interface Row { t: number; hips: number; up: number[]; balls: number[][]; ankles: number[][]; own: number[][]; turns: number[]; knees: number[] }

/** A second of running at `speed`, a blow that holds them for `stun` s and shoves them back by `knock` m/s, and off again. */
function run(body: Body, on: boolean, speed: number, { hz = 60, phase = 0, stun = 0.22, knock = 2, slope = 0, hit = true, act = Infinity, calm = false }: Asked = {}): Row[] {
  const lib = libs.get(body)!
  const h = new TestHero(lib, calm)
  h.drive.element = body
  h.state.foeDist = 6
  const ground = (_x: number, z: number): number => z * slope
  h.state.groundAt = ground
  const c = new Catch(h.drive)
  const rows: Row[] = []
  let z = 0
  let v = speed
  let k = 0
  for (let i = -Math.round((1.1 + phase) * hz); i < 0.9 * hz; i++) {
    const t = i / hz
    const held = hit && i >= 0 && t < stun - 1e-6
    if (hit && i === 0) {
      k = -knock
      h.state.hits++
      h.state.hitWeight = 0.7
    }
    v = held ? 0 : Math.min(speed, v + 36 / hz)
    k *= Math.exp(-3.2 / hz)
    z += (v + k) / hz
    h.holder.position.set(0, ground(0, z), z)
    Object.assign(h.state, { speed: v, stunned: held, dodging: t >= act })
    h.drive.wish(0, 1, speed > 6.4)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / hz)
    h.drive.update(1 / hz, h.state)
    h.holder.updateMatrixWorld(true)
    if (on) c.lay(1 / hz, h.state, t < act, held && t < act)
    h.holder.updateMatrixWorld(true)
    if (i < -2) continue
    const at = (n: string): number[] => h.at(n).toArray()
    const balls = [at('ball_l'), at('ball_r')]
    const knees = ['l', 'r'].map((s) => {
      const [a, b, d] = [h.at(`thigh_${s}`, true), h.at(`calf_${s}`, true), h.at(`foot_${s}`, true)]
      // (how far the knee is ahead of the line from hip to ankle)
      const u = (b.y - a.y) / (d.y - a.y || 1)
      return b.z - (a.z + (d.z - a.z) * u)
    })
    rows.push({
      t, hips: h.at('pelvis').y - ground(0, z), up: balls.map((b) => b[1] - ground(b[0], b[2]) - lib.rest.ball), balls, ankles: [at('foot_l'), at('foot_r')],
      own: ['pelvis', 'ball_l', 'ball_r', 'Head'].map((n) => h.at(n, true).toArray()), turns: h.turns(), knees,
    })
  }
  return rows
}
const most = (a: number[]): number => a.reduce((x, y) => Math.max(x, y), -Infinity)
const apart = (a: number[], b: number[]): number => most(a.map((x, i) => Math.abs(x - b[i])))
const inHold = (r: Row[], to = 0.22): Row[] => r.filter((x) => x.t >= -1e-6 && x.t < to)
/** the hardest jolt of a boot from one frame to the next while they are held (m) */
const jolt = (r: Row[]): number => most(r.slice(2).flatMap((x, i) => (x.t > 0.5 || x.t < 0 ? [] : [0, 1].map((k) => Math.sqrt([0, 1, 2].reduce((s, n) => s + (x.balls[k][n] - 2 * r[i + 1].balls[k][n] + r[i].balls[k][n]) ** 2, 0))))))
/** how far both boots go along the ground while they are held (m) */
const slid = (r: Row[], hz: number): number => inHold(r).reduce((s, x) => {
  const was = r[r.indexOf(x) - 1]
  return s + [0, 1].reduce((n, k) => {
    const go = Math.hypot(x.balls[k][0] - was.balls[k][0], x.balls[k][2] - was.balls[k][2])
    return n + (x.up[k] < 0.02 && was.up[k] < 0.02 && go * hz > 0.5 ? go : 0)
  }, 0)
}, 0)
const PHASES = [0, 0.06, 0.12, 0.18, 0.24, 0.3]

it('is one of the features, and gives everything back', () => {
  expect(plugin.id).toBe('hit-mid-run')
  const { groundBoots } = CaptainAnimator.prototype
  const { reset } = MotionDrive.prototype
  const off = plugin.mount!({} as FeatureContext) as () => void
  expect(CaptainAnimator.prototype.groundBoots).toBe(groundBoots)
  plugin.onModeChange!({} as FeatureContext, 'menu')
  expect(CaptainAnimator.prototype.groundBoots).not.toBe(groundBoots)
  expect(MotionDrive.prototype.reset).not.toBe(reset)
  off()
  expect(CaptainAnimator.prototype.groundBoots).toBe(groundBoots)
  expect(MotionDrive.prototype.reset).toBe(reset)
})

it('brings a boot down softly, to where it should be', () => {
  expect(down(1, 0.4, 3, 0)).toBe(1)
  expect(down(1, 0.4, 3, 1)).toBeCloseTo(3, 9)
  expect((down(1, 0.4, 3, 1e-4) - 1) / 1e-4).toBeCloseTo(0.4, 2)
  expect(height(0.5, 0, 0)).toBe(0.5)
  expect(height(0.5, 0.05, 1)).toBeCloseTo(0, 9)
  for (let u = 0; u < 1; u += 0.05) expect(height(0.5, 0, u + 0.05)).toBeLessThan(height(0.5, 0, u))
  expect(height(0, 0.05, 0.5)).toBeCloseTo(0.05, 9)
  expect([ease(-1), ease(0.5), ease(2)]).toEqual([0, 0.5, 1])
  expect(shoved(2, 9)).toBeCloseTo(2 / CAUGHT.drag, 6)
  expect(give(30)).toBe(give(9))
  expect(stepHeight(30)).toBe(CAUGHT.high[2])
  expect([braced(-30), braced(0), braced(30)]).toEqual([-CAUGHT.braced, 0, CAUGHT.braced])
})

// (measured before the bodies below have been through here: after them the same tick makes more, with this or without)
it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.drive.element = 'fire'
  const c = new Catch(h.drive)
  let n = 0
  let on = false
  let caught = 0
  const tick = (): void => {
    // (a blow every second, held for a fifth of it)
    const at = n++ % 60
    const held = at < 13
    const v = held ? 0 : 5.3
    if (!at) h.state.hits++
    h.state.speed = v
    h.state.stunned = held
    h.drive.wish(0, 1, false)
    h.holder.position.z += v / 60
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
    h.holder.updateMatrixWorld(true)
    if (on) c.lay(1 / 60, h.state, true, held)
    if (c.hold > 0) caught++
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
  for (let i = 0; i < 12_000; i++) tick()
  const was = median()
  on = true
  for (let i = 0; i < 12_000; i++) tick()
  const now = median()
  console.log(`hit-mid-run: ${was.toFixed(0)} -> ${now.toFixed(0)} bytes a tick`)
  expect(caught).toBeGreaterThan(3000)
  expect(now).toBeLessThan(6000)
})

for (const body of BODIES) it(`${body}: the hips stay up, the boots come down and stand`, () => {
  for (const hz of [30, 60, 120]) for (const [speed, knock] of [[5.3, 2], [9.8, 5]]) {
    const all = PHASES.map((phase) => ({ was: run(body, false, speed, { hz, phase, knock }), now: run(body, true, speed, { hz, phase, knock }) }))
    const { hip } = libs.get(body)!.rest
    const some = (r: Row[], from: number, to: number, f: (x: Row) => number): number => most(r.filter((x) => x.t >= from - 1e-6 && x.t < to).map(f))
    const deep = (x: Row): number => -Math.min(...x.up)
    for (const { was, now } of all) {
      // held: the hips give a little, a boot is down (or, shoved on, as one takes over from the other, 3 cm from it), none is in the ground
      expect(-some(now, 0, 0.22, (x) => -x.hips)).toBeGreaterThan(0.88 * hip)
      expect(some(now, 0, 0.22, deep)).toBeLessThan(0.012)
      expect(some(now, 0.17, 0.21, (x) => Math.min(...x.up))).toBeLessThan(0.035)
      // off again: no lower, and no deeper in the ground, than the run itself starts
      expect(some(now, 0.22, 0.5, (x) => -x.hips)).toBeLessThan(some(was, 0.22, 0.5, (x) => -x.hips) + 0.005)
      expect(some(now, 0.22, 0.5, deep)).toBeLessThan(Math.max(0.02, some(was, 0.22, 0.5, deep) + 0.003))
      // no knee folds the wrong way
      expect(some(now, 0, 0.4, (x) => Math.max(-x.knees[0], -x.knees[1]))).toBeLessThan(0.01)
    }
    const mean = (f: (r: Row[]) => number, on: boolean): number => all.reduce((s, a) => s + f(on ? a.now : a.was), 0) / all.length
    // both boots together drag much less far, and jolt much less from frame to frame
    expect(mean((r) => slid(r, hz), true)).toBeLessThan((hz === 60 ? 0.6 : 0.75) * mean((r) => slid(r, hz), false))
    expect(mean(jolt, true)).toBeLessThan(0.6 * mean(jolt, false))
    expect(most(all.map((a) => jolt(a.now)))).toBeLessThan(0.65 * most(all.map((a) => jolt(a.was))))
  }
}, 60_000)

it('stands on a slope', () => {
  for (const slope of [-0.15, 0.15]) for (const phase of PHASES) {
    const rows = run('earth', true, 5.3, { slope, phase }).filter((x) => x.t > 0.13 && x.t < 0.21)
    expect(most(rows.flatMap((x) => x.up.map((u) => -u)))).toBeLessThan(0.045)
  }
})

it('lets go at once for a dodge, and is gone after it', () => {
  const off = run('fire', false, 5.3, { act: 0.1 })
  const on = run('fire', true, 5.3, { act: 0.1 })
  off.forEach((r, i) => { if (r.t > 0.1 + CAUGHT.quick + 0.02) expect(apart(r.turns, on[i].turns)).toBeLessThan(1e-6) })
})

it('does not reach for boots left behind by somebody put elsewhere', () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.drive.element = 'fire'
  const c = new Catch(h.drive)
  const tick = (z: number, stunned: boolean): void => {
    h.holder.position.z = z
    Object.assign(h.state, { speed: stunned ? 0 : 5, stunned })
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
    h.holder.updateMatrixWorld(true)
    c.lay(1 / 60, h.state, true, stunned)
  }
  for (let i = 0; i < 60; i++) tick(i / 12, false)
  tick(5, true)
  expect(c.hold).toBe(1)
  tick(25, true)
  expect(c.hold).toBe(0)
})

it('leaves a run without a blow, a blow at a walk, and the end of it as they were', () => {
  for (const body of BODIES) for (const [speed, hit] of [[1.6, false], [1.6, true], [5.3, false], [9.8, false]] as const) {
    const a = run(body, false, speed, { hit })
    const b = run(body, true, speed, { hit })
    a.forEach((r, i) => expect(apart(r.turns, b[i].turns)).toBe(0))
  }
  const a = run('air', false, 5.3)
  const b = run('air', true, 5.3)
  a.forEach((r, i) => { if (r.t < 0 || r.t > 0.22 + CAUGHT.back + 0.04) expect(apart(r.turns, b[i].turns)).toBeLessThan(1e-6) })
})
