// A siege champion's weak point (pure: no page, no Three): when it lies open, and what a blow of the player's is worth then.
// The champion's own rules (`SiegeBossFight`) are read and struck through what they show to everybody, and not changed.
import type { SiegeBossFight } from '../../bases/city-expansion/faction-siege-bosses/bossAttackPatterns.ts'
import { BOSS } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'

/** Every number. */
export const WEAK = {
  /** s after its slam until it opens: whoever swings blindly into the slam gets nothing */
  opens: 0.15,
  /** a blow in the window counts this much more against its stance, and this much more against its health */
  stagger: 1,
  damage: 0.2,
  /** of its stance, at most this much extra in one window: one opening alone does not break a fresh stance */
  most: 0.5,
  /** the ground ring: from this far outside its body, and how wide (m). Its outer edge is about where fists reach it */
  gap: 0.35,
  wide: 2.1,
  /** s: a blow's flash, the burst as its stance breaks; how fast it shows and goes (1/s) */
  flash: 0.28,
  burst: 0.6,
  ease: 9,
} as const

type Hurt = (this: SiegeBossFight, damage: number) => number
type Look = Pick<SiegeBossFight, 'state' | 't' | 'attack'>

/** 1 as the weak point opens, down to 0 as it closes; 0 outside the window. */
export function windowLeft(f: Look): number {
  if (f.state !== 'recover' || !f.attack || f.t < WEAK.opens) return 0
  return Math.max(0, 1 - (f.t - WEAK.opens) / Math.max(0.1, f.attack.recover - WEAK.opens))
}

/** One champion's weak point. */
export class WeakPoint {
  /** 0..1: how much of it is seen, and how much of its time is left */
  show = 0
  left = 0
  /** its stance is broken: everybody's blows count for more then (its own rules), so it stays lit */
  broken = false
  /** 1 as a blow of the player's lands on it, falling */
  flash = 0
  /** 0..1 of the burst as its stance breaks; 1 is over */
  burst = 1
  /** extra stance taken in this window, and for scripts: blows that found it */
  given = 0
  found = 0
  private inWindow = false

  /** Once a tick, after the champion's own. */
  step(f: SiegeBossFight, dt: number): void {
    const left = windowLeft(f)
    const open = left > 0
    if (open && !this.inWindow) this.given = 0
    this.inWindow = open
    const was = this.broken
    this.broken = f.state === 'broken'
    if (this.broken && !was) this.burst = 0
    this.left = this.broken ? Math.max(0, 1 - f.t / BOSS.poise.broken) : left
    const want = this.left > 0 ? 1 : 0
    this.show += (want - this.show) * Math.min(1, dt * WEAK.ease)
    if (!want && this.show < 0.01) this.show = 0
    this.flash = Math.max(0, this.flash - dt / WEAK.flash)
    this.burst = Math.min(1, this.burst + dt / WEAK.burst)
  }

  /**
   * A blow of the player's. `hurt` is the champion's own; returns what it took in all. In the window the blow wears its
   * stance down twice as fast, and what it takes on top may be what breaks it. While its stance cannot be worn down (for a
   * while after it broke) only the health counts.
   */
  strike(f: SiegeBossFight, hurt: Hurt, damage: number): number {
    if (windowLeft(f) <= 0) return hurt.call(f, damage)
    const before = f.strain
    const took = hurt.call(f, damage)
    if (!(took > 0)) return took
    this.found++
    this.flash = 1
    // (that blow broke it, enraged it or felled it: nothing to add)
    if (f.state !== 'recover') return took
    const more = Math.min(WEAK.most - this.given, Math.max(0, f.strain - before) * WEAK.stagger)
    if (more > 0) {
      this.given += more
      f.strain = Math.min(0.999, f.strain + more)
    }
    return took + hurt.call(f, took * WEAK.damage)
  }

  clear(): void {
    this.show = this.left = this.flash = this.given = 0
    this.burst = 1
    this.broken = this.inWindow = false
  }
}
