// Who wears the saved outfit, and when it is read again. Only looks are touched, and only through the wardrobe's own
// `HeroDresser`: dyes under the robe's weave, thread, sash, mantle and crest. Bones, places, sizes and the skin are never
// written here, so stance, proportions, face and boots stay exactly as the city has them.
import type * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { Outfit } from '../../bases/city-expansion/hero-outfit-wardrobe/index.ts'

/** What is needed of a `BaseHero`. */
export interface Figure {
  readonly root: THREE.Object3D
  readonly look: { readonly faction: FactionId }
}

/** What is needed of a `HeroDresser`. */
export interface Dresser {
  /** false: the mantle's file could not be had, the rest is worn */
  apply(outfit: Outfit): Promise<boolean>
  dispose(): void
}

/** The wardrobe, once its code is here. */
export interface Clothes<H extends Figure> {
  saved(faction: FactionId): Outfit
  same(a: Outfit, b: Outfit): boolean
  plain: Readonly<Outfit>
  dresser(hero: H): Dresser
  /** the city's light on what was put on later than the body */
  light(root: THREE.Object3D): void
}

/** The city stands still while the Wardrobe is open: a hero who did not move for this long (s) may have a new outfit. */
export const PAUSE = 0.25

/** The views of the city, by the names `CityWorld` gives their groups. The Wardrobe's own room has none of them. */
export function standsInCity(root: THREE.Object3D): boolean {
  let top = root
  while (top.parent) top = top.parent
  if (top === root) return false
  for (const o of top.children) if (o.name === 'outpost' || o.name === 'city' || o.name === 'defend') return true
  return false
}

/**
 * Remembers what these materials compile from; the answer puts it back. A dresser leaves its shader code on the body when it
 * is disposed of, and a second one on the same body would add it again: that does not compile. The compiled programs go too (`dispose`), or the renderer would find the same one by its
 * key and keep the first dresser's colours; the material lives on and is compiled anew when it is next drawn.
 */
export function tailored(mats: Iterable<THREE.Material>): () => void {
  const own = [...new Set(mats)].map((m) => [m, m.onBeforeCompile, m.customProgramCacheKey] as const)
  return () => {
    for (const [m, compile, key] of own) {
      if (m.onBeforeCompile === compile) continue
      m.onBeforeCompile = compile
      m.customProgramCacheKey = key
      m.needsUpdate = true
      m.dispose()
    }
  }
}

export class Wearer<H extends Figure> {
  clothes: Clothes<H> | null = null
  private hero: H | null = null
  private dresser: Dresser | null = null
  /** what is on, or null when it has to be put on (again) */
  private worn: Outfit | null = null
  private away = 0
  /** a body that cannot be dressed is left as it is */
  private failed: H | null = null

  /** Every frame of the game, whether or not the city moves. */
  tick(dt: number): void {
    this.away += dt
  }

  /** The city's hero is about to be posed. Never throws: this runs inside the city's own frame. */
  meet(hero: H): void {
    const { clothes } = this
    if (!clothes || hero === this.failed) return
    const paused = this.away > PAUSE
    this.away = 0
    if (hero === this.hero && !paused) return
    try {
      if (hero !== this.hero) {
        this.undress()
        this.hero = hero
      }
      this.wear(hero, clothes)
    } catch (e) {
      console.warn('The saved outfit could not be put on:', e)
      this.failed = hero
      this.undress()
    }
  }

  private wear(hero: H, clothes: Clothes<H>): void {
    const next = clothes.saved(hero.look.faction)
    if (this.worn && clothes.same(this.worn, next)) return
    // (as tailored and never otherwise: no shader of the fighter's is touched)
    if (!this.dresser && clothes.same(next, clothes.plain)) {
      this.worn = next
      return
    }
    const dresser = (this.dresser ??= clothes.dresser(hero))
    this.worn = next
    const done = dresser.apply(next)
    // (dyes and crests are on at once, a mantle when its file is here)
    clothes.light(hero.root)
    void done.then((whole) => {
      if (this.dresser !== dresser) return
      clothes.light(hero.root)
      if (!whole && this.worn === next) this.worn = null // tried again after the next pause
    }).catch((e) => console.warn('The saved mantle could not be put on:', e))
  }

  /** Before the hero's own `dispose`. */
  leave(hero: H): void {
    if (hero === this.failed) this.failed = null
    if (hero === this.hero) this.undress()
  }

  /** The robe as tailored, and nobody dressed. */
  undress(): void {
    const { dresser } = this
    this.dresser = this.hero = this.worn = null
    dresser?.dispose()
  }

  info(): { dressed: boolean; outfit: Outfit | null } {
    return { dressed: !!this.dresser, outfit: this.worn }
  }
}
