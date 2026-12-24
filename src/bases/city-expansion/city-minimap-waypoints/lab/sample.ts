// A giant city's plan for the lab and the test: a stand-in with the shape of the growth engine's blueprints. The game
// never loads it.
import type { FactionId } from '../../../core/index.ts'
import type { BlueprintLike } from '../cityPlan.ts'

export function sampleGiantCity(faction: FactionId, half = 150): BlueprintLike {
  const rings = [half * 0.4, half * 0.7, half]
  const box = (id: string, kind: string, x: number, z: number, yaw: number, width: number, depth: number) => ({ id, kind, x, z, yaw, width, depth })
  const plots = []
  for (let x = -120; x <= 120; x += 20) {
    for (let z = -120; z <= 120; z += 20) {
      const r = Math.max(Math.abs(x), Math.abs(z))
      if (Math.abs(x) < 15 || rings.some((q) => Math.abs(q - r) < 12) || r < 35 || (z === 40 && Math.abs(x) === 40)) continue
      plots.push(box(`plot-${x}-${z}`, 'home', x, z, 0, 11, 9))
    }
  }
  return {
    faction,
    halfExtent: half + 3,
    walls: rings.map((h, i) => ({
      id: `ring-${i}`, thickness: 4,
      runs: [
        { start: { x: -h, z: h }, end: { x: -6, z: h } }, { start: { x: 6, z: h }, end: { x: h, z: h } },
        { start: { x: h, z: h }, end: { x: h, z: -h } }, { start: { x: h, z: -h }, end: { x: -h, z: -h } }, { start: { x: -h, z: -h }, end: { x: -h, z: h } },
      ],
    })),
    gates: rings.map((h, i) => ({ ring: `ring-${i}`, side: 'front', x: 0, z: h, yaw: 0, openHalf: 6 })),
    plots,
    structures: [box('hall', 'hall', 0, -36, 0, 26, 16), box('smithy', 'smithy', 40, 40, Math.PI, 14, 10), box('war-hall', 'war-hall', -70, -30, Math.PI / 2, 18, 14)],
    courts: [
      { id: 'market', kind: 'market', area: { minX: -52, maxX: -28, minZ: 28, maxZ: 52 } },
      { id: 'yard', kind: 'training', area: { minX: 60, maxX: 95, minZ: -95, maxZ: -70 } },
      { id: 'plaza', kind: 'plaza', area: { minX: -16, maxX: 16, minZ: -16, maxZ: 16 } },
    ],
    roads: [{ area: { minX: -5, maxX: 5, minZ: -25, maxZ: half }, width: 10 }, { line: { half: half * 0.55, chamfer: 14 }, width: 6 }],
  }
}
