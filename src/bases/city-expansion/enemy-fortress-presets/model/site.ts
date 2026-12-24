// What every builder of a fortress works with: a mason for each material, and the wall builders' own modules.
import * as THREE from 'three'
import { makeRng, type Rng } from '../../../core/index.ts'
import { createFortressWallSegment, createWatchtower, type DamageTier, type FortressModule, type TowerOptions } from '../../../city-details/walls-gates-towers/index.ts'
import type { EnemyFortress } from '../types.ts'
import { FIXED, type Batch } from './batch.ts'
import { Mason } from './mason.ts'
import type { Surfaces } from './surfaces.ts'

/** The wall builders' own surfaces, by their names, and ours. */
export type Slot = 'masonry' | 'dressed' | 'cap' | 'timber' | 'iron' | 'cloth' | 'glow' | 'roof' | 'ground' | 'paving' | 'ice' | 'lava'
const TILE: Readonly<Record<Slot, number>> = {
  masonry: 4, dressed: 1.6, cap: 1.6, timber: 1.2, iron: 0.8, cloth: 0.9, glow: 1, roof: 2.4, ground: 5, paving: 6, ice: 6, lava: 7,
}

export interface Model {
  fort: EnemyFortress
  batch: Batch
  detail: 'full' | 'lite'
  textureSize: number
  surfaces: Surfaces
  /** Found on the first module that is built. */
  stone: Map<string, THREE.Material>
}

/** One place's work: every shape goes to one part and one chunk. */
export class Site {
  readonly model: Model
  readonly part: string
  readonly chunk: string
  readonly rnd: Rng
  private readonly masons = new Map<Slot, Mason>()

  constructor(model: Model, name: string, chunk: string, part: string = FIXED) {
    this.model = model
    this.part = part
    this.chunk = chunk
    this.rnd = makeRng(seedOf(name))
  }

  on(slot: Slot): Mason {
    let m = this.masons.get(slot)
    if (!m) this.masons.set(slot, (m = new Mason(TILE[slot])))
    return m
  }

  /** Puts in one of the wall builders' modules and frees it again. */
  module(m: FortressModule, x: number, y: number, z: number, yaw: number, o: { fires?: boolean; skip?: readonly THREE.Object3D[] } = {}): void {
    learn(this.model, m.group)
    this.model.batch.addTree(m.group, new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z), this.part, this.chunk, o)
    if (!o.skip) m.dispose()
  }

  wall(x: number, y: number, z: number, yaw: number, length: number, height: number, thickness: number, seed: number, tier: DamageTier = 'intact', banners = true): void {
    this.module(createFortressWallSegment({
      ...this.common(seed), wallLength: length, height, thickness, damageTier: tier, banners,
    }), x, y, z, yaw)
  }

  tower(x: number, y: number, z: number, yaw: number, o: Omit<TowerOptions, 'faction'> & { fires?: boolean }): void {
    const { fires, ...rest } = o
    this.module(createWatchtower({ ...this.common(o.seed ?? 1), ...rest }), x, y, z, yaw, { fires: fires ?? true })
  }

  /** Fallen stone: the walls' own, and the tide's is blue with frost. */
  heap(x: number, y: number, z: number, w: number, d: number, n: number, size: number): void {
    const tint = { stone: 0xd8d4cc, flame: 0x8c7d78, gale: 0xf0e8d8, tide: 0xb4d2e0 }[this.model.fort.faction]
    this.on('dressed').rubble(x, y, z, w, d, n, size, this.rnd, tint)
  }

  common(seed: number): Pick<TowerOptions, 'faction' | 'theme' | 'detail' | 'textureSize' | 'seed'> {
    const { fort, detail, textureSize } = this.model
    return { faction: fort.faction, theme: fort.spec.theme, detail, textureSize, seed }
  }

  done(): void {
    for (const [slot, m] of this.masons) {
      if (m.empty) continue
      const g = m.geometry()
      const { surfaces, stone } = this.model
      const own = slot === 'ground' || slot === 'paving' || slot === 'ice' || slot === 'lava'
      const material = own ? surfaces[slot] : stone.get(`fort-${slot}`)
      if (!material) throw new Error(`no ${slot} material yet: build a gate first`)
      this.model.batch.add(g, material, new THREE.Matrix4(), this.part, this.chunk, slot !== 'glow' && slot !== 'lava')
      g.dispose()
    }
    this.masons.clear()
  }
}

function learn(model: Model, root: THREE.Object3D): void {
  if (model.stone.has('fort-roof')) return
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) model.stone.set(m.name, m)
  })
}

export function seedOf(name: string): number {
  let h = 2166136261
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619)
  return h >>> 0
}
