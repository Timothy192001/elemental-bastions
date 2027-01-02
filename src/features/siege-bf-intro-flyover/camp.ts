import { makeRng, type FactionId } from '../../bases/core/index.ts'
import type { CutsceneOptions, Ground } from '../../bases/siege/cutscene/index.ts'
import type { Group } from 'three'

interface Pitch extends Ground { kind: 'round' | 'ridge'; seed: number; yaw: number }
interface Camp { group: Group; dispose(): void }
interface Kit { CampLooks?: new (plan: Pitch[], side: FactionId, ground: CutsceneOptions['ground']) => Camp }
const kits: Record<string, Kit> = import.meta.env
  ? import.meta.glob('../siege-war-camp/looks.ts', { eager: true })
  : {}

// The longer road leaves only five metres for the camp, suppressing
// most of its tent rows. Pitch the missing canvas on the outer wings
// during the establishing shot, clear of the moving rank corridors.
export function wings(back: number, front: number, o: CutsceneOptions, spots: readonly Ground[], seed: number): Camp | null {
  const Kit = kits['../siege-war-camp/looks.ts']?.CampLooks
  if (!Kit || front - back >= 12) return null
  const random = makeRng(seed + 122)
  const plan: Pitch[] = []
  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      for (const at of [21, 41, 48]) {
        const x = (at + row * 0.7) * side
        const z = front + 3 + row * 6.2 + random()
        if (spots.some(s => Math.abs(s.x - x) < 3.7 && s.z >= z - 4 && s.z <= z + 14)) continue
        plan.push({ x, z, yaw: -side * (0.45 + random() * 0.4), kind: row === 1 ? 'round' : 'ridge', seed: Math.floor(random() * 10000) })
      }
    }
  }
  if (!plan.length) return null
  const camp = new Kit(plan, o.faction, o.ground)
  camp.group.name = 'flyover-camp'
  return camp
}
