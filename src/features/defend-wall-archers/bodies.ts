// The wall-archers as they are seen: the garrison's own figures, and over them the hero's body in the city's colours as
// soon as the city's fighter is there (`realistic-ai-characters` does the same for the garrison). The materials are those of
// the garrison, so no shader is made for them; at most three draw calls once they are dressed.
import type * as THREE from 'three'
import { GarrisonVisuals } from '../../bases/city-expansion/wall-defense/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { STARTER_OUTFITS } from '../../bases/hero/index.ts'
import { pickCharacter } from '../../game/motion-cast.ts'
import { forgeBody, forgeStatus } from '../../game/motion-loader.ts'
import { readHero, type Hero } from '../hero-grade-npcs/hero.ts'
import { Muster, type Eye } from '../realistic-ai-characters/muster.ts'
import { Quartermaster } from '../realistic-ai-characters/shapes.ts'
import type { Archer } from './archers.ts'

const ROLES = ['archer'] as const
/** s between two looks for the city's fighter, whom others fetch */
const AGAIN = 1

/** The last city's: kept while one is in it, for the next raid. */
let kept: { faction: FactionId; hero: Hero; store: Quartermaster } | null = null
export const forget = (): void => void (kept = null)

function dressed(faction: FactionId): typeof kept {
  if (kept?.faction === faction) return kept
  const { element } = STARTER_OUTFITS[faction]
  const list = forgeStatus().characters
  const id = pickCharacter(list, element, 'foe') ?? pickCharacter(list, element, 'player')
  const body = id === null ? null : forgeBody(id, element)
  if (!body) return null
  const hero = readHero(body)
  // (a copy to read from: shapes and pictures are every fighter's, materials and bones were its own)
  const mats = new Set<THREE.Material>()
  body.root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isMesh) return
    for (const k of [m.material].flat()) mats.add(k)
    if (m.isSkinnedMesh) m.skeleton.dispose()
  })
  for (const m of mats) m.dispose()
  if (!hero) throw new Error(`${id} cannot be fitted to the archers`)
  return (kept = { faction, hero, store: new Quartermaster(hero, faction) })
}

export class ArcherBodies {
  readonly group: THREE.Group
  private readonly men: GarrisonVisuals
  private readonly faction: FactionId
  private readonly muster: Muster
  private readonly eye: Eye = { x: 0, y: 2, z: 0, dx: 0, dy: 0, dz: 1 }
  private camera: THREE.Camera | null = null
  private wait = 0
  private plain = false

  constructor(faction: FactionId, most: number, quality: 'low' | 'medium' | 'high', shadows: boolean) {
    this.faction = faction
    this.men = new GarrisonVisuals(faction, most)
    this.group = this.men.group
    this.group.name = 'defend-wall-archers'
    const figures = { body: this.men['body'], legs: this.men['legs'], arms: this.men['arms'] }
    this.muster = new Muster({ faction, most, quality, shadows, figures, lie: 6 })
    this.group.add(this.muster.group)
    // whoever draws the city hands us its camera
    figures.body.onBeforeRender = figures.arms.archer.onBeforeRender = (_r, _s, camera) => void (this.camera = camera)
    for (const o of this.muster.group.children) o.onBeforeRender = figures.body.onBeforeRender
    // (made behind the raid's veil: all shapes at once, if the fighter is there)
    this.dress(Infinity)
  }

  get ready(): boolean {
    return this.muster.ready
  }

  private dress(most: number): void {
    if (this.plain || this.muster.ready) return
    try {
      const d = dressed(this.faction)
      if (d) this.muster.clothe(d.hero, this.faction, d.store, ROLES, most)
      else this.wait = AGAIN
    } catch (e) {
      this.plain = true
      console.warn('defend-wall-archers: they keep the plain figures.', e)
    }
  }

  update(men: readonly Archer[], dt: number, time: number): void {
    this.men.update(men, dt, time)
    if (!this.muster.ready && (this.wait -= dt) <= 0) this.dress(1)
    if (!this.muster.ready) return
    const e = this.camera?.matrixWorld.elements
    if (e) {
      const { eye } = this
      eye.x = e[12]
      eye.y = e[13]
      eye.z = e[14]
      eye.dx = -e[8]
      eye.dy = -e[9]
      eye.dz = -e[10]
    }
    this.muster.update(men, dt, time, this.eye)
  }

  dispose(): void {
    this.muster.dispose()
    this.men.dispose()
  }
}
