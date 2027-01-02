import { afterEach, describe, expect, it } from 'vitest'
import plugin from '../src/features/broken-balance/register.ts'
import { Break, BROKEN, falling, slumpAt } from '../src/features/broken-balance/rules.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { BALANCE } from '../src/game/balance.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { HURT } from '../src/game/hurt.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'

const libs = new Map<string, FullLibrary>()
const lib = (name: string): FullLibrary => libs.get(name) ?? libs.set(name, fighter(name)).get(name)!
let off: (() => void) | undefined
const on = (): void => { off = plugin.mount!({} as FeatureContext) as () => void }
afterEach(() => {
  off?.()
  off = undefined
})

/** A fighter with the game's own timers of a break: `sinceStagger` starts at minus its length (game.ts, `broken`). */
class Fighter {
  readonly hero: TestHero
  since = Infinity
  stun = 0
  constructor(name: string, readonly dt = 1 / 60) {
    this.hero = new TestHero(lib(name), false)
    this.run(1)
  }
  hit(len: number, breaks: boolean, side: 'front' | 'back' = 'front'): void {
    const s = this.hero.state
    s.staggers++
    s.hitSide = side
    s.staggerLen = len
    this.since = breaks ? -len : 0
    this.stun = len
  }
  run(seconds: number, each?: (t: number) => void, ahead = 0, sprint = false): void {
    const { hero, dt } = this
    for (let i = 1; i <= Math.round(seconds / dt); i++) {
      this.since += dt
      this.stun = Math.max(0, this.stun - dt)
      hero.state.stunned = this.stun > 0
      hero.state.staggered = this.since < hero.state.staggerLen
      hero.frame(ahead, 0, sprint, dt)
      each?.(i * dt)
    }
  }
  /** a blow of the chain; how far ahead of the hips a hand or a boot gets */
  punch(dur = 0.5): number {
    const s = this.hero.state
    let far = 0
    s.comboStep = 0
    s.comboDur = dur
    s.comboT = 0
    this.run(dur, (t) => {
      s.comboT = t
      for (const b of ['hand_l', 'hand_r']) far = Math.max(far, this.hero.at(b, true).z - this.hero.at('pelvis', true).z)
    })
    s.comboStep = -1
    return far
  }
}
/** the higher hand over the hips (m) */
const guard = (h: TestHero): number => Math.max(h.at('hand_l').y, h.at('hand_r').y) - h.at('pelvis').y

describe('when it shows', () => {
  it('knows a break from every other stagger by its length', () => {
    expect(HURT.stagger.maxTime).toBeLessThan(BROKEN.least)
    for (const len of [BALANCE.brokenPlayer, ...Object.values(BALANCE.broken)]) expect(len).toBeGreaterThan(BROKEN.least)
  })
  it('gives way, hangs, and is upright again as the opening closes', () => {
    for (const len of [BALANCE.brokenPlayer, 2.2]) {
      expect(slumpAt(0, len)).toBe(0)
      expect(slumpAt(0.5, len)).toBe(1)
      expect(slumpAt(len - BROKEN.rise - 0.01, len)).toBe(1)
      expect(slumpAt(len - 0.02, len)).toBeLessThan(0.02)
      expect(slumpAt(len, len)).toBe(0)
    }
  })
  it('ends with the stun, also when that is cut short, and not at all for a foe held still for a picture', () => {
    const go = (stun: number): number => {
      const s = Object.assign(makeCaptainState(), { grounded: true, alive: true, downT: -1, dashT: -1 })
      const b = new Break()
      b.tell(1 / 60, s)
      Object.assign(s, { staggers: s.staggers + 1, staggerLen: 1.2, staggered: true })
      let t = 0
      for (; t < 3; t += 1 / 60) {
        s.stunned = t < stun
        b.tell(1 / 60, s)
        if (b.over) break
      }
      return t
    }
    expect(go(1.2)).toBeCloseTo(1.2, 1)
    expect(go(0.5)).toBeCloseTo(0.5, 1)
    expect(go(0)).toBeCloseTo(1.2, 1)
  })
})

it('graph states of a falling body', () => {
  for (const s of ['knockback', 'flung', 'fall', 'kipup']) expect(falling(s)).toBe(true)
  for (const s of ['idle', 'loco', 'play:hit.front', 'hit']) expect(falling(s)).toBe(false)
})

describe.each(['fire', 'water', 'earth', 'air'])('on the real body of %s', (name) => {
  it('hangs with the arms down through the break, and has its guard back after it', () => {
    const before = new Fighter(name)
    before.hit(2.2, true)
    before.run(1 / 60)
    before.hero.drive.body.event({ kind: 'play', role: 'hit.front', seconds: 2.2 }) // (combat/hit-reactions)
    before.run(1.6)
    on()
    const f = new Fighter(name)
    const [up, head] = [guard(f.hero), f.hero.at('Head').y]
    f.hit(2.2, true)
    f.run(0.5)
    f.run(1.2, () => {
      expect(guard(f.hero)).toBeLessThan(0.12)
      expect(f.hero.at('Head').y).toBeLessThan(head - 0.1)
      expect(f.hero.at('Head').y).toBeGreaterThan(0.9)
    })
    // (without the feature a guard is up again while they still cannot act)
    expect(guard(before.hero)).toBeGreaterThan(guard(f.hero) + 0.1)
    f.run(1.2)
    expect(Math.abs(guard(f.hero) - up)).toBeLessThan(0.06)
  })

  it.each([30, 60, 120])('moves no limb by a jump and slides no boot at %i frames a second', (fps) => {
    on()
    const f = new Fighter(name, 1 / fps)
    const bones = ['Head', 'hand_l', 'hand_r', 'pelvis']
    const boots = ['ball_l', 'ball_r']
    const boot = (): number => Math.min(...boots.map((b) => f.hero.at(b).y))
    const floor = boot()
    let was = bones.map((b) => f.hero.at(b))
    let fast = 0
    let low = Infinity
    f.hit(2.2, true)
    f.run(3, (t) => {
      const now = bones.map((b) => f.hero.at(b))
      now.forEach((p, i) => { fast = Math.max(fast, p.distanceTo(was[i]) * fps) })
      was = now
      // (the recoil itself rocks back on to the heels)
      if (t > 0.35) expect(Math.abs(boot() - floor)).toBeLessThan(0.03)
      // (once down they stay down, and do not bob up in the middle of it)
      if (t > 0.5 && t < 1.7) {
        low = Math.min(low, now[0].y)
        expect(now[0].y).toBeLessThan(low + 0.07)
      }
    })
    // (a hand is thrown out and falls: a jab goes at some 10 m/s)
    expect(fast).toBeLessThan(9.5)
    f.hit(2.2, true)
    f.run(1.3)
    // (they step back into their stance, one boot at a time, as without this: the other one stands)
    let slid = 0
    let stood = boots.map((b) => f.hero.at(b))
    f.run(0.9, () => {
      const now = boots.map((b) => f.hero.at(b))
      slid += Math.min(...now.map((p, i) => p.distanceTo(stood[i])))
      stood = now
    })
    expect(slid).toBeLessThan(0.02)
  })

  it('shows the blows of a fighter who can act again', () => {
    const well = new Fighter(name).punch()
    const mute = new Fighter(name)
    mute.hit(1.2, true)
    mute.run(1.3)
    const unseen = mute.punch()
    on()
    const f = new Fighter(name)
    f.hit(1.2, true)
    f.run(1.3)
    const seen = f.punch()
    expect(seen).toBeGreaterThan(well - 0.12)
    expect(seen).toBeGreaterThan(unseen + 0.05)
  })

  it('leaves an ordinary stagger, a walk and a sprint as they are, bone for bone', () => {
    const run = (): number[][] => {
      const f = new Fighter(name)
      const out: number[][] = []
      const note = (): void => { out.push(f.hero.turns()) }
      f.hit(0.9, false)
      f.run(1.2, note)
      f.hit(1.05, false, 'back')
      f.run(1.2, note)
      f.run(1, note, 0.3)
      f.run(1.5, note, 1, true)
      return out
    }
    const was = run()
    on()
    expect(run()).toEqual(was)
  })
})

it('gives way at once to a fall, and to a safety roll', () => {
  on()
  for (const what of ['downT', 'stun'] as const) {
    const f = new Fighter('fire')
    f.hit(1.2, true)
    f.run(0.6)
    const { graph } = f.hero.drive.body
    if (what === 'downT') f.hero.state.downT = 0
    else f.stun = 0
    f.run(0.12)
    const hands = guard(f.hero)
    f.run(1 / 60)
    expect(graph.pose.rot.every(Number.isFinite)).toBe(true)
    expect(Number.isFinite(hands)).toBe(true)
    if (what === 'stun') {
      f.run(0.5)
      expect(guard(f.hero)).toBeGreaterThan(0.1)
    }
  }
})

it('gives everything back', () => {
  const { update, reset } = MotionDrive.prototype
  on()
  expect(MotionDrive.prototype.update).not.toBe(update)
  off!()
  off = undefined
  expect(MotionDrive.prototype.update).toBe(update)
  expect(MotionDrive.prototype.reset).toBe(reset)
})

/** bytes a tick of one break after another, the middle one of nine stretches, once the code is warm */
function garbage(): number {
  const gc = (globalThis as { gc?: () => void }).gc
  const f = new Fighter('fire')
  const once = (): void => {
    f.hit(2.2, true)
    f.run(2.4)
  }
  for (let i = 0; i < 20; i++) once()
  const samples: number[] = []
  for (let n = 0; n < 9; n++) {
    gc?.()
    const from = process.memoryUsage().heapUsed
    once()
    const used = (process.memoryUsage().heapUsed - from) / 144
    if (used > 0) samples.push(used)
  }
  return samples.sort((a, b) => a - b)[samples.length >> 1]
}
it('stays under 6,000 bytes a tick', () => {
  const without = garbage()
  on()
  const now = garbage()
  console.log(`broken-balance: ${now.toFixed(0)} bytes a tick, ${without.toFixed(0)} without it`)
  expect(now).toBeLessThan(6000)
})
