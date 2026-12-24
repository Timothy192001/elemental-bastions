import type { FactionId } from '../../core/index.ts'
import type { Point } from '../../layout/index.ts'
import type { BoxCollider } from '../../walker/index.ts'

export const spawn = { x: 0, z: 15, yaw: Math.PI }

export const plots = [
  { x: -12, z: 19 }, { x: 12, z: 19 },
  { x: -26, z: 30 }, { x: 26, z: 30 },
  { x: -18, z: -33 }, { x: 18, z: -33 },
]

export const structures = {
  tower: 'Watchtower', lodge: 'Barracks Wing', stall: 'Market Stall',
  forge: 'Forge Upgrade', standard: 'Banner Monument', cannon: 'Defense Cannon',
}

export type Structure = keyof typeof structures
export interface Building { kind: Structure; level: 1 | 2 | 3 }
export type Settlement = (Building | null)[]

export function footprint(at: Point, width: number, depth: number, height: number): BoxCollider {
  return { kind: 'box', minX: at.x - width / 2, maxX: at.x + width / 2, minZ: at.z - depth / 2, maxZ: at.z + depth / 2, height }
}

export function readSettlement(raw: string | null): Settlement {
  let data: unknown
  try { data = JSON.parse(raw ?? 'null') } catch { /* damaged local cache */ }
  return plots.map((_, i) => {
    const b = Array.isArray(data) && data[i]
    if (!b || typeof b.kind !== 'string' || !Object.hasOwn(structures, b.kind) || ![1, 2, 3].includes(b.level)) return null
    return { kind: b.kind, level: b.level }
  })
}

// Construction is cosmetic and local to this faction. Never modify the progression or siege profile.
export function settlementStore(faction: FactionId) {
  const key = 'eb.outpost.1.' + faction
  let saved = null
  try { saved = localStorage.getItem(key) } catch { /* private storage */ }
  const buildings = readSettlement(saved)
  return {
    buildings,
    save() {
      try { localStorage.setItem(key, JSON.stringify(buildings)) } catch { return false }
      return true
    },
  }
}
