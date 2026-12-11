// Pure: the real castle keep on the far Earth capital (realism upgrade, Stage 3). The capital past the Ruined
// Plain's rim had a palace of code-built boxes; real-castle.ts swaps in a CC0 castle keep and four corner turrets
// (3dassets.dev "Feudal Japan Castle Town", AI-assisted, far copies made by tools/assets/stack.mjs) on the same
// terrace. Each model part is drawn with one of the capital's own materials, picked by its glTF material name,
// so no new shader is compiled mid-match. Tuning listed in HANDOFF.md.

export const REAL_CASTLE = {
  on: true,
  keep: './models/japan/castle_keep.glb',
  turret: './models/japan/castle_turret.glb',
  /** the keep model is 19.6 x 17.6 m and 25.7 m tall; scaled to rule the capital from 400 m off */
  keepScale: 2,
  turretScale: 1.6,
  /** the turret model's half width (m, before scaling) */
  turretHalf: 3.7,
  keepHalf: [9.8, 8.8] as const,
  /** turret centres from the keep's centre (where the old corner pagodas stood) */
  turrets: [[-25.5, -19.5], [25.5, -19.5], [-25.5, 19.5], [25.5, 19.5]] as const,
  /** the palace terrace (backdrop.ts: a 64 x 52 m stone platform) */
  terrace: [64, 52] as const,
  /** colours by glTF material name, so the keep matches the capital (backdrop.ts LOOKS: green roofs, warm plaster);
   *  other parts keep the model's own colour */
  colours: { tile: 0x4f7a3a, plaster: 0xdccfb3, paper: 0xe4dbc6 } as Record<string, number>,
}

export type CastleRole = 'stone' | 'roof' | 'plaster' | 'dark'

/** Which of the capital's materials draws a model part, from its glTF material name. */
export function castleRole(material: string): CastleRole {
  const n = material.toLowerCase()
  if (n.includes('stone')) return 'stone'
  if (n.includes('tile') || n.includes('roof')) return 'roof'
  if (n.includes('plaster') || n.includes('paper')) return 'plaster'
  return 'dark' // timber, wood, vermilion rails, gold ridge fish: flat colours
}

export interface CastlePiece {
  file: string
  x: number
  z: number
  scale: number
}

/** Every model to place, relative to the terrace centre. */
export function castlePieces(c = REAL_CASTLE): CastlePiece[] {
  return [
    { file: c.keep, x: 0, z: 0, scale: c.keepScale },
    ...c.turrets.map(([x, z]) => ({ file: c.turret, x, z, scale: c.turretScale })),
  ]
}

/** True when a piece's footprint stays on the terrace. */
export function onTerrace(p: CastlePiece, half: number, c = REAL_CASTLE): boolean {
  const h = half * p.scale
  return Math.abs(p.x) + h <= c.terrace[0] / 2 && Math.abs(p.z) + h <= c.terrace[1] / 2
}

/** How far two pieces' square footprints overlap along their worst axis (m; 0 when apart). */
export function overlap(a: CastlePiece, ah: readonly [number, number], b: CastlePiece, bh: readonly [number, number]): number {
  const ox = ah[0] * a.scale + bh[0] * b.scale - Math.abs(a.x - b.x)
  const oz = ah[1] * a.scale + bh[1] * b.scale - Math.abs(a.z - b.z)
  return ox > 0 && oz > 0 ? Math.min(ox, oz) : 0
}
