// One whole raid without a picture (for the test and `balance.ts`).
import type * as THREE from 'three'
import { createCityThemeKit } from '../../../bases/city-details/theme-kits/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../../bases/city-details/walls-gates-towers/index.ts'
import type { FactionId } from '../../../bases/core/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../../bases/integration/city-defense/defense.ts'
import { starterBaseLayout } from '../../../bases/layout/index.ts'
import { WallArchers } from '../archers.ts'
import { VOLLEY } from '../rules.ts'

const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const materials = new Map<FactionId, Map<string, THREE.Material>>()
export const FRAME = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }

export function city(faction: FactionId): CityDefense {
  const layout = starterBaseLayout(faction, 1)
  let mine = materials.get(faction)
  if (!mine) {
    materials.set(faction, (mine = new Map()))
    buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined
      if (m) mine!.set(m.name, m)
    })
  }
  return new CityDefense({ faction, layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials: mine, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet })
}

export interface Played { phase: string; wave: number; gate: number; seconds: number; felled: number; volleys: number; loosed: number; hits: number; damage: number; slowest: number }

/** `alone`: nobody helps the garrison. `well`: guns crewed, timber up, grille down, drops used. */
export function play(faction: FactionId, how: 'alone' | 'well', who: 'none' | 'auto' | 'focus'): Played {
  const d = city(faction)
  const a = who === 'none' ? null : new WallArchers(d)
  if (a) a.focus = who === 'focus'
  const out: Played = { phase: '', wave: 0, gate: 1, seconds: 0, felled: 0, volleys: 0, loosed: 0, hits: 0, damage: 0, slowest: 0 }
  // (the spec is the archers' alone, so their hits can be told from all others)
  const { impacts } = d.walls.shots
  if (how === 'well') d.order('man-cannons')
  let t = 0
  for (; t < 900 && !d.raid.over; t += 1 / 20) {
    if (how === 'well') {
      if (d.gate.braces.standing === 0 && d.gate.doorsFree && d.raid.phase !== 'wave') d.brace()
      if (d.gate.portcullis.state === 'raised') d.portcullis()
      if (d.raid.living.filter((r) => r.z < 48).length >= 4) d.drop()
    }
    d.update(1 / 20, FRAME)
    for (const i of impacts) if (i.spec === VOLLEY[faction]) {
      out.hits += i.hits
      out.damage += i.hits * i.spec.damage
    }
    const was = performance.now()
    a?.update(1 / 20)
    out.slowest = Math.max(out.slowest, performance.now() - was)
    out.gate = Math.min(out.gate, d.report().gate)
  }
  Object.assign(out, { phase: d.raid.phase, wave: d.raid.wave, seconds: t, felled: d.raid.felled, volleys: a?.volleys ?? 0, loosed: a?.loosed ?? 0 })
  d.dispose()
  return out
}
