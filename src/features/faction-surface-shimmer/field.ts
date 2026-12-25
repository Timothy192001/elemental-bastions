// The match field, for as long as the page lives: each map is met as it is built, before its shaders are compiled. The
// pool of cards stays in the scene from the start, so a match never makes a shader for it.
import * as THREE from 'three'
import { BASE_POS } from '../../game/elements.ts'
import { currentMap } from '../../game/maps.ts'
import { HAZARDS, LAGOON, LAGOON_DRY, heightAt } from '../../game/terrain.ts'
import { ShimmerAir } from './air.ts'
import { BUDGET, CALM, fieldKind, type ShimmerQuality } from './looks.ts'
import { fieldSpots, type Field } from './places.ts'
import { Surfaces, shimmerUniforms } from './surfaces.ts'

/** Metres round a city's middle: its plateau. */
const CITY = 50

/** What the map being played has of liquids, paving and heights. */
export function fieldOf(): Field {
  const map = currentMap()
  const cities = !map.arena && !map.fortress && !map.trial
  const { court } = map
  return {
    hazards: HAZARDS,
    moat: { x: LAGOON.x, z: LAGOON.z, r: cities ? LAGOON.r : 0, dry: LAGOON_DRY.r },
    court: !court ? null : court.cities ? (cities ? { ...BASE_POS.earth, r: CITY * 0.8 } : null) : { x: 0, z: 0, r: court.r },
    heights: cities ? { ...BASE_POS.air, r: CITY } : null,
    ground: heightAt,
  }
}

export class FieldShimmer {
  readonly surfaces: Surfaces
  readonly air: ShimmerAir
  private readonly scene: THREE.Scene
  private readonly pace: number
  private readonly calm: number
  /** groups that came empty and are being filled: looked at again with whatever comes next */
  private readonly young = new Set<THREE.Object3D>()
  private stale = true

  constructor(scene: THREE.Scene, o: { lite: boolean; calm: boolean }) {
    this.scene = scene
    this.pace = o.calm ? CALM.pace : 1
    this.calm = o.calm ? CALM.share : 1
    const shared = shimmerUniforms(o.calm ? CALM.swell : 1)
    this.surfaces = new Surfaces(fieldKind, shared, o.lite)
    this.air = new ShimmerAir(scene, shared, BUDGET.high)
    this.surfaces.dress(scene)
    scene.addEventListener('childadded', this.added)
    scene.addEventListener('childremoved', this.removed)
    this.refill()
  }

  private readonly added = ({ child }: { child: THREE.Object3D }): void => {
    for (const o of this.young) this.surfaces.dress(o)
    this.surfaces.dress(child)
    if (child instanceof THREE.Group) this.young.add(child)
    if (child instanceof THREE.Group || child === this.air.mesh) this.stale = true
  }

  private readonly removed = ({ child }: { child: THREE.Object3D }): void => {
    this.young.delete(child)
    this.surfaces.forget(child)
  }

  private map = ''
  private refill(): void {
    this.stale = false
    const map = currentMap()
    if (map.id === this.map) return
    this.map = map.id
    const field = fieldOf()
    const { court } = field
    this.surfaces.uniforms.fsHome.value.set(court?.x ?? 0, court?.z ?? 0, court?.r ?? 1, map.court && !map.court.cities ? 1 : 0)
    this.air.fill(fieldSpots(field, map.id.length, BUDGET.high))
  }

  /** `share` of what the quality pays for. */
  update(dt: number, quality: ShimmerQuality, share: number): void {
    if (this.young.size) {
      for (const o of this.young) this.surfaces.dress(o)
      this.young.clear()
    }
    if (this.stale) this.refill()
    const { fsTime } = this.surfaces.uniforms
    fsTime.value = (fsTime.value + dt * this.pace) % 3600
    this.air.share((BUDGET[quality] / BUDGET.high) * share * this.calm)
    if (!this.air.count) this.air.read()
  }

  dispose(): void {
    this.scene.removeEventListener('childadded', this.added)
    this.scene.removeEventListener('childremoved', this.removed)
    this.young.clear()
    this.surfaces.dispose()
    this.air.dispose()
  }
}
