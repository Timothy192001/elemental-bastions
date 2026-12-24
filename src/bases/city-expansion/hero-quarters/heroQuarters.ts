// The Hero Quarters as one thing to put in a city: `group` into the scene, `update` once a frame, `attachHero` for the
// hero who walks there. Who owns what (clothes, weapons, trophies, the city's level) stays with the host.
import * as THREE from 'three'
import type { OwnedGear } from '../../blacksmith/crafting/index.ts'
import type { FactionId } from '../../core/index.ts'
import type { BaseHero } from '../../hero/index.ts'
import { nearestInteraction, type BaseCollider, type InteractionPoint } from '../../walker/index.ts'
import { HeroDresser, type ShopWorn } from './heroDress.ts'
import { OutfitRack } from './outfitRackInteract.ts'
import { PLOT, colliders, pointAt, toPlot, useSpots, type Place } from './plan.ts'
import { Plaque } from './plaque.ts'
import { buildQuarters, type QuartersSet } from './quartersBuilder.ts'
import { cityLevel, normalizeRecord, normalizeWear, useStand, type CityLevel, type HeroWear, type TrophyRecord } from './rules.ts'
import { takeSurfaces } from './surfaces.ts'
import { TrophyCourtyard } from './trophyCourtyard.ts'
import { cardAt, labelAt, spotOf, type Quarters } from './words.ts'

/** What the host knows; every part is made safe before use. */
export interface QuartersBook {
  /** The city's level, 1 to 5. */
  level: number
  /** Clothes, armour and carried weapon (`HeroWear`), as this module last wrote it. */
  wear: unknown
  /** What the Blacksmith has made (integration/stage2's `gearOwner(...).gear` has both makers in it). */
  gear: OwnedGear
  /** What trophies are earned with (`TrophyRecord`). */
  record: unknown
  /** What is worn from the shop, under this wardrobe's own looks. */
  shop?: ShopWorn
}

export interface QuartersHost {
  read: () => QuartersBook
  /** The hero changed at a stand. */
  write: (wear: HeroWear) => void
}

export interface HeroQuartersOptions {
  faction: FactionId
  host: QuartersHost
  seed?: number
  /** The plot's middle and which way its gate looks (yaw 0: +z). See `starterSite`. */
  position?: { x: number; y?: number; z: number }
  yaw?: number
  detail?: 'low' | 'high'
  /** Where trophy cards are shown (a positioned element). */
  screen?: HTMLElement
  /** True: also shows the press button and hears E and Enter. Leave it out where a `BaseWalker` does that. */
  ownPrompt?: boolean
}

/** The roof goes and comes back in about this many seconds. */
const ROOF = 0.35

export class HeroQuarters {
  readonly group = new THREE.Group()
  readonly at: Place
  /** Settles when the clothes hang on their stands; false when their files could not be had. */
  readonly ready: Promise<boolean>
  private readonly faction: FactionId
  private readonly host: QuartersHost
  private readonly seed: number
  private readonly low: boolean
  private readonly surfaces
  private readonly rack: OutfitRack
  private readonly plaque: Plaque | null
  private readonly ownPrompt: boolean
  private set: QuartersSet
  private yard: TrophyCourtyard
  private book: Quarters & { shop?: ShopWorn }
  private dresser: HeroDresser | null = null
  private hero: BaseHero | null = null
  private points: InteractionPoint[] = []
  private near: InteractionPoint | null = null
  private open = 0
  private dead = false

  constructor(o: HeroQuartersOptions) {
    this.faction = o.faction
    this.host = o.host
    this.seed = o.seed ?? 1
    this.low = o.detail === 'low'
    this.at = { x: o.position?.x ?? 0, z: o.position?.z ?? 0, yaw: o.yaw ?? 0 }
    this.group.name = `hero-quarters-${o.faction}`
    this.group.position.set(this.at.x, o.position?.y ?? 0, this.at.z)
    this.group.rotation.y = this.at.yaw
    this.surfaces = takeSurfaces(o.faction, this.low ? 256 : 512)
    this.book = this.readBook()
    ;({ set: this.set, yard: this.yard } = this.raise(false))
    this.rack = new OutfitRack(o.faction, this.surfaces.surfaces)
    this.group.add(this.rack.group)
    this.ownPrompt = !!o.ownPrompt && !!o.screen
    this.plaque = o.screen ? new Plaque(o.screen, this.ownPrompt ? this.pressNear : null) : null
    if (this.ownPrompt) addEventListener('keydown', this.onKey)
    this.show()
    this.ready = this.rack.hang(this.low)
  }

  private readBook(): Quarters & { shop?: ShopWorn } {
    const b = this.host.read()
    const { faction } = this
    return { faction, level: cityLevel(b.level), wear: normalizeWear(b.wear, faction, b.gear), gear: b.gear, record: normalizeRecord(b.record), shop: b.shop }
  }

  private raise(rise: boolean): { set: QuartersSet; yard: TrophyCourtyard } {
    const { surfaces } = this.surfaces
    const set = buildQuarters(this.faction, this.book.level, this.seed, surfaces)
    set.setOpen(this.open)
    const yard = new TrophyCourtyard({ faction: this.faction, level: this.book.level, surfaces, low: this.low, rise })
    this.group.add(set.group, yard.group)
    return { set, yard }
  }

  /** Everything that follows the book. */
  private show(): void {
    const { wear, gear, record, shop } = this.book
    this.yard.show(record)
    this.rack.sync(wear, gear)
    this.dresser?.dress(wear, shop)
    this.points = useSpots(this.faction, this.book.level).map((s) => pointAt(s, this.at, labelAt(s, this.book)))
  }

  /**
   * Look at the host's book again: after a siege, a purchase, or when the city grew (the new level's monument then comes up
   * out of the ground). True when the city's level changed: hand the walker the new `colliders()` and `interactionPoints()`.
   */
  refresh(): boolean {
    const was = this.book.level
    this.book = this.readBook()
    const grew = this.book.level !== was
    if (grew) {
      this.set.dispose()
      this.yard.dispose()
      ;({ set: this.set, yard: this.yard } = this.raise(this.book.level > was))
    }
    this.show()
    return grew
  }

  /** Dress this hero from now on, whenever something changes; null lets go of them. */
  attachHero(hero: BaseHero | null): void {
    if (hero === this.hero) return
    this.dresser?.dispose()
    this.hero = hero
    this.dresser = hero ? new HeroDresser(hero, this.faction, this.surfaces.surfaces.arms) : null
    this.dresser?.dress(this.book.wear, this.book.shop)
  }

  get level(): CityLevel {
    return this.book.level
  }
  get wear(): HeroWear {
    return this.book.wear
  }
  get record(): TrophyRecord {
    return this.book.record
  }

  colliders(): BaseCollider[] {
    return colliders(this.faction, this.book.level, this.at)
  }

  /** For the walker. A new list with new words after every `interact` and `refresh`. */
  interactionPoints(): readonly InteractionPoint[] {
    return this.points
  }

  owns(zoneId: string): boolean {
    return !!spotOf(this.faction, this.book.level, zoneId)
  }

  /** The prompt was pressed. True when the hero's looks changed (and were written). */
  interact(zoneId: string): boolean {
    const spot = spotOf(this.faction, this.book.level, zoneId)
    if (!spot || this.dead) return false
    // (something may have been bought or made meanwhile)
    this.refresh()
    if (spot.kind !== 'stand') {
      this.plaque?.say(cardAt(spot, this.book))
      return false
    }
    const { stand } = this.rack.stands[spot.index]
    const wear = useStand(stand, this.book.wear, this.faction, this.book.gear)
    if (wear === this.book.wear) {
      this.plaque?.say({ title: stand.name, lines: [stand.note, labelAt(spot, this.book)] })
      return false
    }
    this.book = { ...this.book, wear }
    this.host.write(wear)
    this.show()
    this.hero?.strike('intro')
    return true
  }

  private readonly pressNear = (): void => {
    if (this.near) this.interact(this.near.zoneId)
  }
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.repeat || (e.code !== 'KeyE' && e.code !== 'Enter') || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test((e.target as HTMLElement)?.tagName ?? '')) return
    this.pressNear()
  }

  /** Once a frame, with where the hero stands in the city. */
  update(dt: number, player?: { x: number; z: number }): void {
    if (this.dead) return
    this.yard.update(dt)
    this.plaque?.update(dt)
    let inside = false
    if (player) {
      const p = toPlot(this.at, player.x, player.z)
      inside = Math.abs(p.x) < PLOT.width / 2 && p.z > -PLOT.depth / 2 && p.z < PLOT.roomFrom
      this.rack.watch(Math.abs(p.x) < PLOT.width / 2 && p.z > -PLOT.depth / 2 ? p.z : Infinity)
      if (this.ownPrompt) {
        const next = nearestInteraction(this.points, player.x, player.z, this.near?.zoneId ?? null)
        if (next !== this.near) {
          this.near = next
          this.plaque?.prompt(next?.label ?? null)
        }
      }
    }
    const to = inside ? 1 : 0
    if (this.open !== to) {
      this.open = to > this.open ? Math.min(1, this.open + dt / ROOF) : Math.max(0, this.open - dt / ROOF)
      this.set.setOpen(this.open)
    }
  }

  info() {
    let calls = 0
    this.group.traverseVisible((o) => {
      if ((o as THREE.Mesh).isMesh) calls++
    })
    return {
      level: this.book.level, calls, roofOpen: this.open,
      triangles: Math.round(this.set.triangles + this.yard.triangles + this.rack.triangles),
      ...this.yard.info(), ...this.rack.info(), hero: this.dresser?.info() ?? null,
    }
  }

  dispose(): void {
    if (this.dead) return
    this.dead = true
    if (this.ownPrompt) removeEventListener('keydown', this.onKey)
    this.attachHero(null)
    this.plaque?.dispose()
    this.rack.dispose()
    this.set.dispose()
    this.yard.dispose()
    this.surfaces.release()
    this.group.removeFromParent()
  }
}

export const createHeroQuarters = (o: HeroQuartersOptions): HeroQuarters => new HeroQuarters(o)
