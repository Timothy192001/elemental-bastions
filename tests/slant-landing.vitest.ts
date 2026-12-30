// A fighter who runs on a slant sets each boot down once: measured on the real skeletons and clips, with the plugin on and off.
// The boot used to touch the floor, all but stop, shoot on and only then stand. Where it stands, and all other ways of going,
// stay as they were.
import { expect, it } from 'vitest'
import plugin from '../src/features/slant-landing/register.ts'
import { LANDING, height, reach, slant } from '../src/features/slant-landing/rules.ts'
import sidestep from '../src/features/duel-sidestep-footwork/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { CaptainAnimator } from '../src/game/captain.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'

const BODIES = ['fire', 'water', 'earth', 'air', 'stone'] as const
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
type Way = (t: number) => { deg: number; v: number }
interface Run { skid: number; worst: number; slip: number; sink: number; jolt: number; knee: number; stood: number[]; turns: number[] }

/** As in the game: the sidestep's footwork is on as well, and was mounted first. */
const put = (on: boolean): (() => void) => {
  const off = [sidestep.mount!({} as FeatureContext) as () => void]
  if (on) off.push(plugin.mount!({} as FeatureContext) as () => void)
  return () => off.reverse().forEach((f) => f())
}

/** Six seconds along `way` (degrees to the left of where it faces, m/s); the first two are not counted. */
function run(body: (typeof BODIES)[number], on: boolean, way: Way, { hz = 60, slope = 0, calm = false } = {}): Run {
  const off = put(on)
  try {
    const lib = libs.get(body)!
    const h = new TestHero(lib, calm)
    const dt = 1 / hz
    const ground = (x: number): number => x * slope
    h.state.groundAt = ground
    const { legs } = h.drive.body.graph as FullGraph
    const last = [0, 1].map(() => ({ x: 0, z: 0, slow: false, held: false, skid: 0, k: h.at('calf_l'), move: h.at('calf_l') }))
    let [skid, steps, worst, slip, sink, jolt, knee] = [0, 0, 0, 0, 0, 0, 180]
    const stood: number[] = []
    for (let i = 0; i < 6 * hz; i++) {
      const { deg, v } = way(i * dt)
      const a = (deg * Math.PI) / 180
      const [dx, dz] = [Math.sin(a), Math.cos(a)]
      const p = h.holder.position
      p.x += dx * v * dt
      p.z += dz * v * dt
      p.y = ground(p.x)
      h.state.speed = v
      h.drive.wish(v > 0 ? dx : 0, v > 0 ? dz : 0)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, dt)
      h.drive.update(dt, h.state)
      h.holder.updateMatrixWorld(true)
      for (const s of [0, 1] as const) {
        const l = last[s]
        const side = s ? 'r' : 'l'
        const b = h.at(`ball_${side}`)
        const up = b.y - ground(b.x) - lib.rest.ball
        const on = ((b.x - l.x) * dx + (b.z - l.z) * dz) / dt
        const ahead = (b.x - p.x) * dx + (b.z - p.z) * dz
        const held = legs.stands(s)
        const k = h.at(`calf_${side}`)
        const move = k.clone().sub(l.k)
        // a boot low over the floor, ahead of the body, that had slowed down for its landing and goes on again
        if (up > 0.045 || held) l.slow = false
        else if (ahead > 0.05 && on < v * 0.6) l.slow = true
        if (i > 2 * hz) {
          if (l.slow && ahead > 0.05 && on > v * 0.6) l.skid += on * dt
          if (held && !l.held) {
            steps++
            skid += l.skid
            worst = Math.max(worst, l.skid)
            l.skid = 0
            stood.push(b.x, b.z)
          }
          if (held && l.held) slip = Math.max(slip, Math.hypot(b.x - l.x, b.z - l.z) / dt)
          sink = Math.max(sink, -up)
          jolt = Math.max(jolt, move.distanceTo(l.move) / dt / dt)
          knee = Math.min(knee, (h.at(`thigh_${side}`).sub(k).angleTo(h.at(`foot_${side}`).sub(k)) * 180) / Math.PI)
        }
        Object.assign(l, { x: b.x, z: b.z, held, k, move })
      }
    }
    return { skid: skid / Math.max(1, steps), worst, slip, sink, jolt, knee, stood, turns: h.turns() }
  } finally {
    off()
  }
}
const steady = (deg: number, v: number): Way => () => ({ deg, v })

it('comes in on a slant at a running pace alone', () => {
  expect(plugin.id).toBe('slant-landing')
  const at = (deg: number, v: number): number => slant(v, Math.cos((deg * Math.PI) / 180))
  expect(at(45, 5.2)).toBe(1)
  expect(at(60, 5.2)).toBe(1)
  for (const [deg, v] of [[0, 5.2], [11, 9], [90, 5.2], [180, 5.2], [45, 4.6], [45, 1.6]]) expect(at(deg, v), `${deg} degrees at ${v} m/s`).toBe(0)
})

it('a boot goes down once, and comes back under the body once', () => {
  expect([height(0.2, 0), height(0.2, 1)]).toEqual([0.2, 0])
  expect(reach(0.58, 0.45, 0.9, 0)).toBeCloseTo(0.58)
  expect(reach(0.58, 0.45, 0.9, 1)).toBeCloseTo(0.45)
  // at the end the boot goes back as fast as the body goes on: it is at rest over the floor when it stands
  expect((reach(0.58, 0.45, 0.9, 1) - reach(0.58, 0.45, 0.9, 0.999)) / 0.001).toBeCloseTo(-0.9, 1)
  for (let s = 0.02; s <= 1; s += 0.02) expect(height(0.2, s)).toBeLessThan(height(0.2, s - 0.02))
})

for (const body of BODIES)
  it(`${body}: no boot shoots on over the floor before it stands`, () => {
    for (const v of [5, 5.4, 5.9])
      for (const deg of [-60, -45, -33, 33, 45, 52]) {
        const was = run(body, false, steady(deg, v))
        const now = run(body, true, steady(deg, v))
        const at = `${body} ${deg} degrees at ${v} m/s`
        expect(now.skid, `${at}: how far a boot shoots on (m a step), ${was.skid.toFixed(2)} before`).toBeLessThan(0.1)
        if (Math.abs(deg) < 60) expect(was.skid, `${at}: before`).toBeGreaterThan(0.25)
        expect(now.slip, `${at}: a boot that stands moves (m/s)`).toBeLessThan(was.slip + 0.12)
        expect(now.sink, `${at}: into the floor`).toBeLessThan(was.sink + 0.003)
        expect(now.jolt, `${at}: a knee's jolt`).toBeLessThan(was.jolt * 1.1)
        expect(now.knee, `${at}: how far a knee folds`).toBeGreaterThan(was.knee - 3)
        // (the same steps, as many, in the same places)
        expect(now.stood.length, at).toBe(was.stood.length)
        expect(now.stood.reduce((m, x, i) => Math.max(m, Math.abs(x - was.stood[i])), 0), `${at}: a boot stands elsewhere (m)`).toBeLessThan(0.05)
      }
  }, 60_000)

it('leaves every other way of going, and the hero at home, exactly as it was', () => {
  for (const [deg, v, calm] of [[0, 1.6, true], [0, 5.148, true], [45, 5.2, true], [0, 1.6, false], [0, 3.9, false], [0, 5.4, false], [0, 8.58, false], [10, 9.5, false],
    [45, 1.7, false], [45, 4.6, false], [90, 5.4, false], [-90, 5.4, false], [135, 5.4, false], [180, 5.4, false], [0, 0, false]] as const)
    expect(run('fire', true, steady(deg, v), { calm }).turns, `${deg} degrees at ${v} m/s`).toEqual(run('fire', false, steady(deg, v), { calm }).turns)
})

it('holds when the way changes, on a slope and at 30 frames a second', () => {
  const ways: Record<string, Way> = {
    'left and right of the foe': (t) => ({ deg: Math.floor(t / 0.7) % 2 ? 45 : -45, v: 5.2 }),
    'round and round': (t) => ({ deg: t * 100, v: 5.4 }),
    'go and stop': (t) => ({ deg: 45, v: t % 1.4 < 0.8 ? 5.4 : 0 }),
    'slower and faster': (t) => ({ deg: -45, v: 4.8 + Math.sin(t * 4) }),
  }
  for (const [name, way] of Object.entries(ways))
    for (const more of [{}, { hz: 30 }, { slope: 0.18 }]) {
      const was = run('earth', false, way, more)
      const now = run('earth', true, way, more)
      const at = `${name} ${JSON.stringify(more)}`
      expect(now.turns.every(Number.isFinite), at).toBe(true)
      expect(now.skid, `${at}: ${was.skid.toFixed(3)} before`).toBeLessThanOrEqual(was.skid + 0.02)
      expect(now.sink, `${at}: sink`).toBeLessThan(was.sink + 0.004)
      expect(now.jolt, `${at}: a knee's jolt`).toBeLessThan(Math.max(was.jolt * 1.25, 650))
    }
}, 60_000)

it('adds next to nothing to a tick\'s garbage', () => {
  const h = new TestHero(libs.get('fire')!, false)
  const dt = 1 / 60
  const tick = (): void => {
    h.holder.position.x += 3.8 * dt
    h.holder.position.z += 3.8 * dt
    h.state.speed = 5.4
    h.drive.wish(0.7, 0.7)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, dt)
    h.drive.update(dt, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let n = 0; got.length < 15 && n < 60; n++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 200; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 200)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  const off = [sidestep.mount!({} as FeatureContext) as () => void]
  for (let i = 0; i < 6000; i++) tick()
  const was = median()
  off.push(plugin.mount!({} as FeatureContext) as () => void)
  for (let i = 0; i < 6000; i++) tick()
  const now = median()
  off.reverse().forEach((f) => f())
  console.log(`slanted run: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(500)
}, 60_000)

it('puts back what it wrapped', () => {
  const { update, write } = MotionBody.prototype
  const { groundBoots } = CaptainAnimator.prototype
  const off = plugin.mount!({} as FeatureContext) as () => void
  expect(MotionBody.prototype.update).not.toBe(update)
  off()
  expect(MotionBody.prototype.update).toBe(update)
  expect(MotionBody.prototype.write).toBe(write)
  expect(CaptainAnimator.prototype.groundBoots).toBe(groundBoots)
  expect(LANDING.last).toBeLessThan(0.5)
})
