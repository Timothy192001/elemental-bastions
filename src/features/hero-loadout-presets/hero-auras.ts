// Which heroes have their aura on: the one of the walkable city (and of its raid), and the one in the Wardrobe's room. They
// are met where they are posed (register.ts wraps `BaseHero.update`), and the aura stands beside them in their scene.
import type * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { HeroAura } from './aura.ts'
import type { AuraId } from './rules.ts'

/** What is needed of a `BaseHero`. */
export interface Figure {
  readonly root: THREE.Object3D
  readonly look: { readonly faction: FactionId }
}

export interface AuraPort {
  /** Read from the save. */
  aura(f: FactionId): AuraId
  low(): boolean
  calm(): boolean
  /** Is the Wardrobe open? Its hero stands in a room of their own. */
  room(): boolean
}

/** A hero who was not posed for this long (s) may have come back to another save slot. */
export const PAUSE = 0.25

/** The views of the city, by the names `CityWorld` gives their groups. */
function standsInCity(root: THREE.Object3D): boolean {
  let top = root
  while (top.parent) top = top.parent
  for (const o of top.children) if (o.name === 'outpost' || o.name === 'city' || o.name === 'defend') return true
  return false
}

interface Worn {
  aura: HeroAura
  /** seconds since the hero was last posed */
  away: number
  read: number
}

export class HeroAuras<H extends Figure> {
  private readonly port: AuraPort
  private readonly on = new Map<H, Worn>()
  /** counts up when the save has changed */
  private version = 0

  constructor(port: AuraPort) {
    this.port = port
  }

  /** The save has changed. */
  changed(): void {
    this.version++
  }

  tick(dt: number): void {
    for (const w of this.on.values()) w.away += dt
  }

  /** The hero is about to be posed; their place is set. */
  meet(hero: H, dt: number): void {
    const { parent } = hero.root
    let w = this.on.get(hero)
    if (!parent) return
    if (!w) {
      if (!standsInCity(hero.root) && !this.port.room()) return
      this.on.set(hero, (w = { aura: new HeroAura(hero.look.faction), away: 0, read: -1 }))
    }
    if (w.read !== this.version || w.away > PAUSE) {
      w.read = this.version
      w.aura.wear(this.port.aura(hero.look.faction), this.port.low(), this.port.calm())
    }
    w.away = 0
    const { group } = w.aura
    if (group.parent !== parent) parent.add(group)
    group.position.copy(hero.root.position)
    w.aura.update(dt, hero.root.visible)
  }

  leave(hero: H): void {
    this.on.get(hero)?.aura.dispose()
    this.on.delete(hero)
  }

  dispose(): void {
    for (const hero of [...this.on.keys()]) this.leave(hero)
  }

  /** How many heroes have one, for checks. */
  get count(): number {
    return this.on.size
  }
}
