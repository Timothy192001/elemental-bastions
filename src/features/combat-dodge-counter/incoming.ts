// Whose blows are on their way to the player as a dodge is pressed, and whether they come in. A blow the dodge has carried
// the player clear of never reaches the game's own rules, so it is watched here. Nothing is allocated in a tick.
import type { ElementId } from '../../game/elements.ts'
import { COMBOS } from '../../game/combo.ts'
import { TIMING } from './rules.ts'

/** What is used here of a fighter (`interface Fighter` in game.ts). */
export interface Body {
  id: number
  faction: ElementId
  role: string
  x: number
  z: number
  yaw: number
  alive: boolean
  damage: number
  reach: number
  /** seconds into a blow (-1: none), and which of a chain it is */
  swing: number
  swingStep: number
  stunT: number
  /** clean hits taken so far */
  hitsN: number
}

/** When a lone blow lands (`SWING_HIT` in game.ts); those of a chain have their own. */
const LONE = 0.18
export const landsAt = (b: Body): number => (b.swingStep > 0 ? COMBOS[b.faction][b.swingStep].hitAt : LONE)

interface Watched { body: Body | null; at: number; was: number }
interface Great { id: number; left: number }

export class Incoming {
  private readonly blows: readonly Watched[] = Array.from({ length: 8 }, () => ({ body: null, at: 0, was: 0 }))
  private readonly greats: readonly Great[] = Array.from({ length: 8 }, () => ({ id: -1, left: 0 }))

  /** A heavy or a peril has begun and lands in `left` seconds. */
  told(id: number, left: number): void {
    let to = this.greats[0]
    for (const g of this.greats) {
      if (g.id === id) {
        to = g
        break
      }
      if (g.left < to.left) to = g
    }
    to.id = id
    to.left = left
  }

  /** The player dodges now: who is about to strike them? */
  watch(me: Body, units: readonly Body[], foe: (a: ElementId, b: ElementId) => boolean): void {
    for (const w of this.blows) w.body = null
    let n = 0
    for (const b of units) {
      if (n === this.blows.length) return
      if (b === me || !b.alive || b.stunT > 0 || !foe(b.faction, me.faction)) continue
      const dx = me.x - b.x
      const dz = me.z - b.z
      const d = Math.hypot(dx, dz)
      if (d > TIMING.far || (d > 0.5 && (dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw)) / d < TIMING.facing)) continue
      const w = this.blows[n]
      if (b.swing >= 0 && b.swing < landsAt(b) && d <= b.reach + TIMING.near) {
        w.at = landsAt(b)
        w.was = b.swing
      } else if (this.dueOf(b.id) > 0) w.at = -1
      else continue
      w.body = b
      n++
    }
  }

  private dueOf(id: number): number {
    for (const g of this.greats) if (g.id === id) return g.left
    return 0
  }

  /** The end of a tick: has a watched blow just come down? One broken off or stunned out of is none. */
  step(dt: number): boolean {
    for (const g of this.greats) if (g.left > 0) g.left -= dt
    let down = false
    for (const w of this.blows) {
      const b = w.body
      if (!b) continue
      if (!b.alive || b.stunT > 0) w.body = null
      else if (w.at < 0) {
        if (this.dueOf(b.id) > 0) continue
        w.body = null
        down = true
      } else if (b.swing >= w.at) {
        w.body = null
        down = true
      } else if (b.swing < w.was) w.body = null
      else w.was = b.swing
    }
    return down
  }

  clear(): void {
    for (const w of this.blows) w.body = null
    for (const g of this.greats) {
      g.id = -1
      g.left = 0
    }
  }
}
