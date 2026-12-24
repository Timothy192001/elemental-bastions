// A cobbled road: a cambered bed, setts along both gutters and in bands across, raised curbs, drains.
import { roadPattern } from './pictures.ts'
import type { FactionId } from '../../core/index.ts'
import { GroundKit, STONE, tone, type GroundPiece, type PieceOptions, type Tone } from './kit.ts'
import { noise2, smooth } from './noise.ts'
import { ROAD, roadHeight, type RoadGap } from './plan.ts'

export interface RoadOptions extends PieceOptions {
  /** along z, centred (m) */
  length?: number
  /** across x, both curbs counted (m) */
  width?: number
  /** openings in the curbs, for side roads: along z from the middle */
  gaps?: readonly RoadGap[]
  drains?: boolean
}

export function buildRoad(kit: GroundKit, length: number, width: number, gaps: readonly RoadGap[] = [], drains = true): void {
  const { theme, rng } = kit
  const half = width / 2
  const inner = half - ROAD.curb
  const lane = inner - ROAD.gutter
  const end = length / 2
  const pat = roadPattern(theme)
  const tile = pat.tile
  const ox = Math.floor(rng() * 7) * 0.37 * tile
  const oz = Math.floor(rng() * 7) * 0.29 * tile
  const seed = kit.seed & 1023

  // the bed
  const across = [-half + 0.05, -inner, -lane, -lane * 0.66, -lane * 0.33, 0, lane * 0.33, lane * 0.66, lane, inner, half - 0.05]
  const rows = Math.max(1, Math.round(length / 0.8))
  const bump = (x: number, z: number): number => (Math.abs(x) >= lane ? 0 : (noise2(x * 1.1 + 40, z * 0.8 + 40, seed) - 0.5) * 0.036)
  const at = (x: number, z: number): number => (Math.abs(x) > inner - 0.001 ? ROAD.gutterY : roadHeight(x, width) + bump(x, z))
  let last: number[] = []
  for (let r = 0; r <= rows; r++) {
    const z = -end + (length * r) / rows
    const now = across.map((x) => {
      const e = 0.12
      const nx = (at(x - e, z) - at(x + e, z)) / (2 * e)
      const nz = (at(x, z - e) - at(x, z + e)) / (2 * e)
      // damp and dirty by the gutters, polished by wheels
      const dirt = smooth(lane * 0.6, inner, Math.abs(x))
      const rut = Math.exp(-(((Math.abs(x) - Math.min(0.85, lane * 0.6)) / 0.28) ** 2)) * 0.1
      const k = 1.12 - dirt * 0.36 - rut
      return kit.corner('cobble', [x, at(x, z), z], [nx, 1, nz], [(x + ox) / tile, (z + oz) / tile], [k, k, k], 0.4 + dirt * 0.6)
    })
    if (r > 0) {
      for (let i = 0; i < across.length - 1; i++) {
        kit.tri('cobble', last[i], now[i], now[i + 1])
        kit.tri('cobble', last[i], now[i + 1], last[i + 1])
      }
    }
    last = now
  }

  const sett = kit.detail.sett
  const tones = theme.palette.cobble
  const stone = (): Tone => tone(tones[Math.floor(rng() * 3)], 1.15 + kit.jitter(0.16))
  // a row of setts keeps each gutter's edge
  const n = Math.floor(length / sett)
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const z = -end + (i + 0.5) * (length / n) + kit.jitter(0.012)
      kit.lay('sett', side * (lane + 0.05) + kit.jitter(0.008), ROAD.shoulder + 0.014 + kit.jitter(0.009), z, {
        yaw: kit.jitter(0.05), roll: kit.jitter(0.05), sz: (length / n / STONE.sett.d) * (0.9 + kit.jitter(0.04)), sx: 1.02 + kit.jitter(0.08), color: stone(),
      })
    }
  }
  // bands across, where the paviours began a new stretch
  const bands = kit.quality === 'low' ? 0 : Math.floor(length / 6.5)
  for (let b = 0; b < bands; b++) {
    const z = -end + ((b + 0.5) * length) / bands
    const m = Math.floor((lane * 2 - 0.2) / 0.29)
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < m; i++) {
        const x = -lane + 0.1 + ((i + 0.5 + (row - 0.5) * 0.5) * (lane * 2 - 0.2)) / m
        if (Math.abs(x) > lane - 0.12) continue
        kit.lay('sett', x, roadHeight(x, width) + bump(x, z) + 0.018 + kit.jitter(0.007), z + (row - 0.5) * 0.165, {
          yaw: Math.PI / 2 + kit.jitter(0.04), sz: 1 + kit.jitter(0.05), roll: kit.jitter(0.04), color: stone(),
        })
      }
    }
  }
  // some of the picture's own stones stand out of the road for real
  if (kit.detail.proud > 0) {
    const share = (kit.detail.proud * tile * tile) / pat.cells.length
    for (let tz = Math.floor((oz - end) / tile); tz * tile < oz + end; tz++) {
      for (let tx = Math.floor((ox - lane) / tile); tx * tile < ox + lane; tx++) {
        for (const c of pat.cells) {
          const x = tx * tile + c.x - ox
          const z = tz * tile + c.z - oz
          if (rng() > share || Math.abs(x) + c.w / 2 > lane - 0.1 || Math.abs(z) + c.d / 2 > end) continue
          // the same bit of picture, lifted off the bed on a worn rim
          const y = roadHeight(x, width) + bump(x, z)
          const lift = 0.009 + rng() * 0.013
          const tiltX = kit.jitter(0.03)
          const tiltZ = kit.jitter(0.03)
          const ring = (k: number, up: number, lean: number): number[] =>
            c.outline.map(([dx, dz]) => {
              const l = Math.hypot(dx, dz) || 1
              return kit.corner('cobble', [x + dx * k, y + up + dx * tiltX + dz * tiltZ, z + dz * k], [(dx / l) * lean, 1, (dz / l) * lean], [(x + dx * k + ox) / tile, (z + dz * k + oz) / tile], [1.1, 1.1, 1.1], 0.4)
            })
          const low = ring(0.93, -0.012, 1.4)
          const top = ring(0.8, lift, 0.22)
          const m = top.length
          for (let i = 0; i < m; i++) {
            const j = (i + 1) % m
            kit.tri('cobble', low[i], top[i], top[j])
            kit.tri('cobble', low[i], top[j], low[j])
            if (i > 0 && i < m - 1) kit.tri('cobble', top[0], top[i + 1], top[i])
          }
        }
      }
    }
  }

  // curbs, stone by stone, dropped at the ends of an opening
  const count = Math.max(1, Math.round(length / STONE.curb.d))
  const run = length / count
  for (const side of [-1, 1] as const) {
    const open = gaps.filter((g) => g.side === side)
    for (let i = 0; i < count; i++) {
      let a = -end + i * run
      let b = a + run
      let low = false
      for (const g of open) {
        if (b <= g.from || a >= g.to) continue
        low = true
        if (a < g.from) b = g.from
        else if (b > g.to) a = g.to
        else b = a
      }
      if (b - a < 0.12) continue
      kit.lay('curb', side * (half - ROAD.curb / 2) + kit.jitter(0.008), (low ? 0.07 : ROAD.curbTop) + kit.jitter(0.009), (a + b) / 2, {
        yaw: kit.jitter(0.008), roll: kit.jitter(0.02), sz: ((b - a) / STONE.curb.d) * 0.985, color: kit.odd(0.16),
      })
    }
  }

  if (!drains) return
  const every = ROAD.grateEvery
  const many = Math.floor(length / every)
  for (let i = 0; i < many; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const z = -end + ((i + 0.5) * length) / many + 1.4
    if (Math.abs(z) > end - 0.6 || gaps.some((g) => g.side === side && z > g.from - 0.6 && z < g.to + 0.6)) continue
    kit.at(side * (inner - ROAD.gutter / 2 + 0.01), ROAD.gutterY, z, 0, () => drain(kit))
  }
}

/** An iron grate in a stone frame, over the dark. */
function drain(kit: GroundKit): void {
  const w = 0.3
  const d = 0.72
  kit.face('dressed', [[-w / 2, 0.004, -d / 2], [w / 2, 0.004, -d / 2], [w / 2, 0.004, d / 2], [-w / 2, 0.004, d / 2]], [0, 1, 0], [0.006, 0.006, 0.007])
  if (kit.theme.seamGlow > 0) kit.strip('glow', [[0, -d / 2 + 0.08], [0, d / 2 - 0.08]], 0.05, 0.007, [1, 1, 1])
  const m = kit.metal()
  for (const s of [-1, 1]) {
    kit.block('metal', (s * w) / 2, 0, 0, 0.04, 0.034, d + 0.04, m, { bevel: 0.007, moss: 0 })
    kit.block('metal', 0, 0, (s * d) / 2, w - 0.04, 0.034, 0.04, m, { bevel: 0.007, moss: 0 })
  }
  const bars = kit.quality === 'low' ? 5 : 8
  for (let i = 0; i < bars; i++) {
    const z = -d / 2 + ((i + 1) * d) / (bars + 1)
    // each skin's bars slant their own way
    const lean = kit.theme.cut === 'hex' ? 0.05 : kit.theme.cut === 'wave' ? -0.05 : 0
    kit.slab('metal', [[-w / 2, z - 0.014 - lean], [w / 2, z - 0.014 + lean], [w / 2, z + 0.014 + lean], [-w / 2, z + 0.014 - lean]], 0, 0.028, m, { bevel: 0.006, moss: 0 })
  }
}

/** One stretch of road along z, centred: lay them end to end. */
export function createCobbleRoadSegment(faction: FactionId, seed: number, o: RoadOptions = {}): GroundPiece {
  const length = Math.max(1, o.length ?? 12)
  const width = Math.max(2, o.width ?? 6)
  const kit = new GroundKit(faction, seed, o)
  buildRoad(kit, length, width, o.gaps, o.drains)
  return kit.finish('cobble-road', [], (x, z) => (Math.abs(z) > length / 2 ? 0 : roadHeight(x, width)))
}
