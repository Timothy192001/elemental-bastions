// The colour of the ground a fighter really stands on (linear): the painted land, or an arena's paving where it lies
// (arena-set.ts). The light the ground throws up (arena-light.ts) and what feet kick out of it (foot-kick.ts) take it.
import * as THREE from 'three'
import { courtAt, courtDiscs, type CourtStone } from './arena-set.ts'
import type { MapDef } from './map-defs.ts'
import { currentMap } from './maps.ts'
import { groundColorAt } from './world.ts'

/** the scans' mean colours (public/textures/*_col.jpg) */
const SCAN: Record<CourtStone, number> = { granite: 0x948d83, flagstone: 0x665547, cracked: 0xcfa981 }

let def: MapDef | null = null
let discs: ReturnType<typeof courtDiscs> = []
const paving = new THREE.Color()

/** How much paving lies at (x, z), 0..1. */
export function pavedAt(x: number, z: number): number {
  const map = currentMap()
  if (map !== def) {
    def = map
    discs = courtDiscs(map)
    const c = map.court
    if (c) {
      // as court-ground.ts mixes it: a third of the way to grey, then the map's tint
      paving.setHex(SCAN[c.stone])
      const g = paving.r * 0.3 + paving.g * 0.59 + paving.b * 0.11
      paving.lerp(new THREE.Color(g, g, g), 0.35)
      paving.setRGB(paving.r * c.tint[0], paving.g * c.tint[1], paving.b * c.tint[2])
    }
  }
  return map.court ? courtAt(map.court, discs, x, z) : 0
}

export function groundTintAt(x: number, z: number, out: THREE.Color): THREE.Color {
  const k = pavedAt(x, z)
  out.setHex(groundColorAt(x, z))
  return k > 0 ? out.lerp(paving, k) : out
}
