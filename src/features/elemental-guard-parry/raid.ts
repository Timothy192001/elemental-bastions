// The raid on the walkable city ("Defend"), read from its own public state. The hero's guard there is `combat-siege`'s
// (K, or its button, out on the gate road): it takes most of a blade's blow, or in time all of it and staggers the raider.
// Here that is only seen, from what the blow cost and who reels; nothing of the raid is written or wrapped.
import { type FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { RAID as RULES, type Raider } from '../../bases/integration/city-defense/raid.ts'
import type { FeatureContext } from '../types.ts'
import type { Show } from './show.ts'
import { COUNTER, RAID, raidMet, type Grade } from './rules.ts'

/** The raid that is being fought, or null. */
export const raidOf = (ctx: FeatureContext): CityDefense | null => {
  const raid = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
  return raid?.group.parent ? raid : null
}

/** More raiders than this are never on the road at once (45 in the last wave, and the fallen). */
const SLOTS = 256

interface Open { who: Raider | null; most: number; hp: number }

export class RaidGuards {
  readonly raid: CityDefense
  private readonly ctx: FeatureContext
  private readonly show: Show
  private readonly mine: FactionId
  /** by the raider's number: whose place it is, and how they stood a frame ago */
  private readonly ids = new Int32Array(SLOTS).fill(-1)
  private readonly stun = new Float32Array(SLOTS)
  private readonly since = new Float32Array(SLOTS)
  private readonly open: readonly Open[] = Array.from({ length: RAID.most }, () => ({ who: null, most: 0, hp: 0 }))
  private readonly at = { x: 0, y: 0, z: 0 }
  private health: number

  constructor(ctx: FeatureContext, raid: CityDefense, faction: FactionId, show: Show) {
    this.ctx = ctx
    this.raid = raid
    this.show = show
    this.mine = faction
    this.health = raid.health
  }

  /** Where the hero is: private to the raid, so if it is gone one day no guard is seen, and nothing breaks. */
  private get hero(): { x: number; y: number; z: number } | null {
    return (this.raid as unknown as { hero?: { x: number; y: number; z: number } | null }).hero ?? null
  }

  update(dt: number): boolean {
    const { raid, show, at, hero } = this
    if (raidOf(this.ctx) !== raid) return false
    show.looks.step(dt)
    const lost = this.health - raid.health
    this.health = raid.health
    if (hero) {
      at.x = hero.x
      at.y = hero.y
      at.z = hero.z
    }
    let blades = 0
    let leap = 0
    let by: Raider | null = null
    let near = Infinity
    for (const r of raid.raid.raiders) {
      const i = r.id % SLOTS
      const known = this.ids[i] === r.id
      const fell = known && r.since < this.since[i]
      const stunned = known ? r.stun - this.stun[i] : 0
      this.ids[i] = r.id
      this.since[i] = r.since
      this.stun[i] = r.stun
      if (!hero || !fell || r.kind !== 'blade' || r.hp <= 0) continue
      const d = Math.hypot(r.x - hero.x, r.z - hero.z)
      if (d > RAID.near) continue
      blades++
      if (stunned > RAID.leap) {
        this.reels(r)
        if (stunned > leap) {
          leap = stunned
          by = r
        }
      }
      if (!leap && d < near) {
        near = d
        by = r
      }
    }
    const grade: Grade | null = blades ? raidMet(lost, RULES.blade.man * blades, leap) : null
    if (grade !== null && by) show.met(this.mine, grade, at, by)
    this.windows()
    return true
  }

  private reels(r: Raider): void {
    let o = this.open[0]
    for (const q of this.open) if (!q.who || q.who === r) o = q
    o.who = r
    o.most = r.stun
    o.hp = r.hp
  }

  private windows(): void {
    for (const o of this.open) {
      const r = o.who
      if (!r) continue
      const took = o.hp - r.hp
      o.hp = r.hp
      if (took > COUNTER.raidBlow) this.show.counter(this.mine, r, this.at)
      if (took > COUNTER.raidBlow || r.hp <= 0 || r.stun <= 0) o.who = null
      else this.show.looks.ring(this.mine, r, r.stun / o.most)
    }
  }
}
