// Turns a blueprint into the pieces that stand in it: which piece, where, how it is turned and sized. Pure.
import { AVENUE_HALF } from './specs.ts'
import { WALL_PIECE } from './pieces.ts'
import type { CityTierBlueprint } from './types.ts'

export interface Placement {
  /** Whose it is in the blueprint; one element can have many pieces. */
  id: string
  piece: string
  x: number
  y: number
  z: number
  yaw: number
  sx: number
  sy: number
  sz: number
  /** 0..1: a little lighter or darker than its neighbours. */
  tone: number
}

/** The same piece in the same place: it stays standing through an upgrade. */
export function placementKey(p: Placement): string {
  return `${p.id}|${p.piece}|${p.x.toFixed(2)}|${p.z.toFixed(2)}|${p.yaw.toFixed(2)}`
}

const tone = (x: number, z: number): number => {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return v - Math.floor(v)
}

/** The kinds' own widths, which a plot's width is measured against. */
const WIDE = { home: 9, artisan: 10, shop: 8, townhouse: 7.6, villa: 13 } as const

export function cityPlacements(bp: CityTierBlueprint): Placement[] {
  const out: Placement[] = []
  const put = (id: string, piece: string, x: number, y: number, z: number, yaw: number, o: Partial<Placement> = {}): void => {
    out.push({ id, piece, x, y, z, yaw, sx: 1, sy: 1, sz: 1, tone: tone(x, z), ...o })
  }
  for (const w of bp.walls) {
    for (const r of w.runs) {
      const dx = r.end.x - r.start.x
      const dz = r.end.z - r.start.z
      const len = Math.hypot(dx, dz)
      const n = Math.max(1, Math.round(len / WALL_PIECE))
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n
        put(r.id, `wall:${w.height}:${w.thickness}`, r.start.x + dx * t, 0, r.start.z + dz * t, r.yaw, { sx: len / (n * WALL_PIECE) })
      }
    }
  }
  for (const t of bp.towers) put(t.id, `${t.kind}:${t.radius}:${t.height}`, t.x, 0, t.z, t.yaw)
  for (const g of bp.gates) put(g.id, `gate:${g.level}`, g.x, 0, g.z, g.yaw)
  for (const s of bp.structures) put(s.id, s.kind === 'hall' ? `hall:${s.level}` : s.kind, s.x, 0, s.z, s.yaw)
  for (const p of bp.plots) {
    const k = p.width / WIDE[p.kind]
    // Every other house is the other way round, so a row is not one house over and over.
    put(p.id, p.kind, p.x, p.y, p.z, p.yaw, { sx: k, sy: p.tall, sz: 1, tone: p.tone })
  }
  for (const p of bp.props) put(p.id, p.kind, p.x, p.y, p.z, p.yaw, { sx: p.scale, sy: p.scale, sz: p.scale, tone: p.tone })
  for (const c of bp.courts) {
    if (c.kind !== 'training') continue
    // A rail round the training ground, open to the avenue's side.
    const a = c.area
    const inner = Math.abs(a.minX) < Math.abs(a.maxX) ? a.minX : a.maxX
    const outer = inner === a.minX ? a.maxX : a.minX
    const n = Math.floor((a.maxX - a.minX) / 3)
    for (let i = 0; i < n; i++) {
      const x = a.minX + ((i + 0.5) * (a.maxX - a.minX)) / n
      for (const z of [a.minZ, a.maxZ]) put(c.id, 'fence', x, 0, z, 0)
    }
    const m = Math.floor((a.maxZ - a.minZ) / 3)
    for (let i = 0; i < m; i++) {
      const z = a.minZ + ((i + 0.5) * (a.maxZ - a.minZ)) / m
      put(c.id, 'fence', outer, 0, z, Math.PI / 2)
      if (i < 2 || i >= m - 2) put(c.id, 'fence', inner, 0, z, Math.PI / 2)
    }
  }
  for (const c of bp.canals) {
    const gap = AVENUE_HALF + 1.2
    for (const edge of [-1, 1]) {
      const h = c.half + edge * (c.halfWidth + 0.2)
      const len = Math.round((h - gap) * 100) / 100
      for (const s of [-1, 1]) {
        for (const e of [-1, 1]) {
          put(c.id, `rail:${len}`, (e * (h + gap)) / 2, 0, s * h, 0)
          put(c.id, `rail:${len}`, s * h, 0, (e * (h + gap)) / 2, Math.PI / 2)
        }
      }
    }
  }
  for (const t of bp.terraces) {
    const a = t.area
    const w = Math.round((a.maxX - a.minX) * 100) / 100
    const d = Math.round((a.maxZ - a.minZ) * 100) / 100
    put(t.id, `terrace:${w}:${d}:${t.height}`, (a.minX + a.maxX) / 2, 0, (a.minZ + a.maxZ) / 2, 0)
    put(t.id, `stairs:${t.stairs.width}:${t.stairs.run}:${t.height}`, t.stairs.x, 0, t.stairs.z, t.stairs.yaw)
  }
  return out
}
