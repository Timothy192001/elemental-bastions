// The coliseum's crown in the Ruined Plain's Duel: a crenellated parapet along the outer edge of the arcade's coping, and a
// carved frieze between the capitals of its half columns, under the coping. Laid on `arena-coliseum-v2`'s own plan (its
// pure numbers, read only), so every merlon stands on its stone; nothing where the arcade has fallen.
import type * as THREE from 'three'
import { layBays } from '../arena-crowd-atmosphere/rules.ts'
import { BOWL, CORNER, UPPER, fallen, levels, ringPieces } from '../arena-coliseum-v2/plan.ts'
import { Frame, KIND, Mason } from './mason.ts'
import { CROWN, rng, type Tier } from './rules.ts'

export interface Floor {
  surfaceAt(x: number, z: number): number
  ruined(x: number, z: number, r: number): boolean
}

/** The crown as one geometry, and how high its coping lies (for the tests). */
export function buildCrown(floor: Floor, tier: Tier): { geometry: THREE.BufferGeometry; top: number; merlons: number } {
  const bays = layBays((x, z) => floor.surfaceAt(x, z), (x, z, r) => floor.ruined(x, z, r))
  const l = levels(bays)
  const m = new Mason(rng(6151))
  const stone = CROWN.stone
  const worn = CROWN.worn
  const top = l.top + 0.62 // (bowl.ts: the coping's flat top)
  let merlons = 0
  for (const p of ringPieces()) {
    if (fallen(p.a0) || fallen(p.a1)) continue
    const half = (p.a1 - p.a0) / 2
    const mid = (p.a0 + p.a1) / 2
    const c = CORNER * Math.cos(half)
    const s = CORNER * Math.sin(half)
    // a frame on the chord at the upper tier's back (UPPER.to): w out, u along
    const d = UPPER.to * c
    const f = new Frame(Math.sin(mid) * d, 0, Math.cos(mid) * d, Math.cos(mid), -Math.sin(mid))
    const at = (r: number): number => (r - UPPER.to) * c // out, for a radius
    const along = (r: number): number => r * s // half the chord, at a radius
    // the parapet on the coping's outer edge, then its merlons
    const r0 = UPPER.to + 0.72
    const r1 = UPPER.to + 1.38
    const u = along(r1)
    m.box(f, -u, u, at(r0), at(r1), top, top + CROWN.parapet, stone, KIND.wall, { skip: 'left right', topKind: KIND.dressed, foot: 0.82 })
    const per = CROWN.merlon + CROWN.gap
    const n = Math.max(1, Math.floor((2 * along(r0)) / per))
    const span = (2 * along(r0)) / n
    for (let i = 0; i < n; i++) {
      const x = -along(r0) + (i + 0.5) * span
      const w = CROWN.merlon / 2
      const y0 = top + CROWN.parapet
      const y1 = y0 + CROWN.high
      m.box(f, x - w, x + w, at(r0) + 0.02, at(r1) - 0.02, y0, y1 - 0.08, stone, KIND.wall, { topKind: KIND.dressed })
      m.box(f, x - w - 0.04, x + w + 0.04, at(r0) - 0.02, at(r1) + 0.02, y1 - 0.08, y1, worn, KIND.dressed, { under: true })
      if (tier !== 'low') m.box(f, x - w + 0.07, x + w - 0.07, at(r0) + 0.07, at(r1) - 0.07, y1, y1 + 0.07, worn, KIND.dressed, { top: 1.1 })
      merlons++
    }
    // the frieze: a band between each two capitals (bowl.ts arcade: an arch every `one`, a half column at its left)
    const R = UPPER.to * CORNER
    const wide = 2 * R * Math.sin(half)
    const arches = Math.max(1, Math.round(wide / BOWL.arch))
    const one = wide / arches
    const y0 = l.last + BOWL.bench + 2.35 + 1.12 + 0.23
    const y1 = l.top - 0.62
    for (let i = 0; i < arches; i++) {
      const xa = -wide / 2 + i * one + 0.38
      const xb = -wide / 2 + (i + 1) * one - 0.38
      if (fallen(mid + Math.atan2((xa + xb) / 2, d))) continue
      m.box(f, xa, xb, -0.2, 0, y0, y1, worn, KIND.dressed, { front: KIND.relief, frontBand: [0, 1, 1, 0], skip: 'back', under: true, foot: 0.9 })
    }
  }
  return { geometry: m.done(), top, merlons }
}
