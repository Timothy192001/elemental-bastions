// A jump while backing off lands on one boot and steps on (src/features/hop-back-landing): the game's own movement rules carry
// the exported fighters' skeletons, and what is measured is what the boots do.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import footwork from '../src/features/duel-sidestep-footwork/register.ts'
import reversals from '../src/features/fighting-reversals/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin from '../src/features/hop-back-landing/register.ts'
import { HOP, backs } from '../src/features/hop-back-landing/rules.ts'
import second from '../src/features/second-jump/register.ts'
import standing from '../src/features/standing-jump/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { Legs } from '../src/game/motion-legs.ts'
import { makeMoveState, stepMove } from '../src/game/move.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const PACE = { fire: 5.3, water: 5.2, earth: 4.6, air: 6 }
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const WAYS = { back: [0, -1], backRight: [-0.707, -0.707], backLeft: [0.707, -0.707], right: [-1, 0], left: [1, 0], ahead: [0, 1], none: [0, 0] } as const
type Way = keyof typeof WAYS

/** `run` with the feature on or off, beside the others that shape a jump and a step backward: without `standing-jump` the boots
 *  come down elsewhere than in the game. */
function having<T>(on: boolean, run: () => T): T {
  const offs = [footwork, reversals, ...(on ? [plugin] : []), second, standing].map((p) => p.mount!({} as FeatureContext) as () => void)
  try {
    return run()
  } finally {
    offs.reverse().forEach((off) => off())
  }
}

/** A fighter who faces +Z and goes one way, on the game's own movement. */
class Jumper {
  readonly hero: TestHero
  readonly mv = makeMoveState()
  constructor(readonly body: Body, public way: readonly number[], readonly pace = 1) {
    this.hero = new TestHero(libs.get(body)!, false)
    this.hero.drive.element = body
  }
  tick(jump = false, dt = 1 / 60, more: Partial<CaptainState> = {}): void {
    const { hero, mv, way } = this
    const v = PACE[this.body] * this.pace
    stepMove(mv, { wantX: way[0] * v, wantZ: way[1] * v, jump, dodge: false, faceX: 0, faceZ: 1 } as Parameters<typeof stepMove>[1], dt)
    const { holder, drive, state } = hero
    holder.position.x += mv.vx * dt
    holder.position.z += mv.vz * dt
    holder.position.y = mv.y
    holder.updateMatrixWorld(true)
    Object.assign(state, {
      speed: Math.sqrt(mv.vx ** 2 + mv.vz ** 2), grounded: mv.grounded, vy: mv.vy, jumped: mv.jumped, doubleJumped: mv.doubleJumped, flipped: mv.flipped,
      landed: mv.landed, landImpact: mv.landImpact, landKind: mv.landKind, landFall: mv.landFall, crouching: mv.crouchT >= 0, height: mv.y,
    }, more)
    drive.follow(holder.matrixWorld.elements, dt)
    drive.wish(way[0], way[1], false)
    drive.update(dt, state)
    holder.updateMatrixWorld(true)
  }
}

const LEADS = [0, 4, 8, 12, 16, 20, 24, 28]
/** A jump out of eight places of the stride, and the half second after it: how far they go with neither boot on its spot (mean
 *  and worst, m), the sharpest jump of a boot between ticks (m) and the deepest the hips come (m). */
function hop(body: Body, way: Way, on: boolean, { hz = 60, pace = 1, more = {} as Partial<CaptainState>, then = way } = {}) {
  return having(on, () => {
    const k = 60 / hz
    const o = { glide: 0, worst: 0, jolt: 0, low: 9 }
    for (const lead of LEADS) {
      const r = new Jumper(body, WAYS[way], pace)
      let a: number[] = []
      let b: number[] = []
      let was: number[] = []
      let since = -1
      let glide = 0
      for (let i = 0; since < 30 / k; i++) {
        r.tick(i === Math.round((60 + lead) / k), 1 / hz, since >= 0 ? more : {})
        if (r.mv.landed) { since = 0; r.way = WAYS[then] }
        const { hero } = r
        const own = [...hero.at('ball_l', true).toArray(), ...hero.at('ball_r', true).toArray()]
        const now = [hero.at('ball_l'), hero.at('ball_r')].flatMap((v) => [v.x, v.z])
        if (since >= 0) {
          const least = Math.min(...[0, 2].map((s) => Math.hypot(now[s] - was[s], now[s + 1] - was[s + 1])))
          if (least > 0.012 * k) glide += least
          for (const s of [0, 3]) o.jolt = Math.max(o.jolt, Math.hypot(...[0, 1, 2].map((n) => own[s + n] - 2 * a[s + n] + b[s + n])))
          o.low = Math.min(o.low, hero.at('pelvis', true).y)
          since++
        }
        b = a
        a = own
        was = now
      }
      o.glide += glide / LEADS.length
      o.worst = Math.max(o.worst, glide)
    }
    return o
  })
}
const cm = (o: object): string => JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 100)])))

it('is for whoever goes backwards, and fast enough to step on', () => {
  expect(backs({ vx: 0, vz: -5 })).toBe(true)
  expect(backs({ vx: 3.5, vz: -3.5 })).toBe(true)
  for (const [vx, vz] of [[0, 5], [5, 0], [-5, -1], [0, 0], [0, -1]]) expect(backs({ vx, vz })).toBe(false)
  expect(HOP.from).toBeGreaterThan(1)
})

describe.each(BODIES)('%s', (body) => {
  it('lands on a boot, from wherever in the stride they jumped', () => {
    const was = hop(body, 'back', false)
    const now = hop(body, 'back', true)
    const said = `${body}, back: ${cm(was)} -> ${cm(now)}`
    console.info(said)
    expect(now.glide, said).toBeLessThan(was.glide * 0.65)
    expect(now.worst, said).toBeLessThan(was.worst * 0.4)
    expect(now.jolt, said).toBeLessThan(was.jolt * 0.65)
    // (the knees give as they did)
    expect(Math.abs(now.low - was.low), said).toBeLessThan(0.02)
  })

  it('does so slantwise, and at a slower pace', () => {
    for (const [way, pace] of [['backRight', 1], ['backLeft', 1], ['back', 0.6], ['backRight', 0.6]] as const) {
      const was = hop(body, way, false, { pace })
      const now = hop(body, way, true, { pace })
      const said = `${body}, ${way} at ${pace}: ${cm(was)} -> ${cm(now)}`
      console.info(said)
      expect(now.glide, said).toBeLessThan(was.glide * 0.9)
      expect(now.worst, said).toBeLessThan(was.worst * 0.75)
      expect(now.jolt, said).toBeLessThan(Math.max(0.17, was.jolt * 0.9))
    }
  })
})

it.each([30, 120])('holds at %i frames a second', (hz) => {
  const was = hop('fire', 'back', false, { hz })
  const now = hop('fire', 'back', true, { hz })
  const said = `${hz}: ${cm(was)} -> ${cm(now)}`
  console.info(said)
  // (at 30 a boot is seen to stand only from its second frame on)
  expect(now.glide, said).toBeLessThan(was.glide * 0.9)
  expect(now.worst, said).toBeLessThan(was.worst * 0.6)
})

it('gives way to a guard, a blow and a change of mind as before', () => {
  for (const [name, o] of [['guard', { more: { blocking: true } }], ['blow', { more: { staggers: 1, staggered: true, staggerLen: 0.4 } }], ['ahead', { then: 'ahead' }], ['right', { then: 'right' }], ['nothing', { then: 'none' }]] as const) {
    const was = hop('fire', 'back', false, o)
    const now = hop('fire', 'back', true, o)
    const said = `${name}: ${cm(was)} -> ${cm(now)}`
    console.info(said)
    expect(now.jolt, said).toBeLessThan(Math.max(0.27, was.jolt * 1.05))
  }
})

it('leaves everything else as it is, to the last bone', () => {
  const film = (on: boolean, way: readonly number[], jump: number, pace: number, more: Partial<CaptainState>): number[] =>
    having(on, () => {
      const r = new Jumper('fire', way, pace)
      const out: number[] = []
      for (let i = 0; i < 140; i++) {
        r.tick(i === jump, 1 / 60, more)
        out.push(...r.hero.turns(), r.hero.at('pelvis').y)
      }
      return out
    })
  const all: [string, readonly number[], number, number, Partial<CaptainState>?][] = [
    ['stands', [0, 0], -1, 1], ['jumps on the spot', [0, 0], 50, 1], ['walks', WAYS.ahead, -1, 0.3], ['runs', WAYS.ahead, -1, 1], ['sprints', WAYS.ahead, -1, 1.7],
    ['sprints and jumps', WAYS.ahead, 50, 1.7], ['jumps ahead', WAYS.ahead, 50, 1], ['jumps sideways', WAYS.right, 50, 1], ['backs off', WAYS.back, -1, 1], ['the hero at home', WAYS.back, 50, 0.3, { calm: true }],
  ]
  for (const [name, way, jump, pace, more = {}] of all) expect(film(true, way, jump, pace, more), name).toEqual(film(false, way, jump, pace, more))
  // (and the comparison does see a landing that is another one)
  expect(film(true, WAYS.back, 50, 1, {})).not.toEqual(film(false, WAYS.back, 50, 1, {}))
})

it('is taken away again', () => {
  const { update } = MotionBody.prototype
  const legs = Legs.prototype as unknown as { hold: unknown }
  const { hold } = legs
  const off = plugin.mount!({} as FeatureContext) as () => void
  expect(MotionBody.prototype.update).not.toBe(update)
  off()
  expect(MotionBody.prototype.update).toBe(update)
  expect(legs.hold).toBe(hold)
})

it('makes next to no garbage', () => {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  const each = (on: boolean): number =>
    having(on, () => {
      const r = new Jumper('fire', WAYS.back)
      const go = (): void => { for (let i = 0; i < 600; i++) r.tick(i % 75 === 0) }
      go()
      let least = Infinity
      for (let n = 0; n < 5; n++) {
        gc()
        const from = process.memoryUsage().heapUsed
        go()
        least = Math.min(least, (process.memoryUsage().heapUsed - from) / 600)
      }
      return least
    })
  const was = each(false)
  const now = each(true)
  console.info(`bytes a tick, one backward jump after another: ${was.toFixed(0)} -> ${now.toFixed(0)}`)
  expect(now - was).toBeLessThan(400)
  expect(now).toBeLessThan(6000)
})
