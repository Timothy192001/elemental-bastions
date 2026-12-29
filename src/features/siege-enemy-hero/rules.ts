// What the enemy hero of a base siege does, in the words a fighter's body understands (pure: no page, no Three). The siege
// moves them as four numbers (place, blow, wounds, stun); a body wants to know which blow of its element, from which side it
// was struck, and whether it guards. Nothing here changes the fight.
import type { Champion } from '../../bases/integration/stage3/champion.ts'
import { CHAMPION } from '../../bases/integration/stage3/champion.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import { COMBOS } from '../../game/combo.ts'
import type { ElementId } from '../../game/elements.ts'
import { hitWeight } from '../../game/hurt.ts'
import { MOVE } from '../../game/move.ts'
import { hitSide } from '../../game/react.ts'

export type Tier = 'low' | 'medium' | 'high'

/** Nearer to the camera than this (m) they have a fighter's body, past it a crowd soldier's; `keep`: m before it changes back. */
export const NEAR: Readonly<Record<Tier, number>> = { low: 20, medium: 32, high: 42 }
export const KEEP = 4
/** Farther behind the camera than this (m) they are not drawn. */
export const BEHIND = 4

export function hasBody(distance: number, tier: Tier, had: boolean): boolean {
  return distance < NEAR[tier] + (had ? KEEP : 0)
}

/** A blow lasts this long on the siege's clock (champion.ts). */
const SWING = 0.6
/** They fight the player man to man within this (match.ts), and hold their guard up within that (foe-fight-rhythm). */
const DUEL = 11
const GUARD = 10

/**
 * Their attacks on the player, as blows of their element's chain (combo.ts), one list after the other. They look like the
 * ground that is marked: Tide's two sweeps from either side, Stone's slam all round, Flame's three in a row, Gale's one gust.
 */
export const ATTACKS: Readonly<Record<FactionId, readonly (readonly number[])[]>> = {
  tide: [[0, 1], [2, 3]],
  stone: [[4]],
  flame: [[0, 1, 2]],
  gale: [[1], [3]],
}

export const HURT = {
  /** Smaller blows than this share of their health do not show: a dozen soldiers may be at them. */
  least: 0.01,
  /** and no flinch follows another sooner (s) */
  gap: 0.22,
  /** a blow weighs as it would on a duellist with so much health */
  health: 240,
  /** seconds of stun from which they stagger */
  stagger: 0.25,
  /** m/s they throw themselves back with, unhurt, from which it is a leap */
  leap: 4,
  /** how long the flash of a blow lasts (s) */
  flash: 0.14,
} as const

/** The way of fighting `foe-fight-rhythm` gives them, as far as it shows. */
interface Guarding { readonly guards?: boolean }

export class Acting {
  /** seconds since the last blow that showed, and how heavy it was */
  since = 9
  weight = 0
  private hp = NaN
  private kx = 0
  private kz = 0
  private stun = 0
  private swing = -1
  private attack = 0
  private blow = 0
  private step = -1

  /** Seen for the first time, or again after a while: nothing of what came before shows. */
  fresh(): void {
    this.hp = NaN
    this.swing = -1
    this.step = -1
    this.since = 9
  }

  /**
   * One picture later. `hero`: whom they fight, when up. Fills what `s` holds of a fighter; place and ground are the caller's.
   */
  update(s: CaptainState, c: Champion, faction: FactionId, el: ElementId, hero: { readonly x: number; readonly z: number; readonly up: boolean } | null, dt: number): void {
    const dx = hero?.up ? hero.x - c.x : 0
    const dz = hero?.up ? hero.z - c.z : 0
    const d = hero?.up ? Math.sqrt(dx * dx + dz * dz) : Infinity
    const duel = !!c.mind && d < DUEL
    this.since += dt
    s.alive = c.up
    s.grounded = true
    s.speed = c.up ? c.pace : 0
    s.blocking = duel && d < GUARD && c.up && c.stun <= 0 && c.swing < 0 && !!(c.mind as Guarding).guards
    this.wounds(s, c, dx, dz, d)
    this.leaps(s, c, dt)
    this.blows(s, c, faction, el, duel)
    s.foeDist = s.comboStep >= 0 ? Math.min(d, 3) : d
    s.lookYaw = d < 15 ? wrap(Math.atan2(dx, dz) - c.yaw) : 0
    this.hp = c.hp
    this.kx = c.kx
    this.kz = c.kz
    this.stun = c.stun
  }

  private wounds(s: CaptainState, c: Champion, dx: number, dz: number, d: number): void {
    const lost = this.hp - c.hp // (NaN the first time: nothing is told)
    const stunned = c.up && c.stun > this.stun + 0.05 && c.stun >= HURT.stagger
    s.staggered = c.up && c.stun > 0 && s.staggers > 0
    if (!c.up || !(lost > 0)) return
    const px = c.kx - this.kx
    const pz = c.kz - this.kz
    const push = Math.sqrt(px * px + pz * pz)
    // (they are thrown away from where it came from; without a shove it was the player, if they are near)
    const side = push > 0.05 ? hitSide(c.yaw, -px, -pz) : d < 6 ? hitSide(c.yaw, dx, dz) : 'front'
    if (!stunned && (lost < c.maxHp * HURT.least || this.since < HURT.gap)) return
    s.hitSide = side
    s.hitWeight = this.weight = Math.min(1.5, hitWeight(lost, HURT.health, push / 0.4))
    this.since = 0
    if (stunned) {
      s.staggers++
      s.staggerLen = c.stun
      s.staggered = true
    } else if (s.blocking && side === 'front') s.guardHits++
    else s.hits++
  }

  /** Gale springs back once it has struck: a leap, not a slide. */
  private leaps(s: CaptainState, c: Champion, dt: number): void {
    if (s.dashT >= 0 && (s.dashT += dt) > MOVE.dashTime) s.dashT = -1
    if (!c.up || c.hp < this.hp) return
    const back = (this.kx - c.kx) * Math.sin(c.yaw) + (this.kz - c.kz) * Math.cos(c.yaw)
    if (back < HURT.leap) return
    s.dashT = 0
    s.dashBack = true
  }

  private blows(s: CaptainState, c: Champion, faction: FactionId, el: ElementId, duel: boolean): void {
    const now = c.up ? c.swing : -1
    if (now < 0) {
      // (the next attack begins with its first blow)
      if (this.swing >= 0) {
        this.attack++
        this.blow = 0
      }
      this.step = -1
    } else if (this.swing < 0 || now < this.swing - 0.02) {
      if (this.swing >= 0) this.blow++
      const list = ATTACKS[faction][this.attack % ATTACKS[faction].length]
      this.step = duel ? list[this.blow % list.length] : this.attack % COMBOS[el].length
    }
    this.swing = now
    s.comboStep = s.dashT >= 0 ? -1 : this.step
    if (this.step < 0) return
    const { dur, hitAt } = COMBOS[el][this.step]
    s.comboDur = dur
    s.comboT = blowTime(now, dur, hitAt)
  }
}

/** Seconds into a blow of `dur` that lands at `hitAt`, when the siege is `swing` into its own: both land at once. */
export function blowTime(swing: number, dur: number, hitAt: number): number {
  const lands = CHAMPION.hitAt
  if (swing <= lands) return (Math.max(0, swing) / lands) * hitAt
  return Math.min(dur, hitAt + ((swing - lands) / (SWING - lands)) * (dur - hitAt))
}

function wrap(a: number): number {
  return a - Math.PI * 2 * Math.round(a / (Math.PI * 2))
}
