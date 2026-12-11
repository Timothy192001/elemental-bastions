// Real materials on the backdrop (realism upgrade, Stage 2): the far Earth capital past the Ruined Plain's rim gets
// the scanned stone, roof-tile and plaster sets (real-materials.ts) in place of flat vertex colours, keeping its
// colours as the tint and its far haze. backdrop.ts tags each mesh with `userData.realRole`; world.ts calls
// `setTier` from setPlantDetail (hook only). The first call picks each material's maps (before the first frame);
// later calls only swap texture sizes (no shader rebuild mid-match). Off switch: REAL_BACKDROP.on = false.
// Stage 3 swaps the capital's palace for a real castle keep (real-castle.ts) once these materials exist.
// Stage 4 adds the far land (role 'land': rock on its slopes and peaks; backdrop.ts sharpens the crests).
import * as THREE from 'three'
import { farHazeShader } from './backdrop.ts'
import type { RealTier } from './real-plan.ts'
import { disposeReal, realMaterial, retierReal } from './real-materials.ts'
import { RealCastle } from './real-castle.ts'

/** Tuning (listed in HANDOFF.md). */
export const REAL_BACKDROP = {
  on: true,
  // tint: the old stone texture darkened the vertex colours to about this; kept so the capital's brightness holds
  stone: { set: 'castle_wall_slates', tile: 3.2, wear: 'earth', roughness: 0.95, tint: 0x9a9a9a },
  roof: { set: 'grey_roof_tiles', tile: 3, wear: 'none', roughness: 0.6, tint: 0xffffff },
  plaster: { set: 'plastered_wall_03', tile: 4, wear: 'none', roughness: 0.92, tint: 0xffffff },
  // Stage 4: the far land and mountains: scanned rock on slopes steeper than ~45 degrees and on all high ground,
  // big tiles (they are 400 m+ away), strata bands on the faces; flat land keeps its painted colours
  land: { set: 'rock_boulder_cracked', tile: 26, wear: 'none', roughness: 1, tint: 0xffffff, slope: [0.6, 0.82], bareAbove: 120, strata: 0.6 },
} as const

type Role = 'stone' | 'roof' | 'plaster' | 'land'

export class RealBackdrop {
  private made = false
  private mats: THREE.Material[] = []
  readonly castle: RealCastle

  constructor(private parts: THREE.Object3D[]) {
    this.castle = new RealCastle(parts)
  }

  setTier(tier: RealTier): void {
    if (!REAL_BACKDROP.on || !this.parts.length) return
    if (this.made) {
      for (const m of this.mats) retierReal(m, tier)
      return
    }
    this.made = true
    for (const o of this.parts) {
      const role = o.userData.realRole as Role | undefined
      if (!role || !(o instanceof THREE.Mesh)) continue
      const old = o.material as THREE.MeshStandardMaterial
      const look = REAL_BACKDROP[role]
      const m = realMaterial(look.set, {
        tier,
        tile: look.tile,
        wear: look.wear,
        tint: look.tint,
        ...(look.set === 'rock_boulder_cracked' ? { slope: [...REAL_BACKDROP.land.slope] as [number, number], bareAbove: REAL_BACKDROP.land.bareAbove, strata: REAL_BACKDROP.land.strata } : {}),
        extra: farHazeShader,
        extraKey: 'far-haze',
        params: { vertexColors: old.vertexColors, side: old.side, roughness: look.roughness },
      })
      o.material = m
      old.dispose()
      this.mats.push(m)
    }
    void this.castle.load() // Stage 3: after the menu, never blocks the match start
  }

  dispose(): void {
    this.castle.dispose()
    for (const m of this.mats) m.dispose()
    this.mats = []
    disposeReal()
  }
}
