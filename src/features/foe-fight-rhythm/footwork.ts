// The Duel's opponent on its feet, one against one. The game decides when it may attack (`duel-pace.ts`) and how it moves;
// this only says how long after an attack it keeps its distance, and which way round it goes (pure: the fighter's own fields).
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { DUEL_PACE } from '../../game/duel-pace.ts'
import type { ElementId } from '../../game/elements.ts'
import { APART, FOOTING } from './rhythm.ts'

/** What is used here of a fighter (`interface Fighter` in game.ts). */
export interface Walker {
  id: number
  faction: ElementId
  role: string
  x: number
  z: number
  yaw: number
  alive: boolean
  swing: number
  cooldown: number
  period: number
  castFaceT: number
  stunT: number
  downT: number
  chargeCd: number
  strafeSide: number
  strafePickT: number
  slideRoll: number
}

type Skill = keyof typeof DUEL_PACE.rest

export class Footwork {
  /** seconds it still keeps away; for checks */
  apart = 0
  private who: Walker | null = null
  private faction: FactionId = 'stone'
  private rest = 1
  private flank = 0
  private side = 1
  private swing = -1
  private face = 0
  /** the blow or cast under way is the last of its attack */
  private last = false
  /** the wait as the game set it, and as it was left here */
  private own = 0
  private set = -1

  clear(): void {
    this.letGo()
    this.who = null
    this.apart = this.flank = 0
    this.last = false
    this.swing = -1
    this.face = 0
  }

  private letGo(): void {
    const f = this.who
    if (f && this.set >= 0 && f.cooldown <= this.set && f.cooldown > this.own) f.cooldown = Math.max(0, this.own)
    this.set = -1
  }

  /** After a tick of the game's. `foe`: the opponent; `me`: the player. */
  step(foe: Walker, me: Walker, skill: string, dt: number): void {
    if (this.who !== foe) {
      this.clear()
      this.who = foe
      this.faction = toFaction(foe.faction)
      this.rest = DUEL_PACE.rest[(skill in DUEL_PACE.rest ? skill : 'samurai') as Skill] * DUEL_PACE.restOf[foe.faction]
      this.side = foe.id % 2 ? 1 : -1
    }
    const way = FOOTING[this.faction]
    // a chain goes on while its next blow is half a period away; a longer wait means that this was its last
    if (foe.swing >= 0 && (this.swing < 0 || foe.swing < this.swing)) this.last = foe.cooldown > foe.period * 0.5 + 0.02
    if (foe.castFaceT > this.face + 0.1) this.last = true
    this.swing = foe.swing
    this.face = foe.castFaceT
    if (foe.stunT > 0 || foe.downT >= 0 || !foe.alive || !me.alive) {
      this.letGo()
      this.apart = 0
      this.last = false
      return
    }
    if (foe.swing >= 0 || foe.castFaceT > 0) return
    if (this.last) {
      this.last = false
      this.apart = way.apart * this.rest * (1 - DUEL_PACE.jitter)
      this.flank = way.flank
      this.own = foe.cooldown
      this.set = -1
      this.side = this.faction === 'gale' ? behind(foe, me) : -this.side
    }
    if (this.apart > 0 || this.flank > 0) {
      if (this.apart > 0) this.apart -= dt
      else {
        this.flank -= dt
        if (fromBehind(foe, me)) this.flank = 0
      }
      this.own -= dt
      if (this.apart > 0 || this.flank > 0) {
        if (foe.cooldown < APART) this.set = foe.cooldown = APART
        foe.strafeSide = this.faction === 'stone' ? 0 : this.side
        foe.strafePickT = 0.4
        return
      }
      this.letGo()
      // Flame comes back in a rush whenever it has one
      if (this.faction === 'flame' && foe.chargeCd <= 0) foe.slideRoll = 0
    }
  }
}

/** The way round the player that brings it to their back the sooner. */
function behind(foe: Walker, me: Walker): number {
  // (the tangent the game walks: (-uz, ux) times the side, u from the player to the foe)
  const dx = foe.x - me.x
  const dz = foe.z - me.z
  return dz * Math.sin(me.yaw) - dx * Math.cos(me.yaw) >= 0 ? 1 : -1
}

/** More than about 60 degrees off the player's front. */
function fromBehind(foe: Walker, me: Walker): boolean {
  const dx = foe.x - me.x
  const dz = foe.z - me.z
  return dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw) < 0.5 * Math.sqrt(dx * dx + dz * dz)
}
