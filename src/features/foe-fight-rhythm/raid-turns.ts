// The raiders' blades on the walkable city's gate road ("Defend"): a blow at the hero is shown before it lands, a few draw
// back at once and the rest wait their turn, and each faction strikes in its own time. The raid has no door for this: its own
// line to whoever is struck (`onMan`) is held on this one raid while the feature is on. What a blow does is not changed.
import type { FactionId } from '../../bases/core/index.ts'
import type { Raider } from '../../bases/integration/city-defense/raid.ts'
import { ofWave, RAID_TURNS, RAIDER_RHYTHM, type RaiderRhythm } from './rhythm.ts'

const HERO_ID = 0
/** `since`: seconds since its last blow, as the raid and whoever draws it read it. */
const LONG = 9

export interface RaidLike { readonly raiders: readonly Raider[]; readonly wave: number }
interface Host { onMan: (id: number, damage: number) => void }
interface Turn { who: Raider | null; t: number; dur: number; damage: number; second: boolean }

export interface TurnTold {
  sign(slot: number, r: Raider, seconds: number, half: number, second: boolean): void
  over(slot: number, landed: boolean): void
}

export class RaidTurns {
  readonly turns: readonly Turn[] = Array.from({ length: 4 }, () => ({ who: null, t: 0, dur: 1, damage: 0, second: false }))
  /** counts, for checks */
  shown = 0
  landed = 0
  missed = 0
  waited = 0
  private off = false
  private readonly raid: RaidLike
  private readonly host: Host | null
  private readonly own: Host['onMan'] | null
  private readonly mine: Host['onMan']
  private readonly rhythm: RaiderRhythm
  private readonly hero: () => { x: number; z: number } | null
  private readonly told: TurnTold

  constructor(raid: RaidLike, faction: FactionId, hero: () => { x: number; z: number } | null, told: TurnTold) {
    this.raid = raid
    this.rhythm = RAIDER_RHYTHM[faction]
    this.hero = hero
    this.told = told
    this.host = (raid as unknown as { host?: Host }).host ?? null
    this.own = this.host?.onMan ?? null
    this.mine = (id, damage) => {
      const r = id === HERO_ID && !this.off ? this.striker() : null
      if (r) this.begin(r, damage)
      else this.own!.call(this.host, id, damage)
    }
    if (this.host && this.own) this.host.onMan = this.mine
  }

  /** Who has just struck at the hero: the raid sets `since` to 0 as it says so. */
  private striker(): Raider | null {
    const h = this.hero()
    if (!h) return null
    let best: Raider | null = null
    let near = RAID_TURNS.reach * RAID_TURNS.reach
    for (const r of this.raid.raiders) {
      if (r.kind !== 'blade' || r.since !== 0 || r.hp <= 0) continue
      const dx = r.x - h.x
      const dz = r.z - h.z
      const d = dx * dx + dz * dz
      if (d < near) {
        near = d
        best = r
      }
    }
    return best
  }

  private begin(r: Raider, damage: number): void {
    r.since = LONG
    const most = ofWave(RAID_TURNS.most, this.raid.wave)
    let busy = 0
    let free = -1
    for (let i = 0; i < this.turns.length; i++) {
      if (this.turns[i].who) busy++
      else if (free < 0) free = i
    }
    if (busy >= most || free < 0) {
      this.waited++
      r.wait = RAID_TURNS.look
      return
    }
    this.show(free, r, damage, false)
  }

  private show(slot: number, r: Raider, damage: number, second: boolean): void {
    const q = this.turns[slot]
    q.who = r
    q.t = 0
    q.dur = Math.max(RAID_TURNS.least, (second ? this.rhythm.again : this.rhythm.wind) * ofWave(RAID_TURNS.shown, this.raid.wave))
    q.damage = damage
    q.second = second
    r.wait = LONG
    this.shown++
    this.told.sign(slot, r, q.dur, this.rhythm.half, second)
  }

  /** The raid's own seconds. */
  step(dt: number): void {
    for (let i = 0; i < this.turns.length; i++) {
      const q = this.turns[i]
      const r = q.who
      if (!r) continue
      if (r.hp <= 0 || r.stun > 0 || r.y > 0) {
        q.who = null
        r.wait = RAID_TURNS.broken
        this.told.over(i, false)
        continue
      }
      q.t += dt
      // it plants its feet, unless it is being thrown: stepping back from it is a way out
      if (r.vx * r.vx + r.vz * r.vz < 12) r.vx = r.vz = 0
      if (q.t < q.dur) continue
      const h = this.hero()
      const dx = h ? h.x - r.x : 99
      const dz = h ? h.z - r.z : 99
      const hit = dx * dx + dz * dz < RAID_TURNS.reach * RAID_TURNS.reach
      q.who = null
      // (now it strikes, for everybody who looks: `since` starts again as the blow lands)
      r.since = 0
      r.wait = this.rhythm.wait + (hit ? 0 : RAID_TURNS.missed)
      this.told.over(i, hit)
      if (hit) {
        this.landed++
        this.own!.call(this.host, HERO_ID, q.damage)
        // (two in one tick: whoever looks for the second must not find the first)
        r.since = 1e-3
      } else this.missed++
      if (this.rhythm.back && r.stun <= 0) {
        const d = Math.sqrt(dx * dx + dz * dz) || 1
        r.vx -= (dx / d) * this.rhythm.back
        r.vz -= (dz / d) * this.rhythm.back
      }
      // (whoever parried the first has stopped the second too)
      if (this.rhythm.again > 0 && !q.second && r.stun <= 0 && r.hp > 0 && h) this.show(i, r, q.damage, true)
    }
  }

  dispose(): void {
    for (let i = 0; i < this.turns.length; i++) {
      const r = this.turns[i].who
      if (!r) continue
      this.turns[i].who = null
      r.wait = RAID_TURNS.look
      this.told.over(i, false)
    }
    // (if somebody holds it after us, ours stays in their chain and only passes on)
    if (this.host && this.own && this.host.onMan === this.mine) this.host.onMan = this.own
    else this.off = true
  }
}
