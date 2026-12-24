// The channels through the city, one kind per faction, and the arched footbridges over them.
import type { FactionId } from '../../core/index.ts'
import { GroundKit, STONE, tone, type GroundPiece, type PieceOptions, type Tone, type Vec3 } from './kit.ts'
import { hash2, mix } from './noise.ts'
import { roadPattern } from './pictures.ts'
import {
  BRIDGE,
  CANAL,
  FILL,
  bridgeHeight,
  bridgePlan,
  bridgeSolids,
  canalBed,
  canalHeight,
  canalPlan,
  canalSpan,
  type BridgePlan,
  type CanalPlan,
  type GroundSolid,
} from './plan.ts'

export interface CanalOptions extends PieceOptions {
  /** along z, centred (m) */
  length?: number
  /** of the channel between its walls (m); its copings add half a metre on each side */
  width?: number
  depth?: number
  /** footbridges over it, each at a z */
  bridges?: readonly { z: number; width?: number }[]
}

/** `clear`: stretches of z kept free of what stands on the banks. */
export function buildCanal(kit: GroundKit, p: CanalPlan, clear: readonly (readonly [number, number])[] = []): void {
  const end = p.length / 2
  const half = p.width / 2
  const terrace = p.length / p.terraces
  const free = (z: number, by = 0.4): boolean => !clear.some(([a, b]) => z > a - by && z < b + by)

  // copings
  const count = Math.max(1, Math.round(p.length / STONE.coping.d))
  const run = p.length / count
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      kit.lay('coping', side * (half + CANAL.coping / 2 - 0.03) + kit.jitter(0.012), CANAL.copingTop + kit.jitter(0.008), -end + (i + 0.5) * run, {
        yaw: kit.jitter(0.012), roll: kit.jitter(0.012), sz: (run / STONE.coping.d) * 0.985, sx: 1.06, color: kit.odd(0.2), moss: 0.9,
      })
    }
  }

  for (let t = 0; t < p.terraces; t++) {
    const z0 = -end + t * terrace
    const z1 = z0 + terrace
    const bed = canalBed(p, t)
    walls(kit, p, z0, z1, bed)
    floor(kit, p, z0, z1, bed)
    // the sill it spills over to the next
    if (t < p.terraces - 1) {
      const lip = bed + (p.kind === 'stream' ? FILL.stream - 0.05 : 0.05)
      const parts = 3
      for (let i = 0; i < parts; i++) kit.block('dressed', -half + ((i + 0.5) * p.width) / parts, bed - p.drop - 0.1, z1 - 0.12, p.width / parts - 0.012, lip - bed + p.drop + 0.1 + kit.jitter(0.012), 0.26, kit.trim(), { bevel: 0.03, moss: 1 })
    }
    const y = bed + FILL[p.kind]
    if (p.kind === 'mist') {
      sheet(kit, p, z0, z1, y)
      sheet(kit, p, z0, z1, Math.min(0.02, y + 0.34))
    } else {
      sheet(kit, p, z0, z1, y)
      if (t < p.terraces - 1) fall(kit, half, y, y - p.drop, z1)
    }
  }

  // both ends: a wall with a barred mouth
  for (const s of [-1, 1]) {
    const bed = canalBed(p, s < 0 ? 0 : p.terraces - 1)
    kit.at(0, 0, s * end, 0, () => {
      kit.block('dressed', 0, bed - 0.1, s * 0.15, p.width + CANAL.coping * 2, CANAL.copingTop - bed + 0.1, 0.34, kit.dressed(), { bevel: 0.03, moss: 1 })
      const z = -s * 0.03
      const w = Math.min(0.62, half * 0.7)
      const arch: Vec3[] = []
      for (let i = 0; i <= 8; i++) arch.push([Math.cos((i / 8) * Math.PI) * w, bed + 0.42 + Math.sin((i / 8) * Math.PI) * 0.26, z])
      kit.face('dressed', [[-w, bed, z], [w, bed, z], ...arch], [0, 0, -s], [0.008, 0.008, 0.009])
      for (let i = 0; i < 7; i++) {
        const a = ((i + 0.5) / 7) * Math.PI
        wedge(kit, a, w, 0.16, bed + 0.42, 0.26 / w, z, -s)
      }
      for (let i = 0; i < 5; i++) kit.block('metal', -w + ((i + 0.5) * w * 2) / 5, bed, z - s * 0.05, 0.034, 0.62, 0.034, kit.metal(), { bevel: 0.008, moss: 0 })
    })
  }

  dress(kit, p, free)
}

/** A voussoir of the mouth's arch. */
function wedge(kit: GroundKit, a: number, r: number, t: number, y: number, squash: number, z: number, out: number): void {
  const h = Math.PI / 14 - 0.02
  const at = (q: number, k: number, d: number): Vec3 => [Math.cos(q) * k, y + Math.sin(q) * (k === r ? r * squash : r * squash + t), z + d * out]
  const c = kit.trim()
  const face = [at(a - h, r, 0.05), at(a - h, r + t, 0.05), at(a + h, r + t, 0.05), at(a + h, r, 0.05)]
  const back = [at(a - h, r, 0), at(a - h, r + t, 0), at(a + h, r + t, 0), at(a + h, r, 0)]
  kit.face('dressed', face, [0, 0, out], c, 0.6)
  const m: Vec3 = [Math.cos(a), Math.sin(a), 0]
  for (const [i, j, o] of [[0, 1, [m[1], -m[0], 0]], [1, 2, m], [2, 3, [-m[1], m[0], 0]], [3, 0, [-m[0], -m[1], 0]]] as [number, number, Vec3][]) kit.face('dressed', [back[i], back[j], face[j], face[i]], o, c, 0.4)
}

function walls(kit: GroundKit, p: CanalPlan, z0: number, z1: number, bed: number): void {
  const half = p.width / 2
  const top = CANAL.copingTop - 0.19
  for (const side of [-1, 1]) {
    const back = side * (half + 0.05)
    // the wall behind the blocks, dark in the joints
    kit.face('dressed', [[back, bed - 0.15, z0], [back, bed - 0.15, z1], [back, top + 0.05, z1], [back, top + 0.05, z0]], [-side, 0, 0], kit.detail.courses ? tone(kit.theme.palette.mortar, 0.8) : kit.dressed(), 1)
    // and its back, for where no ground lies against it
    const outer = side * (half + 0.08)
    kit.face('dressed', [[outer, bed - 0.15, z0], [outer, bed - 0.15, z1], [outer, top + 0.05, z1], [outer, top + 0.05, z0]], [side, 0, 0], kit.dressed(0.04), 1)
    if (!kit.detail.courses) continue
    const rows = Math.max(1, Math.round((top - bed) / 0.3))
    const h = (top - bed) / rows
    const n = Math.max(1, Math.round((z1 - z0) / 0.95))
    const w = (z1 - z0) / n
    for (let r = 0; r < rows; r++) {
      for (let i = r % 2 ? -1 : 0; i < n; i++) {
        const a = Math.max(z0, z0 + (i + (r % 2) * 0.5) * w) + 0.007
        const b = Math.min(z1, z0 + (i + 1 + (r % 2) * 0.5) * w) - 0.007
        if (b - a < 0.08) continue
        wallStone(kit, side, half - 0.012 + kit.jitter(0.012), a, b, bed + r * h + 0.006, bed + (r + 1) * h - 0.006)
      }
    }
  }
}

/** A block of the wall: only its face and chamfers, the rest is in the wall. */
function wallStone(kit: GroundKit, side: number, x: number, z0: number, z1: number, y0: number, y1: number): void {
  const b = 0.022
  const f = side * x
  const g = side * (x + b)
  const c = kit.dressed(0.16)
  const q: Vec3[] = [[f, y0 + b, z0 + b], [f, y0 + b, z1 - b], [f, y1 - b, z1 - b], [f, y1 - b, z0 + b]]
  const e: Vec3[] = [[g, y0, z0], [g, y0, z1], [g, y1, z1], [g, y1, z0]]
  const s = kit.rng()
  kit.face('dressed', q, [-side, 0, 0], c, 1, s)
  const outs: Vec3[] = [[-side, -1, 0], [-side, 0, 1], [-side, 1, 0], [-side, 0, -1]]
  for (let i = 0; i < 4; i++) kit.face('dressed', [e[i], e[(i + 1) % 4], q[(i + 1) % 4], q[i]], outs[i], c, 0.8, s)
}

function floor(kit: GroundKit, p: CanalPlan, z0: number, z1: number, bed: number): void {
  // cooled magma hides its bed
  if (p.kind === 'magma') return
  const tile = roadPattern(kit.theme).tile
  const half = p.width / 2 + 0.06
  const rows = Math.max(1, Math.round((z1 - z0) / 2.5))
  const k = p.kind === 'water' ? 0.72 : p.kind === 'stream' ? 0.66 : 0.85
  let last: [number, number] | null = null
  for (let r = 0; r <= rows; r++) {
    const z = mix(z0, z1, r / rows)
    const now: [number, number] = [
      kit.corner('cobble', [-half, bed, z], [0, 1, 0], [-half / tile, z / tile], [k, k, k], 0.8),
      kit.corner('cobble', [half, bed, z], [0, 1, 0], [half / tile, z / tile], [k, k, k], 0.8),
    ]
    if (last) {
      kit.tri('cobble', last[0], now[0], now[1])
      kit.tri('cobble', last[0], now[1], last[1])
    }
    last = now
  }
}

/** The surface of one level stretch. */
function sheet(kit: GroundKit, p: CanalPlan, z0: number, z1: number, y: number): void {
  const half = p.width / 2 + 0.03
  const cols = 6
  const rows = Math.max(1, Math.round((z1 - z0) / (p.kind === 'magma' ? 0.7 : 1.4)))
  let last: number[] = []
  for (let r = 0; r <= rows; r++) {
    const z = mix(z0, z1, r / rows)
    const now: number[] = []
    for (let i = 0; i <= cols; i++) {
      const u = (i / cols) * 2 - 1
      const x = u * half
      // magma crusts up in the middle
      const lift = p.kind === 'magma' ? (1 - u * u) * 0.09 + (hash2(i, Math.round(z * 10), kit.seed) - 0.5) * 0.05 * (1 - u * u) : 0
      now.push(kit.corner('fluid', [x, y + lift, z], [0, 1, 0], [0, 0], [1, 1, 1], 0, [x, z, Math.abs(u), 0]))
    }
    if (r > 0) {
      for (let i = 0; i < cols; i++) {
        kit.tri('fluid', last[i], now[i], now[i + 1])
        kit.tri('fluid', last[i], now[i + 1], last[i + 1])
      }
    }
    last = now
  }
}

/** Water going over a sill at `z`. */
function fall(kit: GroundKit, half: number, y0: number, y1: number, z: number): void {
  const rows: [number, number, number, number][] = [[y0 + 0.004, z - 0.3, 0, 0], [y0 - 0.005, z - 0.03, 0.6, 0.3], [(y0 + y1) / 2, z + 0.05, 1, 0.5], [y1 + 0.006, z + 0.09, 1, 0.8], [y1 + 0.004, z + 0.5, 0, 1]]
  let last: number[] = []
  rows.forEach(([y, at, falling], r) => {
    const n: Vec3 = r === 2 ? [0, 0.4, 1] : [0, 1, r === 1 || r === 3 ? 0.7 : 0]
    const now = [-1, -0.33, 0.33, 1].map((u) => kit.corner('fluid', [u * half, y, at], n, [0, 0], [1, 1, 1], 0, [u * half, at + (y0 - y), Math.abs(u) * 0.8, falling]))
    if (r > 0) {
      for (let i = 0; i < 3; i++) {
        kit.tri('fluid', last[i], now[i], now[i + 1])
        kit.tri('fluid', last[i], now[i + 1], last[i + 1])
      }
    }
    last = now
  })
}

/** What sets each kind apart: boulders, basalt teeth, bells, mooring posts. */
function dress(kit: GroundKit, p: CanalPlan, free: (z: number, by?: number) => boolean): void {
  const { rng, theme } = kit
  const end = p.length / 2
  const half = p.width / 2
  const terraceOf = (z: number): number => Math.min(p.terraces - 1, Math.max(0, Math.floor(((z + end) / p.length) * p.terraces)))
  const stone = (): Tone => tone(theme.palette.cobble[Math.floor(rng() * 3)], 0.95 + kit.jitter(0.2))
  const rocks = Math.round(p.length * kit.detail.rocks * (p.kind === 'stream' ? 1.05 : p.kind === 'magma' ? 0.7 : p.kind === 'mist' ? 0.6 : 0.3))
  for (let i = 0; i < rocks; i++) {
    const z = -end + 0.3 + rng() * (p.length - 0.6)
    const side = rng() < 0.5 ? -1 : 1
    const big = p.kind === 'stream' ? 0.24 + rng() * rng() * 0.6 : p.kind === 'magma' ? 0.2 + rng() * 0.34 : 0.1 + rng() * 0.2
    // they gather along the banks and leave the middle open
    const x = side * (half - big * 0.3 - (p.kind === 'mist' ? rng() * half : rng() * rng() * half * 0.6))
    const bed = canalBed(p, terraceOf(z))
    const y = p.kind === 'magma' ? bed + FILL.magma + 0.02 : bed + big * (p.kind === 'stream' ? 0.3 : 0.16)
    kit.lay('rock', x, y, z, { yaw: rng() * 6.28, pitch: kit.jitter(0.4), roll: kit.jitter(0.4), sx: big * (1 + kit.jitter(0.25)), sy: big * (p.kind === 'magma' ? 1.1 : 0.9), sz: big * (1 + kit.jitter(0.25)), color: stone(), moss: p.kind === 'magma' ? 0 : 1.3 })
  }

  if (p.kind === 'magma') {
    const n = Math.round(p.length * 0.9 * kit.detail.embers)
    for (let i = 0; i < n; i++) kit.ember(kit.jitter(half * 0.8), canalBed(p, 0) + FILL.magma + 0.05, kit.jitter(end - 0.3))
    // iron cramps hold the copings against the heat
    for (let z = -end + 1.38; z < end - 0.5; z += 2.76) {
      if (!free(z)) continue
      for (const s of [-1, 1]) kit.block('metal', s * (half + 0.24), CANAL.copingTop - 0.02, z, 0.09, 0.045, 0.42, kit.metal(), { bevel: 0.012, moss: 0 })
    }
  } else if (p.kind === 'water') {
    // low posts with a lit cap, in pairs
    const n = Math.max(1, Math.round(p.length / 7))
    for (let i = 0; i < n; i++) {
      const z = -end + ((i + 0.5) * p.length) / n
      if (!free(z)) continue
      for (const s of [-1, 1]) {
        const x = s * (half + 0.27)
        kit.turned('dressed', x, CANAL.copingTop - 0.02, z, [[0.13, 0], [0.13, 0.06], [0.085, 0.1], [0.1, 0.36], [0.07, 0.4]], 8, kit.trim(), 0.4)
        kit.turned('glow', x, CANAL.copingTop - 0.02, z, [[0.066, 0.4], [0.066, 0.46]], 8, [1, 1, 1], 0)
        kit.turned('dressed', x, CANAL.copingTop - 0.02, z, [[0.115, 0.46], [0.105, 0.5], [0, 0.56]], 8, kit.dressed(), 0.4)
      }
    }
  } else if (p.kind === 'mist') {
    const n = Math.max(1, Math.round(p.length / 7))
    for (let i = 0; i < n; i++) {
      const z = -end + ((i + 0.5) * p.length) / n
      if (free(z)) bellFrame(kit, half + 0.26, z)
    }
  }
}

/** Two slim posts, a bowed bar, and bells that swing under it. */
function bellFrame(kit: GroundKit, x: number, z: number): void {
  const y = CANAL.copingTop - 0.02
  const tall = 1.5
  const m = kit.metal()
  for (const s of [-1, 1]) {
    kit.block('dressed', s * x, y, z, 0.24, 0.16, 0.24, kit.trim(), { bevel: 0.025 })
    kit.turned('dressed', s * x, y, z, [[0.075, 0.16], [0.06, 0.24], [0.045, tall - 0.1], [0.075, tall - 0.04], [0.075, tall + 0.03], [0, tall + 0.09]], 8, kit.dressed(), 0.4)
  }
  const bow = (u: number): number => y + tall - 0.08 + 0.2 * (1 - u * u)
  const parts = 8
  for (let i = 0; i < parts; i++) {
    const u0 = (i / parts) * 2 - 1
    const u1 = ((i + 1) / parts) * 2 - 1
    const t = 0.024
    const a: Vec3[] = [[u0 * x, bow(u0) - t, z - t], [u0 * x, bow(u0) + t, z - t], [u0 * x, bow(u0) + t, z + t], [u0 * x, bow(u0) - t, z + t]]
    const b: Vec3[] = [[u1 * x, bow(u1) - t, z - t], [u1 * x, bow(u1) + t, z - t], [u1 * x, bow(u1) + t, z + t], [u1 * x, bow(u1) - t, z + t]]
    const outs: Vec3[] = [[0, 0, -1], [0, 1, 0], [0, 0, 1], [0, -1, 0]]
    for (let k = 0; k < 4; k++) kit.face('metal', [a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]], outs[k], m)
  }
  for (const [u, s] of [[-0.55, 0.85], [0, 1.15], [0.55, 0.85]] as const) kit.lay('bell', u * x, bow(u) - 0.02, z, { sx: s, sy: s, sz: s, color: tone(kit.theme.palette.mosaic[3], 0.95 + kit.jitter(0.1)), moss: 0 })
}

/** An arched footbridge; its deck runs along z, the channel under it along x. */
export function buildBridge(kit: GroundKit, p: BridgePlan): void {
  const half = p.width / 2
  const end = p.span / 2
  const w = BRIDGE.parapetWidth
  const deck = (z: number): number => bridgeHeight(p, 0, Math.max(-end, Math.min(end, z)))
  const lane = half - w

  // treads: long slabs across, following the arch
  const n = Math.round(p.span / 0.42)
  for (let i = 0; i < n; i++) {
    const z0 = -end + (i / n) * p.span
    const z1 = z0 + p.span / n
    const a = deck(z0)
    const b = deck(z1)
    const parts = i % 2 ? 2 : 3
    for (let k = 0; k < parts; k++) {
      const x0 = -lane + ((k * 2 * lane) / parts) + 0.006
      const x1 = -lane + (((k + 1) * 2 * lane) / parts) - 0.006
      tread(kit, x0, x1, z0 + 0.007, z1 - 0.007, a, b)
    }
  }
  // dark joints under them
  for (let i = 0; i < 12; i++) {
    const z0 = -end + (i / 12) * p.span
    const z1 = z0 + p.span / 12
    kit.face('dressed', [[-lane, deck(z0) - 0.022, z0], [lane, deck(z0) - 0.022, z0], [lane, deck(z1) - 0.022, z1], [-lane, deck(z1) - 0.022, z1]], [0, 1, 0], tone(kit.theme.palette.mortar), 1)
  }

  // the opening: a flat arch from bank to bank
  const r = p.water / 2
  const spring = -0.34
  const crown = p.rise - 0.24
  const under = (z: number): number => spring + (crown - spring) * Math.sqrt(Math.max(0, 1 - (z / r) ** 2))
  const steps = 12
  for (const side of [-1, 1]) {
    const x = side * half
    const out: Vec3 = [side, 0, 0]
    // the wall over the arch and beside it
    for (let i = 0; i < steps; i++) {
      const z0 = -r + (i / steps) * 2 * r
      const z1 = z0 + (2 * r) / steps
      kit.face('dressed', [[x, under(z0), z0], [x, under(z1), z1], [x, deck(z1), z1], [x, deck(z0), z0]], out, kit.dressed(0.05), 1)
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const z0 = s * mix(r, end, i / 4)
        const z1 = s * mix(r, end, (i + 1) / 4)
        kit.face('dressed', [[x, -0.36, z0], [x, -0.36, z1], [x, deck(z1), z1], [x, deck(z0), z0]], out, kit.dressed(0.05), 1)
      }
    }
    // its ring of wedge stones stands a little proud
    const keys = 11
    for (let i = 0; i < keys; i++) {
      const a0 = (i / keys) * Math.PI + 0.014
      const a1 = ((i + 1) / keys) * Math.PI - 0.014
      const key = i === (keys - 1) / 2
      const t = key ? 0.23 : 0.17
      const q = (a: number, k: number, d: number): Vec3 => [x + side * d, spring + Math.sin(a) * (crown - spring + k), Math.cos(a) * (r + k)]
      const d = key ? 0.08 : 0.05
      const c = kit.trim(0.16)
      const f = [q(a0, 0, d), q(a0, t, d), q(a1, t, d), q(a1, 0, d)]
      const b = [q(a0, 0, 0), q(a0, t, 0), q(a1, t, 0), q(a1, 0, 0)]
      kit.face('dressed', f, out, c, 0.7)
      const m = (a0 + a1) / 2
      const up: Vec3 = [0, Math.sin(m), Math.cos(m)]
      const on: Vec3 = [0, Math.cos(m), -Math.sin(m)]
      const neg = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]]
      ;[neg(on), up, on, neg(up)].forEach((o, j) => kit.face('dressed', [b[j], b[(j + 1) % 4], f[(j + 1) % 4], f[j]], o, c, 0.5))
    }
  }
  for (let i = 0; i < steps; i++) {
    const z0 = -r + (i / steps) * 2 * r
    const z1 = z0 + (2 * r) / steps
    kit.face('dressed', [[-half, under(z0), z0], [half, under(z0), z0], [half, under(z1), z1], [-half, under(z1), z1]], [0, -1, -(z0 + z1) * 0.5], tone(kit.theme.palette.dressed, 0.6), 1)
  }

  // parapets: a low wall that follows the arch under its own coping, with a post at each foot
  const parts = 8
  for (const side of [-1, 1]) {
    const x = side * (half - w / 2)
    for (let i = 0; i < parts; i++) {
      const z0 = -end + (i / parts) * p.span
      const z1 = z0 + p.span / parts
      ramp(kit, x, w - 0.05, z0, z1, deck(z0) - 0.03, deck(z1) - 0.03, BRIDGE.parapet - 0.1, kit.dressed(), 0)
      // a string course where the deck lies
      ramp(kit, x + side * 0.02, w + 0.03, z0 + 0.004, z1 - 0.004, deck(z0) - 0.1, deck(z1) - 0.1, 0.09, kit.trim(), 0.016)
      ramp(kit, x, w + 0.06, z0 + 0.005, z1 - 0.005, deck(z0) + BRIDGE.parapet - 0.13, deck(z1) + BRIDGE.parapet - 0.13, 0.11, kit.trim(), 0.026)
    }
    for (const s of [-1, 1]) {
      kit.at(x, 0, s * end, 0, () => {
        kit.block('dressed', 0, -0.06, 0, 0.42, 0.18, 0.42, kit.trim(), { bevel: 0.024, moss: 1 })
        kit.block('dressed', 0, 0.1, 0, 0.34, 0.6, 0.34, kit.dressed(), { bevel: 0.014 })
        kit.block('dressed', 0, 0.7, 0, 0.44, 0.09, 0.44, kit.trim(), { bevel: 0.03 })
        kit.finial(kit.theme.finial, 0, 0.79, 0, 0.16)
      })
    }
  }
}

function tread(kit: GroundKit, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): void {
  const b = 0.014
  const c = kit.dressed(0.13)
  const s = kit.rng()
  const top: Vec3[] = [[x0 + b, y0, z0 + b], [x1 - b, y0, z0 + b], [x1 - b, y1, z1 - b], [x0 + b, y1, z1 - b]]
  const low: Vec3[] = [[x0, y0 - 0.022, z0], [x1, y0 - 0.022, z0], [x1, y1 - 0.022, z1], [x0, y1 - 0.022, z1]]
  kit.face('dressed', top, [0, 1, 0], c, 0.8, s)
  const outs: Vec3[] = [[0, 1, -1], [1, 1, 0], [0, 1, 1], [-1, 1, 0]]
  for (let i = 0; i < 4; i++) kit.face('dressed', [low[i], low[(i + 1) % 4], top[(i + 1) % 4], top[i]], outs[i], c, 0.6, s)
}

/** A block whose foot and head slope from y0 to y1. */
function ramp(kit: GroundKit, x: number, w: number, z0: number, z1: number, y0: number, y1: number, h: number, c: Tone, bevel: number): void {
  const a = x - w / 2
  const b = x + w / 2
  const s = kit.rng()
  const l = h - bevel
  kit.face('dressed', [[a + bevel, y0 + h, z0], [b - bevel, y0 + h, z0], [b - bevel, y1 + h, z1], [a + bevel, y1 + h, z1]], [0, 1, 0], c, 0.9, s)
  for (const [q, o] of [[a, -1], [b, 1]] as const) {
    kit.face('dressed', [[q, y0, z0], [q, y1, z1], [q, y1 + l, z1], [q, y0 + l, z0]], [o, 0, 0], c, 1, s)
    if (bevel > 0) kit.face('dressed', [[q, y0 + l, z0], [q, y1 + l, z1], [q - o * bevel, y1 + h, z1], [q - o * bevel, y0 + h, z0]], [o, 1, 0], c, 0.7, s)
  }
  if (bevel > 0) {
    kit.face('dressed', [[a, y0, z0], [b, y0, z0], [b, y1, z1], [a, y1, z1]], [0, -1, 0], c, 0, s)
    kit.face('dressed', [[a, y0, z0], [b, y0, z0], [b, y0 + l, z0], [b - bevel, y0 + h, z0], [a + bevel, y0 + h, z0], [a, y0 + l, z0]], [0, 0, -1], c, 0, s)
    kit.face('dressed', [[a, y1, z1], [b, y1, z1], [b, y1 + l, z1], [b - bevel, y1 + h, z1], [a + bevel, y1 + h, z1], [a, y1 + l, z1]], [0, 0, 1], c, 0, s)
  }
}

/** One stretch of the faction's channel along z, centred. It is sunk: leave a hole of `canalSpan(width)` in the ground. */
export function createElementalCanal(faction: FactionId, seed: number, o: CanalOptions = {}): GroundPiece {
  const kit = new GroundKit(faction, seed, o)
  const p = canalPlan(kit.theme.channel, o)
  const spans = (o.bridges ?? []).map((b) => ({ z: b.z, plan: bridgePlan({ water: p.width, width: b.width ?? 2.6 }) }))
  buildCanal(kit, p, spans.map((b) => [b.z - b.plan.width / 2 - 0.3, b.z + b.plan.width / 2 + 0.3] as const))
  const solids: GroundSolid[] = []
  const half = canalSpan(p.width) / 2
  let from = -p.length / 2
  const bank = (to: number): void => {
    if (to - from > 0.05) solids.push({ id: `bank-${solids.length + 1}`, height: CANAL.copingTop, area: [{ x: -half, z: from }, { x: half, z: from }, { x: half, z: to }, { x: -half, z: to }] })
  }
  for (const b of [...spans].sort((q, r) => q.z - r.z)) {
    kit.at(0, 0, b.z, Math.PI / 2, () => buildBridge(kit, b.plan))
    bank(b.z - b.plan.width / 2)
    from = b.z + b.plan.width / 2
    for (const s of bridgeSolids(b.plan)) solids.push({ id: `${s.id}-${b.z}`, height: s.height, area: s.area.map((q) => ({ x: q.z, z: b.z - q.x })) })
  }
  bank(p.length / 2)
  return kit.finish('canal', solids, (x, z) => {
    for (const b of spans) {
      const h = bridgeHeight(b.plan, z - b.z, x)
      if (h > 0) return h
    }
    return canalHeight(p, x, z)
  })
}
