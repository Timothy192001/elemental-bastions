// Whose skin is shaded: the heroes of the walkable city, its raid, its rooms and visits, met where they are posed
// (`BaseHero.update`), and the player's own fighter on the match field.
import type * as THREE from 'three'
import { ToneShapes, isSkin, skinnedParts } from './bake.ts'
import { SkinLayer } from './shade.ts'

/** Seconds between two looks for skin that is new on a body (gauntlets put on or off). */
export const LOOK = 1

/** One body with its layers. */
export class Body {
  private readonly root: THREE.Object3D
  private readonly shapes: ToneShapes
  private readonly layers = new Map<THREE.Material, SkinLayer>()
  private skins: THREE.Mesh[] = []
  private wait = 0

  constructor(root: THREE.Object3D, shapes: ToneShapes) {
    this.root = root
    this.shapes = shapes
    this.look()
  }

  private look(): void {
    this.wait = LOOK
    const parts = skinnedParts(this.root)
    this.shapes.prepare(parts)
    this.skins = parts.filter((m) => isSkin(m.material.name))
    for (const { material } of this.skins as { material: THREE.Material }[]) {
      const had = this.layers.get(material)
      if (!had || had.lost) this.layers.set(material, new SkinLayer(material))
    }
    this.fit()
  }

  tick(dt: number): void {
    if ((this.wait -= dt) <= 0 || !this.worn()) this.look()
  }

  /** Is the skin last seen still on this body? (The character designer changes the whole body in a match.) */
  private worn(): boolean {
    let o: THREE.Object3D | null = this.skins[0] ?? null
    while (o && o !== this.root) o = o.parent
    return !!o
  }

  /** Right before it is drawn: the game has perhaps gone to another level of detail. */
  fit(): void {
    for (const m of this.skins) {
      const toned = this.shapes.toned(m.geometry)
      if (toned !== m.geometry) m.geometry = toned
    }
  }

  get size(): number {
    return this.layers.size
  }

  off(): void {
    for (const m of this.skins) m.geometry = this.shapes.source(m.geometry)
    for (const l of this.layers.values()) l.off()
    this.layers.clear()
    this.skins = []
  }
}

/** The fighter's body under a place on the field: its root stands exactly where the game says the player is. */
export function bodyAt(scene: THREE.Object3D, x: number, z: number): THREE.Object3D | null {
  let best: THREE.Object3D | null = null
  let near = 0.02
  for (const o of scene.children) {
    const d = Math.hypot(o.position.x - x, o.position.z - z)
    if (d >= near || !hasSkin(o)) continue
    near = d
    best = o
  }
  return best
}

function hasSkin(o: THREE.Object3D): boolean {
  const { material } = o as THREE.Mesh
  if ((o as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(material) && isSkin(material.name)) return true
  for (const c of o.children) if (hasSkin(c)) return true
  return false
}

/** What is needed of a `BaseHero`. */
export interface Figure {
  readonly root: THREE.Object3D
}

export class SkinWearers<H extends Figure> {
  private readonly shapes = new ToneShapes()
  private readonly heroes = new Map<H, Body>()
  /** a body that cannot be shaded is left as it is */
  private readonly failed = new WeakSet<object>()
  private fighter: { root: THREE.Object3D; body: Body } | null = null
  private wait = 0

  /** A hero has just been posed. Never throws: this runs inside the city's own frame. */
  meet(hero: H, dt: number): void {
    if (this.failed.has(hero)) return
    try {
      let body = this.heroes.get(hero)
      if (!body) {
        // (one that stands in no scene is being measured or baked, not looked at)
        if (!hero.root.parent) return
        this.heroes.set(hero, (body = new Body(hero.root, this.shapes)))
      }
      body.tick(dt)
      body.fit()
    } catch (e) {
      console.warn("The hero's skin could not be shaded:", e)
      this.failed.add(hero)
      this.leave(hero)
    }
  }

  leave(hero: H): void {
    this.heroes.get(hero)?.off()
    this.heroes.delete(hero)
  }

  /** Once a frame of a match. `at`: where the player stands. */
  match(scene: THREE.Object3D, at: { x: number; z: number } | null, dt: number): void {
    const f = this.fighter
    // (a body taken off its fighter, or a fighter off the field, is let go of at once)
    if (f && (!at || f.root.parent !== scene)) this.leaveMatch()
    if (this.fighter) return this.fighter.body.tick(dt)
    if (!at || (this.wait -= dt) > 0) return
    const root = bodyAt(scene, at.x, at.z)
    if (!root) {
      this.wait = 0.25
      return
    }
    if (this.failed.has(root)) return
    try {
      this.fighter = { root, body: new Body(root, this.shapes) }
    } catch (e) {
      console.warn("The fighter's skin could not be shaded:", e)
      this.failed.add(root)
    }
  }

  /** The match field is about to be drawn. */
  drawn(): void {
    this.fighter?.body.fit()
  }

  leaveMatch(): void {
    this.fighter?.body.off()
    this.fighter = null
    this.wait = 0
  }

  dispose(): void {
    this.leaveMatch()
    for (const hero of [...this.heroes.keys()]) this.leave(hero)
    this.shapes.dispose()
  }

  /** For checks. */
  info(): { heroes: number; match: boolean; layers: number; shapes: number } {
    let layers = this.fighter?.body.size ?? 0
    for (const b of this.heroes.values()) layers += b.size
    return { heroes: this.heroes.size, match: !!this.fighter, layers, shapes: this.shapes.count }
  }
}
