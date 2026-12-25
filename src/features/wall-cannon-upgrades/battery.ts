// One raid with the player's own cannons on its walls: the rules (guns.ts) and the looks (looks.ts), put on together and
// taken off together. Fetched with the first raid.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { Arsenal, CannonTier } from '../../bases/city-expansion/cannon-upgrades/cannonRules.ts'
import { TunedGuns } from './guns.ts'
import { TierLooks, type OldGuns } from './looks.ts'

export class RaidBattery {
  readonly defense: CityDefense
  readonly guns: TunedGuns
  readonly looks: TierLooks

  constructor(defense: CityDefense, arsenal: Arsenal) {
    this.defense = defense
    const { walls } = defense
    const old = (walls as unknown as { guns?: OldGuns }).guns
    if (!old?.carriage || !old.barrel || !old.core) throw new Error('the ramparts draw their cannons in another way now')
    this.guns = new TunedGuns(walls.cannons, walls.shots, walls.faction, arsenal)
    try {
      this.looks = new TierLooks(old, walls.cannons.list, walls.faction, (c) => this.guns.tier(c), !!(defense as unknown as { o?: { shadows?: boolean } }).o?.shadows, () => this.guns.settle())
    } catch (e) {
      this.guns.dispose()
      throw e
    }
  }

  info(): { tiers: Record<string, CannonTier>; shown: boolean } {
    return { tiers: Object.fromEntries(this.guns.tiers), shown: this.looks.shown }
  }

  dispose(): void {
    this.looks.dispose()
    this.guns.dispose()
  }
}
