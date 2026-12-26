// The Duel's side of it: a sign under a foe as it draws back, and the opponent's footwork (one against one only). A practice
// partner is shown the same way, but fights as it was set to: the footwork leaves it alone.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'
import type { TellKind } from '../../game/tells.ts'
import { Footwork, type Walker } from './footwork.ts'
import { DUEL_SIGN } from './rhythm.ts'
import type { Signs } from './signs.ts'

export interface Field { units(): readonly Walker[]; foe(a: ElementId, b: ElementId): boolean }

export class DuelRhythm {
  readonly feet = new Footwork()
  /** the running game's fighters */
  field: Field | null = null
  on = false
  /** what it was set to: 'samurai' ...; and whether the opponent is a practice partner */
  skill = 'samurai'
  practice = false
  private readonly signs: Signs
  private readonly heard: (faction: FactionId, f: Walker) => void
  private quiet = 0
  private time = 0
  /** when each foe last showed something */
  private readonly last = new Map<number, number>()

  constructor(signs: Signs, heard: (faction: FactionId, f: Walker) => void) {
    this.signs = signs
    this.heard = heard
  }

  begin(skill: string, practice: boolean): void {
    this.end()
    this.on = true
    this.skill = skill
    this.practice = practice
  }

  end(): void {
    this.on = false
    this.feet.clear()
    this.last.clear()
    this.signs.clear()
    this.quiet = this.time = 0
  }

  /** The game has lit a glint on fighter `id`: a blow of this kind lands in `hitIn` seconds. */
  told(id: number, kind: TellKind, element: ElementId, hitIn: number): void {
    if (!this.on || !this.field || kind === 'feint') return
    const f = this.find(id)
    if (!f || f.role === 'player' || !f.alive) return
    const player = this.player()
    if (player && !this.field.foe(f.faction, player.faction)) return
    const since = this.time - (this.last.get(id) ?? -9)
    this.last.set(id, this.time)
    // (the quick blows inside a chain have the glint alone)
    if (kind === 'light' ? since < DUEL_SIGN.fresh || hitIn < DUEL_SIGN.least : kind === 'heavy' && since < DUEL_SIGN.fresh && hitIn < 0.4 && !this.signs.has(id)) return
    const faction = toFaction(element)
    this.signs.show(id, faction, faction, Math.min(DUEL_SIGN.most, hitIn), DUEL_SIGN.radius, DUEL_SIGN.half[faction], kind === 'unblockable')
    this.signs.aim(id, f.x, f.z, f.yaw)
    if (this.quiet > 0) return
    this.quiet = DUEL_SIGN.every
    this.heard(faction, f)
  }

  feint(id: number): void {
    if (this.on) this.signs.end(id, true)
  }

  private find(id: number): Walker | null {
    for (const f of this.field!.units()) if (f.id === id) return f
    return null
  }

  private player(): Walker | null {
    for (const f of this.field!.units()) if (f.role === 'player') return f
    return null
  }

  /** The end of a tick of the game's. */
  step(dt: number): void {
    if (!this.on || !this.field) return
    this.time += dt
    this.quiet = Math.max(0, this.quiet - dt)
    this.signs.step(dt)
    let me: Walker | null = null
    let foe: Walker | null = null
    let foes = 0
    for (const f of this.field.units()) {
      if (f.role === 'player') me = f
      else if (f.alive) {
        foes++
        foe = f
        this.signs.aim(f.id, f.x, f.z, f.yaw)
        if (f.stunT > 0 || f.downT >= 0) this.signs.end(f.id, true)
      } else this.signs.end(f.id, true)
    }
    if (this.practice || foes !== 1 || !me || !foe) return
    this.feet.step(foe, me, this.skill, dt)
  }
}
