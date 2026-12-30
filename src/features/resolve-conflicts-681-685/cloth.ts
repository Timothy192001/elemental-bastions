// The cloth of the ranks further off, in the colours the soldiers really wear. They were dyed in the pure colour of their side's
// banner, so a row of them shone green or red and changed its clothes on the way to the camera. Shields keep that colour.
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'

/** What each army wears, as seen beside its real soldiers in the same light. */
export const CLOTH: Readonly<Record<FactionId, number>> = { flame: 0x6b2022, tide: 0x3a3f50, stone: 0xcdbd9c, gale: 0xd9c8a8 }
/** How much of the banner stays in the small pictures past 60 m, where a shield is a dot or two. */
const BANNER = 0.25

interface Company { readonly middle: THREE.InstancedMesh; readonly dye: THREE.Color }

/** Dresses one side's company. Keep the original colours for cleanup. */
export function dress(c: Company, faction: FactionId): () => void {
  const banner = new THREE.Color(FACTION_COLORS[faction].main)
  const cloth = new THREE.Color(CLOTH[faction])
  const rgb = c.middle.geometry.getAttribute('color')
  const dye = c.dye.clone()
  const changed: number[] = []
  for (let i = 0; i < (rgb?.count ?? 0); i++) {
    if (Math.abs(rgb.getX(i) - banner.r) + Math.abs(rgb.getY(i) - banner.g) + Math.abs(rgb.getZ(i) - banner.b) > 1e-4) continue
    rgb.setXYZ(i, cloth.r, cloth.g, cloth.b)
    changed.push(i)
  }
  if (changed.length) rgb.needsUpdate = true
  c.dye.copy(cloth).lerp(banner, BANNER)
  return () => {
    for (const i of changed) rgb.setXYZ(i, banner.r, banner.g, banner.b)
    if (changed.length) rgb.needsUpdate = true
    c.dye.copy(dye)
  }
}
