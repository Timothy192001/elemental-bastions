// The wardrobe: stands along the hall's back wall with the clothes on them, weapon racks and the arm guards. `sync` shows
// what is on the hero as missing from its stand. What pressing does is `useStand` in rules.ts.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import type { OwnedGear } from '../../blacksmith/crafting/index.ts'
import { hangGarments, type Garments } from './garments.ts'
import { Piece, placed } from './pieces.ts'
import { standPlaces, type PlacedStand } from './plan.ts'
import { finishesFor, standState, weaponsOf, type HeroWear } from './rules.ts'
import type { Surfaces } from './surfaces.ts'
import { armsStand, clothesStand, weaponRack, weaponShape } from './worked.ts'

const RACK_HEIGHT = 1.35
/** Metres along the plot from which the clothes are seen up close. */
const SEEN_FROM = -1

export class OutfitRack {
  readonly group = new THREE.Group()
  readonly stands: readonly PlacedStand[]
  triangles = 0
  private readonly faction: FactionId
  private readonly material: THREE.Material
  private readonly clothes: readonly PlacedStand[]
  private forms: THREE.InstancedMesh | null = null
  private readonly fittings: THREE.Mesh
  private weapons: THREE.Mesh | null = null
  private hung = ''
  private garments: Garments | null = null
  private shown = ''
  private last: { wear: HeroWear; gear: OwnedGear } | null = null
  private gone = false

  constructor(faction: FactionId, surfaces: Surfaces) {
    this.faction = faction
    this.material = surfaces.arms
    this.group.name = 'outfit-rack'
    this.stands = standPlaces(faction)
    this.clothes = this.stands.filter((s) => s.stand.kind === 'robe' || s.stand.kind === 'armor')
    this.setForms(1.62)
    const p = new Piece()
    for (const s of this.stands) {
      if (s.stand.kind === 'weapon') p.join(weaponRack(), placed(s.x - 0.21, RACK_HEIGHT, s.z, 0, s.yaw))
      if (s.stand.kind === 'arms') p.join(armsStand(), placed(s.x, 0, s.z, 0, s.yaw))
    }
    this.fittings = this.put(p.build(), 'quarters-fittings')
  }

  private put(g: THREE.BufferGeometry, name: string): THREE.Mesh {
    const m = new THREE.Mesh(g, this.material)
    m.name = name
    m.castShadow = m.receiveShadow = true
    this.group.add(m)
    this.triangles += g.getAttribute('position').count / 3
    return m
  }

  private setForms(head: number): void {
    this.forms?.removeFromParent()
    this.forms?.geometry.dispose()
    this.forms?.dispose()
    const g = clothesStand(head)
    if (!this.forms) this.triangles += (g.getAttribute('position').count / 3) * this.clothes.length
    const m = new THREE.InstancedMesh(g, this.material, this.clothes.length)
    this.clothes.forEach((s, i) => m.setMatrixAt(i, placed(s.x, 0, s.z, 0, s.yaw)))
    m.name = 'quarters-stands'
    m.castShadow = m.receiveShadow = true
    m.computeBoundingSphere()
    this.group.add(m)
    this.forms = m
  }

  /** Fetches the fighter's clothes and hangs them up. False when they could not be had. */
  async hang(low: boolean): Promise<boolean> {
    if (this.garments) return true
    const g = await hangGarments(this.faction, this.clothes, low).catch((e: unknown) => {
      console.warn('hero quarters: no clothes on the stands', e)
      return null
    })
    if (!g) return false
    if (this.gone) {
      g.dispose()
      return false
    }
    this.garments = g
    this.triangles += g.triangles
    this.group.add(g.group)
    this.setForms(Math.max(1.6, g.head)) // (Flame wears its hood down)
    this.shown = ''
    if (this.last) this.sync(this.last.wear, this.last.gear)
    return true
  }

  sync(wear: HeroWear, gear: OwnedGear): void {
    this.last = { wear, gear }
    const shown = this.clothes.map((s) => !standState(s.stand, wear, this.faction, gear).worn)
    if (this.garments && shown.join() !== this.shown) {
      this.shown = shown.join()
      this.garments.show(shown)
    }
    this.hangWeapons(wear, gear)
  }

  /** Owned weapons in their finest finish; a carved copy in oak until one is made. */
  private hangWeapons(wear: HeroWear, gear: OwnedGear): void {
    const all = weaponsOf(this.faction).map(({ id }) => (wear.weapon?.id === id ? 'worn' : (finishesFor(gear, id).at(-1) ?? 'oak')))
    if (all.join() === this.hung) return
    this.hung = all.join()
    if (this.weapons) {
      this.triangles -= this.weapons.geometry.getAttribute('position').count / 3
      this.weapons.removeFromParent()
      this.weapons.geometry.dispose()
      this.weapons = null
    }
    const p = new Piece()
    this.stands.filter((s) => s.stand.kind === 'weapon').forEach((s, i) => {
      const how = all[i]
      if (how === 'worn') return
      const g = weaponShape(this.faction, i as 0 | 1, how === 'oak' ? 'forged' : how)
      if (how === 'oak') {
        const [color, plate] = [g.getAttribute('color'), g.getAttribute('aPlate')]
        for (let k = 0; k < color.count; k++) {
          color.setXYZ(k, 0.2, 0.125, 0.065)
          plate.setXYZ(k, 0, 0.74, 0)
        }
      }
      p.join(g, placed(s.x - 0.21 + 0.075, RACK_HEIGHT, s.z, 0, s.yaw))
    })
    if (!p.empty) this.weapons = this.put(p.build(), 'quarters-weapons')
  }

  /** Somebody stands `z` along the plot: the finer clothes are for those in the hall or before it. */
  watch(z: number): void {
    this.garments?.near(z < SEEN_FROM)
  }

  info(): { clothes: number; weapons: string } {
    return { clothes: this.garments ? this.shown.split(',').filter((s) => s === 'true').length : 0, weapons: this.hung }
  }

  dispose(): void {
    this.gone = true
    this.group.removeFromParent()
    this.garments?.dispose()
    this.forms?.geometry.dispose()
    this.forms?.dispose()
    this.fittings.geometry.dispose()
    this.weapons?.geometry.dispose()
  }
}
