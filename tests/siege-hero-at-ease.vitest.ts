// The hero of a siege at ease (src/features/siege-hero-at-ease): the rules, and the exported fighters' real skeletons and clips
// through the game's own MotionDrive, measured on the bones.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import { createHeroAtEase } from '../src/features/siege-hero-at-ease/register.ts'
import { REST, Rest, threatened } from '../src/features/siege-hero-at-ease/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { CaptainState } from '../src/game/captain.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'

const DT = 1 / 60
const DEG = 180 / Math.PI
const SIDES = ['fire', 'water', 'earth', 'air'] as const
type Side = (typeof SIDES)[number]
const libs = new Map<string, FullLibrary>()
const libOf = (el: string): FullLibrary => {
  if (!libs.has(el)) libs.set(el, fighter(el))
  return libs.get(el)!
}
let undo: void | (() => void)
const unmount = () => { undo?.(); undo = undefined }
afterEach(unmount)

/** A hero in a siege with one enemy in it, `foe.z` metres ahead of where they began. */
class Siege {
  readonly hero: TestHero
  readonly foe = { side: 'defender', alive: true, x: 0, z: 100 }
  readonly match = { o: { player: 'attacker' }, result: null as object | null, figures: () => [this.foe] }
  readonly plugin = createHeroAtEase()
  readonly ctx: { mode: string; paused: boolean }
  /** the most a joint turned in one tick, and how far a boot slid in all while its sole was on the ground (cm) */
  jerk = 0
  slip = 0
  constructor(el: Side, mode = 'siege', on = true) {
    this.hero = new TestHero(libOf(el), false)
    this.hero.drive.element = el
    const at = this.hero.holder.position
    const ctx = { mode, paused: false, player: () => ({ x: at.x, y: 0, z: at.z, yaw: 0, hp: 1, maxHp: 1 }), hook: () => this.match }
    this.ctx = ctx
    if (on) undo = this.plugin.mount!(ctx as unknown as FeatureContext)
  }
  run(seconds: number, more: Partial<CaptainState> = {}, v = 0): this {
    const { hero } = this
    const { holder, drive, state } = hero
    this.jerk = this.slip = 0
    let was = hero.turns()
    let feet = [hero.at('ball_l'), hero.at('ball_r')]
    const down = feet.map((p) => p.y + 0.004)
    const slid = [0, 0]
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      holder.position.z += v * DT
      holder.updateMatrixWorld(true)
      Object.assign(state, { speed: v, foeDist: Infinity, blocking: false, comboStep: -1 }, more)
      drive.follow(holder.matrixWorld.elements, DT)
      drive.wish(0, v ? 1 : 0, false)
      drive.update(DT, state)
      holder.updateMatrixWorld(true)
      const now = hero.turns()
      for (let k = 0; k < now.length; k += 4) {
        const d = Math.abs(now[k] * was[k] + now[k + 1] * was[k + 1] + now[k + 2] * was[k + 2] + now[k + 3] * was[k + 3])
        this.jerk = Math.max(this.jerk, 2 * Math.acos(Math.min(1, d)) * DEG)
      }
      was = now
      const at = [hero.at('ball_l'), hero.at('ball_r')]
      at.forEach((p, k) => {
        if (p.y < down[k] && feet[k].y < down[k]) slid[k] += Math.hypot(p.x - feet[k].x, p.z - feet[k].z) * 100
      })
      feet = at
    }
    this.slip = Math.max(...slid)
    return this
  }
  /** The hands over the hips, and the hips over the ground (m). */
  get hands(): number {
    return (this.hero.at('hand_l').y + this.hero.at('hand_r').y) / 2 - this.hero.at('pelvis').y
  }
  get hips(): number {
    return this.hero.at('pelvis').y
  }
}

describe('the rules', () => {
  const free = { busy: false, standing: true, near: false }
  const after = (r: Rest, seconds: number, s = free) => { for (let t = 0; t < seconds; t += DT) r.step(DT, s); return r.on }
  it('is at ease as a siege begins, not near an enemy, and not soon after a blow or a run', () => {
    const r = new Rest()
    expect(r.step(DT, free)).toBe(true)
    expect(r.step(DT, { ...free, near: true })).toBe(false)
    expect(r.step(DT, free)).toBe(true)
    r.step(DT, { ...free, busy: true })
    expect(after(r, REST.wary - 0.1)).toBe(false)
    expect(after(r, 0.2)).toBe(true)
    r.step(DT, { ...free, standing: false })
    expect(after(r, REST.still - 0.1)).toBe(false)
    expect(after(r, 0.2)).toBe(true)
  })
  it('fears only the living of the other side', () => {
    const at = { x: 0, z: 0 }
    const f = (side: string, alive: boolean, z: number) => [{ side, alive, x: 0, z }]
    expect(threatened(at, 'attacker', f('defender', true, 20), 24)).toBe(true)
    expect(threatened(at, 'attacker', f('defender', true, 25), 24)).toBe(false)
    expect(threatened(at, 'attacker', f('defender', false, 5), 24)).toBe(false)
    expect(threatened(at, 'attacker', f('attacker', true, 5), 24)).toBe(false)
  })
})

describe('on a real fighter', () => {
  it.each(SIDES)('%s: the hands hang while nobody is near, and are up as an enemy comes', (el) => {
    const plain = new Siege(el, 'siege', false).run(3)
    const s = new Siege(el).run(3)
    const eased = { hands: s.hands, hips: s.hips }
    s.foe.z = 20
    s.run(0.9)
    const alarm = { hands: s.hands, jerk: s.jerk }
    s.foe.z = 100
    s.run(2)
    const settle = { hands: s.hands, jerk: s.jerk, slip: s.slip }
    console.info(`${el}: hands over the hips ${plain.hands.toFixed(2)} -> ${eased.hands.toFixed(2)} m, up again ${alarm.hands.toFixed(2)} m; most a joint turns in a tick: down ${settle.jerk.toFixed(1)}, up ${alarm.jerk.toFixed(1)} degrees; a boot on the ground slides ${settle.slip.toFixed(2)} cm`)
    expect(plain.hands).toBeGreaterThan(0.15)
    expect(eased.hands).toBeLessThan(0.08)
    expect(eased.hips).toBeGreaterThan(plain.hips + 0.02)
    expect(Math.abs(alarm.hands - plain.hands)).toBeLessThan(0.08)
    expect(settle.hands).toBeLessThan(0.08)
    // (the sleeves are set clear of the robe in one tick: 50 degrees, if nobody carries the arms over)
    expect(settle.jerk).toBeLessThan(9)
    expect(alarm.jerk).toBeLessThan(18)
    // (a centimetre in all, over the whole way back to standing)
    expect(settle.slip).toBeLessThan(1)
  })

  it('leaves the run, the guard and a blow what they were', () => {
    const go = (on: boolean) => {
      const s = new Siege('fire', 'siege', on).run(2)
      s.run(1.5, {}, 6)
      const run = Array.from({ length: 50 }, () => s.run(DT, {}, 6).hero.turns())
      const guard = s.run(1.5, { blocking: true }).hands
      unmount()
      return { run, guard }
    }
    const [plain, now] = [go(false), go(true)]
    // (they set off from other boots, so their strides are not in step: the same moment of it is looked for)
    const apart = (a: number[], b: number[]): number => {
      let most = 0
      for (let k = 0; k < a.length; k += 4) most = Math.max(most, 2 * Math.acos(Math.min(1, Math.abs(a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2] + a[k + 3] * b[k + 3]))) * DEG)
      return most
    }
    const most = Math.min(...plain.run.map((a) => apart(a, now.run[25])))
    const tick = apart(now.run[25], now.run[26])
    console.info(`running, no joint is more than ${most.toFixed(2)} degrees from where the same stride has it without it (one tick of it is ${tick.toFixed(1)})`)
    // (the strides are sampled a tick apart: half of one is as near as two can be sure to come)
    expect(most).toBeLessThan(tick / 2)
    expect(Math.abs(now.guard - plain.guard)).toBeLessThan(0.02)
  })

  it('keeps out of every other mode, and gives everything back', () => {
    const plain = new Siege('earth', 'duel', false).run(2).hero.turns()
    expect(new Siege('earth', 'duel').run(2).hero.turns()).toEqual(plain)
    unmount()
    const s = new Siege('earth')
    unmount()
    expect(s.run(2).hero.turns()).toEqual(plain)
  })

  it('stands easy once the siege is decided, whoever is near', () => {
    const s = new Siege('air')
    s.foe.z = 5
    expect(s.run(2).hands).toBeGreaterThan(0.15)
    s.match.result = {}
    expect(s.run(2).hands).toBeLessThan(0.08)
  })

  it('leaves next to no garbage', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const measure = (on: boolean): number => {
      const s = new Siege('fire', 'siege', on).run(8)
      const { drive, state } = s.hero
      const used = () => process.memoryUsage().heapUsed
      let best = Infinity
      for (let k = 0; k < 8; k++) {
        gc()
        const from = used()
        for (let i = 0; i < 300; i++) drive.update(DT, state)
        const by = (used() - from) / 300
        if (by >= 0) best = Math.min(best, by)
      }
      unmount()
      return best
    }
    const [plain, now] = [measure(false), measure(true)]
    console.info(`bytes a tick: ${plain.toFixed(0)} without, ${now.toFixed(0)} with it`)
    expect(now).toBeLessThan(6000)
    expect(now - plain).toBeLessThan(600)
  })
})
