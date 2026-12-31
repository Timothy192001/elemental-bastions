// Flight on jets (src/features/flame-flight-poise): the game's own movement rules carry a real fighter's bones, and what is
// measured is what those bones do.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import plugin from '../src/features/flame-flight-poise/register.ts'
import { POISE, swing, wanted } from '../src/features/flame-flight-poise/rules.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'
import { FLIGHT, makeMoveState, stepMove } from '../src/game/move.ts'

const DEG = 180 / Math.PI
let lib: FullLibrary | null = null
let undo: void | (() => void)
afterEach(() => { undo?.(); undo = undefined })
const mount = () => (undo = plugin.mount!({} as FeatureContext))

/** Seconds from the press: Jump is pressed at 0 and held until `drop`, the stick is ahead between `from` and `to`. */
interface Way { from?: number; to?: number; drop?: number; end?: number; kind?: 'jet' | 'glide'; more?: (t: number) => Partial<CaptainState> }

class Flyer {
  readonly hero = new TestHero((lib ??= fighter('fire')), false)
  readonly mv = makeMoveState()

  tick(dt: number, ahead: boolean, jump: boolean, held: boolean, kind: 'jet' | 'glide' = 'jet', more: Partial<CaptainState> = {}): void {
    const { hero, mv } = this
    stepMove(mv, { wantX: 0, wantZ: ahead ? 12 : 0, jump, jumpHeld: held, flight: FLIGHT.fire, dodge: false, faceX: 0, faceZ: 1 } as Parameters<typeof stepMove>[1], dt)
    const { holder, drive, state } = hero
    holder.position.x += mv.vx * dt
    holder.position.z += mv.vz * dt
    holder.position.y = mv.y
    holder.updateMatrixWorld(true)
    Object.assign(state, {
      speed: Math.hypot(mv.vx, mv.vz), grounded: mv.grounded, vy: mv.vy, jumped: mv.jumped, doubleJumped: mv.doubleJumped, flipped: mv.flipped, landed: mv.landed,
      landImpact: mv.landImpact, landKind: mv.landKind, landFall: mv.landFall, crouching: mv.crouchT >= 0, height: mv.y, flying: mv.flying ? kind : '',
    }, more)
    drive.follow(holder.matrixWorld.elements, dt)
    drive.wish(0, ahead ? 1 : 0, false)
    drive.update(dt, state)
    holder.updateMatrixWorld(true)
  }

  /** How a limb hangs in the figure's space, degrees: + ahead. */
  hang(a: string, b: string): number {
    const p = this.hero.at(a, true)
    const q = this.hero.at(b, true)
    return Math.atan2(q.z - p.z, p.y - q.y) * DEG
  }

  look() {
    return {
      v: this.mv.vz, flying: this.mv.flying, y: this.mv.y, trunk: -this.hang('neck_01', 'pelvis'), feet: this.hang('pelvis', 'foot_l') / 2 + this.hang('pelvis', 'foot_r') / 2,
      knees: Math.max(this.hang('calf_l', 'foot_l') - this.hang('thigh_l', 'calf_l'), this.hang('calf_r', 'foot_r') - this.hang('thigh_r', 'calf_r')),
      low: Math.min(this.hero.at('ball_l').y, this.hero.at('ball_r').y),
    }
  }
}

const turned = (a: number[], b: number[]) => {
  let most = 0
  for (let k = 0; k < a.length; k += 4) most = Math.max(most, 2 * Math.acos(Math.min(1, Math.abs(a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2] + a[k + 3] * b[k + 3]))) * DEG)
  return most
}

/** The largest difference in any number of two poses: 0 is the same body, to the last bit. */
const apart = (a: number[], b: number[]) => a.reduce((n, x, i) => Math.max(n, Math.abs(x - b[i])), 0)

function fly(way: Way, dt = 1 / 60) {
  const { from = 0, to = 0, drop = 9, end = 2.3, kind, more } = way
  const f = new Flyer()
  for (let t = 0; t < 1; t += dt) f.tick(dt, false, false, false)
  const at: (ReturnType<Flyer['look']> & { t: number; turns: number[]; jolt: number })[] = []
  let was = f.hero.turns()
  for (let i = 0; i * dt < end; i++) {
    const t = i * dt
    f.tick(dt, t >= from && t < to, i === 0, t < drop, kind, more?.(t))
    const turns = f.hero.turns()
    at.push({ t, ...f.look(), turns, jolt: turned(was, turns) })
    was = turns
  }
  return at
}
type Flight = ReturnType<typeof fly>
const between = (f: Flight, a: number, b: number) => f.filter((x) => x.t >= a && x.t < b)
const mean = (f: Flight, of: 'trunk' | 'feet') => f.reduce((n, x) => n + x[of], 0) / f.length

describe('the rules', () => {
  it('hanging still is 0, the clip at speed is 1; more to pick up speed, back out of it to brake', () => {
    expect([wanted(0, 0), wanted(POISE.cruise, 0), wanted(12, 0)]).toEqual([0, 1, 1])
    expect(wanted(12, POISE.full)).toBeGreaterThan(1)
    expect(wanted(5, -POISE.full)).toBeLessThan(wanted(5, 0) - 0.5)
    expect(wanted(2, -POISE.full)).toBeLessThan(-0.3)
    // drifting backward, or a tremble at rest, is nothing to brake for
    expect(wanted(0, -POISE.full)).toBeCloseTo(0)
  })

  it('swings the same at 30 and 120 frames a second, and never runs off', () => {
    const end = (dt: number) => {
      const n = new Float64Array(2)
      for (let i = 0; i < Math.round(0.4 / dt); i++) swing(n, 0, 1, POISE.body.hz, POISE.body.damp, dt)
      return n[0]
    }
    expect(end(1 / 30)).toBeCloseTo(end(1 / 120), 6)
    const n = new Float64Array(2)
    for (let i = 0; i < 300; i++) {
      swing(n, 0, i % 40 < 20 ? 9 : -9, POISE.legs.hz, POISE.legs.damp, 0.1)
      expect(n[0]).toBeGreaterThanOrEqual(POISE.least)
      expect(n[0]).toBeLessThanOrEqual(POISE.most)
    }
  })
})

describe('on a real fighter', () => {
  it('hangs upright over the jets when they go nowhere, where they lay in the air at 42 degrees', () => {
    const still = (f: Flight) => between(f, 0.7, 2)
    const plain = still(fly({}))
    mount()
    const now = still(fly({}))
    console.info(`hanging still: trunk ${mean(plain, 'trunk').toFixed(0)} -> ${mean(now, 'trunk').toFixed(0)} deg, feet behind the hips ${(-mean(plain, 'feet')).toFixed(0)} -> ${(-mean(now, 'feet')).toFixed(0)} deg`)
    expect(plain.every((x) => x.flying)).toBe(true)
    expect(mean(plain, 'trunk')).toBeGreaterThan(38)
    for (const x of now) {
      expect(Math.abs(x.trunk - 5)).toBeLessThan(4)
      expect(Math.abs(x.feet)).toBeLessThan(12)
      // no knee folds the wrong way
      expect(x.knees).toBeLessThan(0)
    }
  })

  it('at speed is the body it was, to the last bone', () => {
    const way = { from: 0, to: 3, end: 2.1 }
    const plain = between(fly(way), 1.4, 2.1)
    mount()
    const now = between(fly(way), 1.4, 2.1)
    expect(plain[0].v).toBeGreaterThan(11)
    expect(Math.max(...now.map((x, i) => turned(x.turns, plain[i].turns)))).toBeLessThan(0.3)
  })

  it.each([30, 60, 120])('leans in to go and back to brake, at %i frames a second', (fps) => {
    mount()
    const f = fly({ from: 0.75, to: 1.45, end: 2.3 }, 1 / fps)
    const go = Math.max(...between(f, 0.75, 1.45).map((x) => x.trunk))
    const brake = Math.min(...between(f, 1.45, 2.1).map((x) => x.trunk))
    const swung = Math.max(...between(f, 1.45, 2.1).map((x) => x.feet))
    const after = between(f, 2.15, 2.3)
    const rest = mean(after, 'trunk')
    console.info(`${fps} fps: trunk at most ${go.toFixed(0)} going, ${brake.toFixed(0)} braking, ${rest.toFixed(0)} deg after; the feet swing from ${mean(after, 'feet').toFixed(0)} to ${swung.toFixed(0)} deg`)
    expect(go).toBeGreaterThan(42)
    expect(go).toBeLessThan(62)
    expect(brake).toBeLessThan(-3)
    expect(brake).toBeGreaterThan(-28)
    // (further ahead than they hang at rest: feet first)
    expect(swung).toBeGreaterThan(mean(after, 'feet') + 8)
    expect(Math.abs(rest - 5)).toBeLessThan(6)
    expect(f.every((x) => x.knees < 0)).toBe(true)
  })

  it.each([['still', 0, 0], ['at speed', 0, 9], ['as they brake', 0, 0.9]] as const)('lets go of the jets %s and lands without a jolt of its own', (what, from, to) => {
    const way = { from, to, drop: 1, end: 3 }
    const plain = fly(way)
    mount()
    const now = fly(way)
    const jolt = (f: Flight) => Math.max(...f.map((x) => x.jolt))
    const [a, b] = [plain, now].map((f) => f.find((x) => x.t > 1.2 && x.y <= 0)!)
    console.info(`${what}: sharpest turn of a bone in a frame ${jolt(plain).toFixed(0)} -> ${jolt(now).toFixed(0)} deg, sole as the ground is there ${a.low.toFixed(3)} -> ${b.low.toFixed(3)} m`)
    expect(jolt(now)).toBeLessThan(jolt(plain) + 4)
    expect(b.low).toBeGreaterThan(a.low - 0.02)
    // back in the game's own pose, to the last bone
    expect(apart(plain.at(-1)!.turns, now.at(-1)!.turns)).toBe(0)
  })

  it.each([['hanging still', 0], ['at speed', 9]] as const)('a move thrown %s is the move it was, with no jolt on the way into it', (what, to) => {
    // (thrown at 1 s, in the air, and looked at 0.35 s later)
    const way: Way = { from: 0, to, end: 1.9, more: (t) => ({ cast: Math.abs(t - 1) < 0.008 ? 'Kata_Punch' : '', castLead: 0.25 }) }
    const plain = fly(way)
    mount()
    const now = fly(way)
    const jolt = (f: Flight) => Math.max(...between(f, 0.98, 1.9).map((x) => x.jolt))
    const threw = (f: Flight) => Math.max(...between(f, 1, 1.35).map((x) => apart(x.turns, f.find((y) => y.t >= 0.98)!.turns)))
    console.info(`a move thrown ${what}: sharpest turn of a bone ${jolt(plain).toFixed(0)} -> ${jolt(now).toFixed(0)} deg in a frame`)
    expect(threw(plain)).toBeGreaterThan(0.2)
    expect(jolt(now)).toBeLessThan(jolt(plain) + 5)
    const during = between(now, 1.3, 1.36).map((x, i) => apart(x.turns, between(plain, 1.3, 1.36)[i].turns))
    expect(Math.max(...during)).toBe(0)
  })

  it('gives way to a blow, and leaves every other flight, a jump and a run alone', () => {
    const hit = { from: 0, to: 0, end: 1.6, more: (t: number) => (t > 1 ? { stunned: true, hits: 1 } : {}) }
    const same: Way[] = [{ kind: 'glide', from: 0, to: 1 }, { drop: 0.02, from: 0, to: 2, end: 1.5 }]
    const plain = [hit, ...same].map((w) => fly(w))
    mount()
    const now = [hit, ...same].map((w) => fly(w))
    expect(apart(plain[0].at(-1)!.turns, now[0].at(-1)!.turns)).toBe(0)
    for (const k of [1, 2]) for (let i = 0; i < plain[k].length; i++) expect(apart(plain[k][i].turns, now[k][i].turns)).toBe(0)
  })

  it('is gone when it is switched off', () => {
    const plain = fly({ end: 1.2 })
    mount()
    undo?.()
    undo = undefined
    expect(apart(plain.at(-1)!.turns, fly({ end: 1.2 }).at(-1)!.turns)).toBe(0)
  })

  it('makes next to no garbage', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const { process } = globalThis as unknown as { process: { memoryUsage(): { heapUsed: number } } }
    const cost = () => {
      const f = new Flyer()
      for (let i = 0; i < 60; i++) f.tick(1 / 60, false, i === 30, i >= 30)
      const { drive, state } = f.hero
      state.flying = 'jet'
      for (let i = 0; i < 1500; i++) drive.update(1 / 60, state)
      const runs = [0, 1, 2, 3, 4].map(() => {
        gc()
        const from = process.memoryUsage().heapUsed
        for (let i = 0; i < 600; i++) drive.update(1 / 60, state)
        return (process.memoryUsage().heapUsed - from) / 600
      })
      return runs.sort((a, b) => a - b)[2]
    }
    const plain = cost()
    mount()
    const now = cost()
    console.info(`garbage a tick in flight: ${plain.toFixed(0)} -> ${now.toFixed(0)} bytes`)
    expect(now).toBeLessThan(6000)
    expect(now - plain).toBeLessThan(400)
  })
})
