// What all districts of one faction share: the painted material and each model's geometry, made once and handed out
// until the last district that uses them is gone.
import type * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { HOUSES, arch, colonnade, hall, monument, pavilion, stand, takeUp, type Hand } from './buildings.ts'
import { makeMaterials, type DistrictMaterials } from './material.ts'
import { PROPS } from './props.ts'
import type { ModelId } from './types.ts'

export type DistrictQuality = 'low' | 'high'

/** Side of each painted surface, pixels. */
const PICTURE: Readonly<Record<DistrictQuality, number>> = { low: 256, high: 512 }

const DRAW: Readonly<Record<ModelId, (h: Hand) => void>> = { ...HOUSES, ...PROPS, hall, stand, pavilion, arch, colonnade, monument }

/** One model's geometry, close up or for across the city. */
export function modelGeometry(faction: FactionId, model: ModelId, fine: boolean): THREE.BufferGeometry {
  let seed = 7
  for (const c of model) seed = Math.imul(seed, 31) + c.charCodeAt(0)
  const hand = takeUp(faction, fine, makeRng(seed))
  DRAW[model](hand)
  return hand.s.geometry()
}

export class DistrictKit {
  readonly faction: FactionId
  readonly materials: DistrictMaterials
  private readonly shapes = new Map<string, THREE.BufferGeometry>()
  private readonly users: object[] = []
  private readonly key: string
  private time = 0

  private constructor(faction: FactionId, quality: DistrictQuality, key: string) {
    this.faction = faction
    this.key = key
    this.materials = makeMaterials(faction, PICTURE[quality])
  }

  private static readonly live = new Map<string, DistrictKit>()

  static get count(): number {
    return DistrictKit.live.size
  }

  static take(faction: FactionId, quality: DistrictQuality, user: object): DistrictKit {
    const key = `${faction}-${quality}`
    let kit = DistrictKit.live.get(key)
    if (!kit) DistrictKit.live.set(key, (kit = new DistrictKit(faction, quality, key)))
    kit.users.push(user)
    return kit
  }

  give(user: object): void {
    const i = this.users.indexOf(user)
    if (i < 0) return
    this.users.splice(i, 1)
    if (this.users.length) return
    for (const g of this.shapes.values()) g.dispose()
    this.shapes.clear()
    this.materials.dispose()
    DistrictKit.live.delete(this.key)
  }

  shape(model: ModelId, fine: boolean): THREE.BufferGeometry {
    const key = `${model}-${fine}`
    let g = this.shapes.get(key)
    if (!g) this.shapes.set(key, (g = modelGeometry(this.faction, model, fine)))
    return g
  }

  /** Wind and water move once a frame however many districts ask: the first of them keeps the time. */
  tick(dt: number, user: object): void {
    if (this.users[0] !== user) return
    this.time += dt
    this.materials.setTime(this.time)
  }
}
