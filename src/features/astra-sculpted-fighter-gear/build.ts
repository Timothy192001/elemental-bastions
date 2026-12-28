// The gear itself, built once per kind of body, element and plan, to the measure of the very body that wears it
// (`BodyShape` / `Hull` from src/game/gear-shape.ts: how far the body and everything it wears reach), bound to its own
// bones so it goes with every walk, sprint and blow. One geometry, one material: each corner carries its colour and, in
// its uv, which of four surfaces it is (leather, metal, lacquer, cord). Rivets, studs, stitching, lacing and crests come
// last in the index, so the silhouette alone is the first part of it (`lite`). Nothing here runs per frame.
import * as THREE from 'three'
import { ARM, BodyShape, GearMesh, Hull, armAt, mix, round, roundArm, shareOf, smooth, turned, ZC, type Hang, type Look, type P3 } from '../../game/gear-shape.ts'
import { crestOf } from './crest.ts'
import { GEAR, PALETTE, SLOT, slotU, type GearElement, type Palette, type Plan, type Slot } from './rules.ts'

const DEG = Math.PI / 180

/** What was built: the same corners twice, once with every triangle and once with the silhouette's only. */
export interface Sculpted {
  full: THREE.BufferGeometry
  lite: THREE.BufferGeometry
  triangles: { full: number; lite: number }
  pieces: string[]
  /** triangles each piece adds, all of it / the silhouette */
  costs: Record<string, { full: number; lite: number }>
  /** each piece's corners, first and past the last (for checks) */
  corners: Record<string, [number, number]>
}

/** A mesh in the making that remembers each corner's surface and which triangles are fine detail. */
export class Sculpt {
  readonly g = new GearMesh()
  readonly slots: number[] = []
  private readonly fine: [number, number][] = []
  readonly pieces: string[] = []
  private readonly starts: number[] = []
  private readonly firsts: number[] = []

  /** A piece begins: what follows, until the next, is its. */
  begin(name: string): void {
    this.pieces.push(name)
    this.starts.push(this.g.idx.plate.length)
    this.firsts.push(this.g.hang.length)
  }

  /** Everything `make` adds is of this surface and colour; `fine`: only drawn close by. */
  add(slot: Slot, color: number, fine: boolean, make: (look: Look) => void): void {
    const v0 = this.g.hang.length
    const i0 = this.g.idx.plate.length
    make({ kind: 'plate', color })
    for (let i = v0; i < this.g.hang.length; i++) this.slots[i] = slot
    if (fine && this.g.idx.plate.length > i0) this.fine.push([i0, this.g.idx.plate.length])
  }

  /** Raw triangles (a crest): corners, normals, triangles; wound to face along their normals. */
  raw(slot: Slot, color: number, fine: boolean, pts: readonly P3[], nors: readonly P3[], tris: readonly number[], hang: Hang): void {
    this.add(slot, color, fine, () => {
      const c = new THREE.Color(color)
      const base = this.g.hang.length
      for (let i = 0; i < pts.length; i++) {
        this.g.pos.push(pts[i][0], pts[i][1], pts[i][2])
        this.g.nor.push(nors[i][0], nors[i][1], nors[i][2])
        this.g.col.push(c.r, c.g, c.b)
        this.g.hang.push(hang)
      }
      for (const t of tris) this.g.idx.plate.push(base + t)
    })
  }

  get triangles(): number {
    return this.g.idx.plate.length / 3
  }

  /** The finished geometries on this skeleton. */
  finish(bones: readonly string[]): Sculpted | null {
    const all = this.g.idx.plate
    if (!all.length) return null
    const geo = this.g.build(bones, []).plate
    if (!geo) return null
    const fine = new Uint8Array(all.length / 3)
    for (const [a, b] of this.fine) for (let t = a / 3; t < b / 3; t++) fine[t] = 1
    const core: number[] = []
    const extra: number[] = []
    for (let t = 0; t < fine.length; t++) (fine[t] ? extra : core).push(all[t * 3], all[t * 3 + 1], all[t * 3 + 2])
    const n = this.g.hang.length
    const uv = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      uv[i * 2] = slotU(this.slots[i] ?? 0)
      uv[i * 2 + 1] = 0.5
    }
    const big = n > 65535
    const indexOf = (list: number[]): THREE.BufferAttribute => new THREE.BufferAttribute(big ? Uint32Array.from(list) : Uint16Array.from(list), 1)
    const make = (list: number[]): THREE.BufferGeometry => {
      const g = new THREE.BufferGeometry()
      for (const name of ['position', 'normal', 'color', 'skinIndex', 'skinWeight']) g.setAttribute(name, geo.getAttribute(name))
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      g.setIndex(indexOf(list))
      g.computeBoundingSphere()
      g.name = 'sculpted-gear'
      return g
    }
    const full = make(core.concat(extra))
    const lite = make(core)
    lite.setAttribute('uv', full.getAttribute('uv'))
    geo.dispose()
    const costs: Sculpted['costs'] = {}
    const corners: Sculpted['corners'] = {}
    this.pieces.forEach((name, i) => {
      const a = this.starts[i] / 3, b = (i + 1 < this.starts.length ? this.starts[i + 1] : all.length) / 3
      let lite = 0
      for (let t = a; t < b; t++) lite += fine[t] ? 0 : 1
      costs[name] = { full: b - a, lite }
      corners[name] = [this.firsts[i], i + 1 < this.firsts.length ? this.firsts[i + 1] : n]
    })
    return { full, lite, triangles: { full: all.length / 3, lite: core.length / 3 }, pieces: this.pieces.slice(), costs, corners }
  }
}

// ---- the body, measured ----------------------------------------------------------------------------------------------

export interface Measured {
  body: BodyShape
  parts: Set<string>
  /** the trunk with everything it wears, arms left out */
  trunk: Hull
  /** height of the sash (or the body's own belt) */
  waist: number
  /** the body's own belt, if any: its middle */
  belt: number | null
}

const meanY = (list: { p: P3 }[]): number => list.reduce((s, v) => s + v.p[1], 0) / Math.max(1, list.length)

export function measure(body: BodyShape): Measured {
  const parts = new Set<string>()
  for (const s of body.skin) parts.add(s.part)
  const trunk = new Hull(
    body.of(/^(Coat|Tunic|Sash|Belt|Trousers|Hood|Pendant|Cuirass|Tassets|Pockets|Pouches|Skin)/, (s) =>
      shareOf(s, /upperarm|lowerarm|hand|sleeve|cuff/) < 0.35 && (s.p[1] < 1.46 || Math.abs(s.p[0]) < 0.19) && !(s.p[1] > 1.5 && shareOf(s, /Head|hood/) > 0.5),
    ),
    round,
    0.36,
    1.56,
  )
  const belt = body.of(/^Belt$/)
  const sash = body.of(/^Sash$/)
  const beltY = belt.length > 20 ? meanY(belt) : null
  const waist = beltY ?? (sash.length > 20 ? meanY(sash) : 1.02)
  return { body, parts, trunk, waist: Math.min(1.12, Math.max(0.94, waist)), belt: beltY }
}

/** The spine's bones by height (gear.ts's own blend): the belt goes with the hips and the back. */
const SPINE = (p: P3): Record<string, number> => {
  const y = p[1]
  const a = smooth(1.0, 1.1, y), b = smooth(1.1, 1.24, y), c = smooth(1.2, 1.36, y)
  return { pelvis: 1 - a, spine_01: a * (1 - b), spine_02: b * (1 - c), spine_03: c }
}
const upOut = (p: P3): P3 => [p[0], 0, p[2] + 0.02]

/** A crest on a boss: `at` its middle, `n` out of it, `up` its top, `size` its radius. */
function crest(S: Sculpt, el: GearElement, at: P3, n: P3, up: P3, size: number, depth: number, color: number, hang: Hang): void {
  const N = new THREE.Vector3(...n).normalize()
  const U = new THREE.Vector3(...up)
  U.addScaledVector(N, -U.dot(N)).normalize()
  const R = new THREE.Vector3().crossVectors(U, N).normalize()
  for (const outline of crestOf(el)) {
    const flat = outline.map(([x, y]) => new THREE.Vector2(x, y))
    const tris = THREE.ShapeUtils.triangulateShape(flat, [])
    const pts: P3[] = []
    const nors: P3[] = []
    const idx: number[] = []
    const place = (x: number, y: number, h: number): P3 => [
      at[0] + (R.x * x + U.x * y) * size + N.x * h,
      at[1] + (R.y * x + U.y * y) * size + N.y * h,
      at[2] + (R.z * x + U.z * y) * size + N.z * h,
    ]
    for (const [x, y] of outline) {
      pts.push(place(x, y, depth))
      nors.push([N.x, N.y, N.z])
    }
    for (const t of tris) {
      // (the outline is counter-clockwise seen from the front, R x U = N)
      idx.push(t[0], t[1], t[2])
    }
    const m = outline.length
    for (let i = 0; i < m; i++) {
      const a = outline[i]
      const b = outline[(i + 1) % m]
      const ex = b[0] - a[0], ey = b[1] - a[1]
      const l = Math.sqrt(ex * ex + ey * ey) || 1
      // outward in the plane: (ey, -ex) for a counter-clockwise outline
      const ox = ey / l, oy = -ex / l
      const w: P3 = [R.x * ox + U.x * oy, R.y * ox + U.y * oy, R.z * ox + U.z * oy]
      const k = pts.length
      pts.push(place(a[0], a[1], depth), place(b[0], b[1], depth), place(a[0], a[1], -0.001), place(b[0], b[1], -0.001))
      nors.push(w, w, w, w)
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
    }
    // wind every triangle to face along its normal
    for (let t = 0; t < idx.length; t += 3) {
      const p = pts[idx[t]], q = pts[idx[t + 1]], r = pts[idx[t + 2]]
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2]
      const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2]
      const nn = nors[idx[t]]
      const s = (uy * vz - uz * vy) * nn[0] + (uz * vx - ux * vz) * nn[1] + (ux * vy - uy * vx) * nn[2]
      if (s < 0) {
        const keep = idx[t + 1]
        idx[t + 1] = idx[t + 2]
        idx[t + 2] = keep
      }
    }
    S.raw(SLOT.metal, color, true, pts, nors, idx, hang)
  }
}

/** A flat strap along a line, `width` across, lying on whatever is `out` of it. */
function strap(S: Sculpt, line: readonly P3[], width: number, slot: Slot, color: number, fine: boolean, hang: Hang, out: (p: P3) => P3, loop = false, thick = 0.004): void {
  const n = line.length
  const T = new THREE.Vector3(), O = new THREE.Vector3(), W = new THREE.Vector3()
  const rows: P3[][] = [[], [], []]
  line.forEach((p, i) => {
    const a = line[loop ? (i - 1 + n) % n : Math.max(0, i - 1)], b = line[loop ? (i + 1) % n : Math.min(n - 1, i + 1)]
    T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    O.set(...out(p)).normalize()
    W.crossVectors(T, O).normalize().multiplyScalar(width / 2)
    rows[0].push([p[0] + W.x, p[1] + W.y, p[2] + W.z])
    rows[1].push([p[0] + O.x * thick * 0.4, p[1] + O.y * thick * 0.4, p[2] + O.z * thick * 0.4])
    rows[2].push([p[0] - W.x, p[1] - W.y, p[2] - W.z])
  })
  S.add(slot, color, fine, (look) => S.g.plate(rows, look, hang, out, { thick, loop, shade: (r) => (r === 1 ? 1 : 0.82) }))
}

/** A small square buckle frame lying on a surface at `p`, facing `n`, its long side along `along`. */
function buckle(S: Sculpt, p: P3, n: P3, along: P3, w: number, h: number, c: Palette, hang: Hang, fine = true): void {
  const N = new THREE.Vector3(...n).normalize()
  const A = new THREE.Vector3(...along)
  A.addScaledVector(N, -A.dot(N)).normalize()
  const B = new THREE.Vector3().crossVectors(N, A)
  const corner = (x: number, y: number): P3 => [p[0] + A.x * x + B.x * y + N.x * 0.003, p[1] + A.y * x + B.y * y + N.y * 0.003, p[2] + A.z * x + B.z * y + N.z * 0.003]
  const ring: P3[] = []
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    // a rounded rectangle
    const cx = Math.cos(a), cy = Math.sin(a)
    const k = Math.pow(1 / Math.max(Math.abs(cx), Math.abs(cy)), 0.85)
    ring.push(corner((cx * k * w) / 2, (cy * k * h) / 2))
  }
  S.add(SLOT.metal, c.trim, fine, (look) => S.g.tube(ring, Math.min(w, h) * 0.12, look, hang, { loop: true, sides: 5 }))
  // the tongue across the middle
  S.add(SLOT.metal, c.metal, fine, (look) => S.g.tube([corner(-w * 0.45, 0), corner(w * 0.2, 0)], Math.min(w, h) * 0.07, look, hang, { sides: 4 }))
}

// ---- the pieces ------------------------------------------------------------------------------------------------------

function belt(S: Sculpt, m: Measured, el: GearElement, plan: Plan): void {
  const c = PALETTE[el]
  const { trunk } = m
  const lift = GEAR.lift.belt
  const B = GEAR.belt
  const cols = 56
  const ring = (y: number, k: number): P3[] => Array.from({ length: cols }, (_, i) => {
    const a = (i / cols) * 360
    return turned(y, a, trunk.r(y, a) + lift + k)
  })
  const y = plan.belt === 'over' && m.belt !== null ? m.belt : m.waist
  if (plan.belt === 'strap') {
    S.begin('belt')
    const h = B.width / 2
    const grid = [ring(y + h, -0.002), ring(y + h - 0.006, 0.002), ring(y, 0.0035), ring(y - h + 0.006, 0.002), ring(y - h, -0.002)]
    S.add(SLOT.leather, c.leather, false, (look) => S.g.plate(grid, look, SPINE, upOut, { loop: true, thick: B.thick, shade: (r) => [0.8, 1.05, 1, 0.95, 0.72][r] }))
    // stitching just in from each edge
    for (const dy of [h - 0.0075, -h + 0.0075]) S.add(SLOT.cord, c.cord, true, (look) => S.g.tube(ring(y + dy, 0.0048), 0.0011, look, SPINE, { loop: true, sides: 3 }))
    // keepers by the buckle
    for (const a of [-17, 17]) {
      const line = [-1, -0.5, 0, 0.5, 1].map((u) => turned(y + u * (h + 0.004), a, trunk.r(y, a) + lift + 0.0075 - Math.abs(u) * 0.002))
      strap(S, line, 0.011, SLOT.leather, c.strap, true, SPINE, upOut)
    }
    // the buckle plate, slightly domed, with a rim and the crest
    const W = 0.058, H = B.width + 0.016
    const plate = [0, 0.25, 0.5, 0.75, 1].map((v) => [0, 0.25, 0.5, 0.75, 1].map((u) => {
      const a = ((u - 0.5) * W) / Math.max(0.08, trunk.r(y, 0)) / DEG
      const bulge = 0.005 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)
      return turned(y + (0.5 - v) * H, a, trunk.r(y, 0) + lift + 0.009 + bulge)
    }))
    S.add(SLOT.metal, c.metal, false, (look) => S.g.plate(plate, look, SPINE, upOut, { thick: 0.004, shade: (r, k) => (r === 0 || r === 4 || k === 0 || k === 4 ? 1.18 : 1) }))
    const rim = [...plate[0], ...plate.slice(1, -1).map((r) => r[4]), ...plate[4].slice().reverse(), ...plate.slice(1, -1).reverse().map((r) => r[0])]
    S.add(SLOT.metal, c.trim, false, (look) => S.g.tube(rim, 0.0028, look, SPINE, { loop: true, sides: 5 }))
    const mid = turned(y, 0, trunk.r(y, 0) + lift + 0.0145)
    crest(S, el, mid, [0, 0.05, 1], [0, 1, 0], 0.019, 0.0035, c.trim, SPINE)
    // studs round the back
    for (let a = 40; a < 330; a += B.studEvery) {
      if (Math.abs(a - 180) < 12) continue
      const p = turned(y, a, trunk.r(y, a) + lift + 0.004)
      S.add(SLOT.metal, c.trim, true, (look) => S.g.dome(p, upOut(p), 0.0052, 0.0042, look, SPINE, 6))
    }
    return
  }
  // over the body's own belt: studs and two mounts each side
  S.begin('belt-mounts')
  for (const a of [-118, -62, 62, 118]) {
    const R = trunk.r(y, a) + 0.006
    const da = 0.022 / Math.max(0.08, R) / DEG
    const grid = [0.016, 0.005, -0.005, -0.016].map((dy) => [-1, 0, 1].map((u) => turned(y + dy, a + u * da, R + (u === 0 ? 0.003 : 0.001))))
    S.add(SLOT.metal, c.metal, false, (look) => S.g.plate(grid, look, SPINE, upOut, { thick: 0.003, shade: (r) => (r === 0 || r === 3 ? 1.15 : 1) }))
    for (const dy of [0.009, -0.009]) {
      const p = turned(y + dy, a, R + 0.004)
      S.add(SLOT.metal, c.trim, true, (look) => S.g.dome(p, upOut(p), 0.0042, 0.0035, look, SPINE, 6))
    }
  }
  for (let a = 34; a < 340; a += B.studEvery) {
    if ([62, 118, 242, 298].some((b) => Math.abs(a - b) < 12)) continue
    const p = turned(y, a, trunk.r(y, a) + 0.005)
    S.add(SLOT.metal, c.trim, true, (look) => S.g.dome(p, upOut(p), 0.0048, 0.004, look, SPINE, 6))
  }
}

function pauldrons(S: Sculpt, m: Measured, el: GearElement): void {
  const c = PALETTE[el]
  const P = GEAR.pauldron
  const arm = new Hull(
    m.body.of(/^(Coat|Tunic|Hood|Shoulder|Skin|Sash|Pendant)/, (s) => Math.abs(s.p[0]) > 0.1 && Math.abs(s.p[0]) < 0.52 && s.p[1] > 1.3 && s.p[1] < 1.62 && shareOf(s, /Head|hood|neck/) < 0.3),
    roundArm, 0.1, 0.5, 0.03, 32,
  )
  const R = (x: number, a: number): number => Math.min(GEAR.armR.max, Math.max(GEAR.armR.min, arm.r(x, a)))
  const lameSlot: Slot = c.lames === 'metal' ? SLOT.metal : c.lames === 'leather' ? SLOT.leather : SLOT.lacquer
  const lameCol = c.lames === 'metal' ? c.metal : c.lames === 'leather' ? c.leather : c.lacquer
  S.begin('pauldrons')
  for (const s of [-1, 1]) {
    const L = s > 0 ? '_l' : '_r'
    const hang = (p: P3): Record<string, number> => {
      // (rigid with the upper arm, as a real one hangs from its strap; only the top edge keeps a little of the collar
      // bone, so a raised arm lifts it without folding the lames)
      const k = 0.55 + 0.45 * smooth(0.12, 0.2, Math.abs(p[0]))
      return { [`clavicle${L}`]: 1 - k, [`upperarm${L}`]: k }
    }
    const out = (p: P3): P3 => [s * 0.02, p[1] - ARM.y + 0.03, p[2] - ARM.z]
    const lift = GEAR.lift.pauldron
    const lastX = P.first + (P.lames - 1) * P.step + P.len
    // the leather under it all, a little wider, seen at every edge
    {
      const cols = 17
      const span = P.span + 8
      const grid = [P.first - 0.01, (P.first + lastX) / 2, lastX + 0.012].map((x, r) => Array.from({ length: cols }, (_, j) => {
        const a = mix(-span, span, j / (cols - 1))
        return armAt(s, x, a, R(x, a * 0.7) + lift - 0.004 + (r === 0 ? 0.004 : 0))
      }))
      S.add(SLOT.leather, c.leather, false, (look) => S.g.plate(grid, look, hang, out, { thick: 0.004, shade: (r) => [0.7, 0.85, 0.7][r] }))
    }
    // the lames, each over the next one down
    for (let i = 0; i < P.lames; i++) {
      const x0 = P.first + i * P.step
      const cols = 17
      const span = P.span - i * P.narrow
      const over = (P.lames - 1 - i) * 0.0055
      const len = i === 0 ? P.len + 0.012 : P.len
      const line = (x: number, k: number): P3[] => Array.from({ length: cols }, (_, j) => {
        const u = j / (cols - 1)
        const a = mix(-span, span, u)
        // (a little flatter than the arm, so the edges stand off it; the top lame carries a keel)
        const keel = i === 0 ? 0.006 * Math.max(0, 1 - Math.abs(u - 0.5) * 6) : 0
        return armAt(s, x, a, R(x, a * 0.65) + lift + over + k + 0.016 * Math.pow(Math.abs(a) / span, 2) + keel)
      })
      const grid = [0, 0.18, 0.5, 0.82, 1].map((k) => line(x0 - (i === 0 ? 0.012 : 0) + k * len, 0.009 * Math.sin(k * Math.PI * 0.9) + (k === 1 ? 0.004 : 0)))
      S.add(lameSlot, lameCol, false, (look) => S.g.plate(grid, look, hang, out, { thick: 0.0065, shade: (r) => [0.72, 0.96, 1.06, 1, 1.12][r] }))
      // the rolled lower edge
      S.add(SLOT.metal, c.trim, true, (look) => S.g.tube(grid[4], 0.0038, look, hang, { sides: 5 }))
      // rivets at both ends of the lame, and a pair in the middle of the top one
      const ends = i === 0 ? [2, cols - 3, 6, cols - 7] : [2, cols - 3]
      for (const j of ends) {
        const p = grid[2][j]
        S.add(SLOT.metal, c.trim, true, (look) => S.g.dome(p, out(p), 0.0055, 0.0045, look, hang, 6))
      }
      // the laces that hold it to the next
      if (i < P.lames - 1) for (const j of [5, cols - 6]) {
        const a = grid[3][j], b = grid[4][j]
        const q: P3 = [b[0] + s * 0.016, b[1] + (b[1] - a[1]) * 0.2, b[2] + (b[2] - a[2]) * 0.2]
        S.add(SLOT.cord, c.cord, true, (look) => S.g.tube([a, b, q], 0.0016, look, hang, { sides: 4 }))
      }
    }
    // the crest on the top lame, set toward the front
    const top = armAt(s, P.first + 0.02, 18, R(P.first + 0.02, 12) + lift + (P.lames - 1) * 0.0055 + 0.013)
    const n = out(top)
    crest(S, el, top, n, [s, 0, 0], 0.014, 0.003, c.trim, hang)
    // the strap round the arm under the last lame, with its buckle in front
    const sx = lastX + 0.014
    const around = Array.from({ length: 20 }, (_, j) => armAt(s, sx, j * 18, Math.min(GEAR.armR.max, Math.max(0.045, arm.r(sx, j * 18) * 0.82)) + 0.004))
    const hangArm = { [`upperarm${L}`]: 1 }
    strap(S, around, 0.015, SLOT.leather, c.strap, true, hangArm, (p) => [0, p[1] - ARM.y, p[2] - ARM.z], true)
    const bp = armAt(s, sx, 90, Math.min(GEAR.armR.max, Math.max(0.045, arm.r(sx, 90) * 0.82)) + 0.007)
    buckle(S, bp, [0, 0, 1], [0, 1, 0], 0.017, 0.02, c, hangArm)
  }
}

function bracers(S: Sculpt, m: Measured, el: GearElement, kind: 'shell' | 'splint'): void {
  const c = PALETTE[el]
  const fore = new Hull(
    m.body.of(/^(Coat|Tunic|Bracers|Wraps|HandWraps|Skin|Sleeve)/, (s) => Math.abs(s.p[0]) > 0.46 && Math.abs(s.p[0]) < 0.74 && shareOf(s, /lowerarm|cuff|hand/) > 0.4),
    roundArm, 0.46, 0.74, 0.02, 24, 1,
  )
  const raw = (x: number, a: number): number => Math.min(GEAR.foreR.max, Math.max(GEAR.foreR.min, fore.r(x, a)))
  // a flared cuff or a stray strap reaches far out at a few angles: each ring keeps to a little over its median, or the
  // splint would stand off the arm like a fin (built once, so a small table per ring is fine)
  const medians = new Map<number, number>()
  const median = (x: number): number => {
    const key = Math.round(x * 1000)
    let m = medians.get(key)
    if (m === undefined) {
      const rs = Array.from({ length: 20 }, (_, i) => raw(x, i * 18)).sort((p, q) => p - q)
      medians.set(key, (m = (rs[9] + rs[10]) / 2))
    }
    return m
  }
  const R = (x: number, a: number): number => Math.min(raw(x, a), median(x) + 0.008)
  const { from, to } = GEAR.bracer
  const lift = GEAR.lift.bracer
  const splintSlot: Slot = c.lames === 'leather' ? SLOT.metal : c.lames === 'metal' ? SLOT.metal : SLOT.lacquer
  const splintCol = c.lames === 'lacquer' ? c.lacquer : c.metal
  S.begin(kind === 'shell' ? 'bracers' : 'bracer-splints')
  for (const s of [-1, 1]) {
    const L = s > 0 ? '_l' : '_r'
    const hang = (p: P3): Record<string, number> => {
      const x = Math.abs(p[0])
      const u = 1 - smooth(0.42, 0.475, x), h = smooth(0.695, 0.735, x)
      return { [`upperarm${L}`]: u, [`lowerarm${L}`]: (1 - u) * (1 - h), [`hand${L}`]: h }
    }
    const out = (p: P3): P3 => [0, p[1] - ARM.y, p[2] - ARM.z]
    const around = Array.from({ length: 20 }, (_, i) => i * 18)
    const base = (x: number, a: number): number => R(x, a) + lift
    if (kind === 'shell') {
      const X = [from, from + 0.008, from + 0.03, (from + to) / 2, to - 0.025, to - 0.008, to]
      const flare = (x: number): number => mix(0.009, 0.002, (x - from) / (to - from))
      const grid = X.map((x, r) => around.map((a) => armAt(s, x, a, base(x, a) + flare(x) + (r === 0 || r === X.length - 1 ? -0.002 : 0.002))))
      S.add(SLOT.leather, c.leather, false, (look) => S.g.plate(grid, look, hang, out, { loop: true, thick: 0.005, shade: (r) => [0.75, 1.05, 1, 1, 1, 1.05, 0.75][r] }))
      // the lacing down the inside of the arm
      const zig: P3[] = []
      for (let i = 0; i <= 10; i++) {
        const x = mix(from + 0.012, to - 0.012, i / 10)
        const a = 180 + (i % 2 ? 11 : -11)
        zig.push(armAt(s, x, a, base(x, a) + flare(x) + 0.004))
      }
      S.add(SLOT.cord, c.cord, true, (look) => S.g.tube(zig, 0.0013, look, hang, { sides: 4 }))
      // straps with buckles toward the thumb side
      for (const x of [from + 0.045, to - 0.035]) {
        const ring = around.map((a) => armAt(s, x, a, base(x, a) + flare(x) + 0.004))
        strap(S, ring, 0.012, SLOT.leather, c.strap, true, hang, out, true, 0.003)
        buckle(S, armAt(s, x, 90, base(x, 90) + flare(x) + 0.006), out(armAt(s, x, 90, 0.05)), [s, 0, 0], 0.015, 0.016, c, hang)
      }
    } else {
      const x = (from + to) / 2
      const ring = around.map((a) => armAt(s, x, a, base(x, a) + 0.003))
      strap(S, ring, 0.013, SLOT.leather, c.strap, false, hang, out, true, 0.003)
    }
    // the splint along the outside of the forearm, with a ridge, a rim and four rivets
    const xs = [from + 0.01, from + 0.04, (from + to) / 2, to - 0.035, to - 0.012]
    const as = kind === 'shell' ? [-40, -20, 0, 20, 40] : [-30, -15, 0, 15, 30]
    const rise = kind === 'shell' ? 0.011 : 0.003
    const grid = xs.map((x, r) => as.map((a, k) => armAt(s, x, a * (r === 0 || r === 4 ? 0.85 : 1), base(x, a) + rise + (k === 2 ? 0.004 : 0))))
    S.add(splintSlot, splintCol, false, (look) => S.g.plate(grid, look, hang, out, { thick: 0.004, shade: (r, k) => (k === 2 ? 1.15 : 1) * (r === 0 || r === 4 ? 1.1 : 1) }))
    const rim = [...grid[0], ...grid.slice(1, -1).map((r) => r[4]), ...grid[4].slice().reverse(), ...grid.slice(1, -1).reverse().map((r) => r[0])]
    S.add(SLOT.metal, c.trim, true, (look) => S.g.tube(rim, 0.0022, look, hang, { loop: true, sides: 4 }))
    for (const [r, k] of [[1, 1], [1, 3], [3, 1], [3, 3]]) {
      const p = grid[r][k]
      S.add(SLOT.metal, c.trim, true, (look) => S.g.dome(p, out(p), 0.0042, 0.0036, look, hang, 6))
    }
  }
}

function cuffs(S: Sculpt, m: Measured, el: GearElement): void {
  const c = PALETTE[el]
  const lx = m.body.joints.get('calf_l')?.[0] ?? 0.114
  const lz = -0.045
  const at = (p: P3): [number, number, number] => {
    const x = Math.abs(p[0]) - lx
    return [p[1], (Math.atan2(x, p[2] - lz) * 180) / Math.PI, Math.sqrt(x * x + (p[2] - lz) * (p[2] - lz))]
  }
  const legParts = /^(Boots|BootsStraps|BootsBuckles|ShinWraps|Trousers|TrousersPanels)/
  const leg = new Hull(m.body.of(legParts, (s) => s.p[1] < 0.66 && s.p[1] > 0.06 && shareOf(s, /calf|foot/) > 0.4), at, 0.06, 0.66, 0.02, 32)
  const boots = m.body.of(/^Boots$/, (s) => shareOf(s, /calf/) > 0.4)
  if (boots.length < 20) return
  S.begin('boot-cuffs')
  for (const s of [-1, 1]) {
    const own = boots.filter((v) => Math.sign(v.p[0]) === s)
    if (own.length < 10) continue
    // the top of the boot: high but not its highest stray corner
    const ys = own.map((v) => v.p[1]).sort((a, b) => a - b)
    const top = Math.min(0.5, ys[Math.floor(ys.length * 0.97)])
    const L = s > 0 ? '_l' : '_r'
    const hang = { [`calf${L}`]: 1 }
    const out = (p: P3): P3 => [p[0] - s * lx, 0, p[2] - lz]
    const P = (y: number, a: number, k: number): P3 => {
      const r = Math.min(GEAR.legR.max, Math.max(GEAR.legR.min, leg.r(y, a))) + GEAR.lift.cuff + k
      return [s * (lx + Math.sin(a * DEG) * r), y, lz + Math.cos(a * DEG) * r]
    }
    const T = GEAR.cuff.tall
    const cols = 22
    const ring = (y: number, k: number): P3[] => Array.from({ length: cols }, (_, j) => P(y, (j / cols) * 360, k))
    const grid = [ring(top + 0.006, 0.004), ring(top - 0.004, 0.006), ring(top - T * 0.5, 0.004), ring(top - T + 0.006, 0.003), ring(top - T, -0.001)]
    S.add(SLOT.leather, c.strap, false, (look) => S.g.plate(grid, look, hang, out, { loop: true, thick: 0.004, shade: (r) => [1.1, 1, 0.92, 0.85, 0.7][r] }))
    S.add(SLOT.leather, c.leather, true, (look) => S.g.tube(ring(top + 0.006, 0.006), GEAR.cuff.roll, look, hang, { loop: true, sides: 5 }))
    // a strap down the outside with its buckle, and stitching round the fold
    const side = [0, 0.33, 0.66, 1].map((u) => P(top - 0.006 - u * (T - 0.008), 90, 0.009))
    strap(S, side, 0.011, SLOT.leather, c.leather, true, hang, out, false, 0.003)
    buckle(S, P(top - T * 0.55, 90, 0.012), out(P(top - T * 0.55, 90, 0.01)), [0, 1, 0], 0.014, 0.012, c, hang)
    S.add(SLOT.cord, c.cord, true, (look) => S.g.tube(ring(top - T + 0.009, 0.0062), 0.001, look, hang, { loop: true, sides: 3 }))
  }
}

function collar(S: Sculpt, m: Measured, el: GearElement): void {
  const c = PALETTE[el]
  const { trunk } = m
  // round the neck's own foot (the neck bone's joint), never a fixed height: lower down it would be inside the chest
  const ny = m.body.joints.get('neck_01')?.[1] ?? 1.47
  const low = ny - GEAR.collar.below, high = ny + GEAR.collar.above
  // (the throat and the neck's sides, read straight off the skin over the collar's own height: the trunk's hull leaves
  // out what the head carries, and in front, where the collar opens, that is what it has to stand on)
  const throat: P3[] = []
  for (const s of m.body.skin) {
    if (/^(Hair|Brows|Lashes|Eyes|Head)/.test(s.part)) continue
    const p = s.p as P3
    if (p[1] < low - 0.005 || p[1] > high + 0.015 || Math.abs(p[0]) > 0.3 || Math.sqrt(p[0] * p[0] + p[2] * p[2]) > 0.15) continue
    throat.push(p)
  }
  const skinAt = (a: number): number => {
    let r = 0
    for (const p of throat) {
      // (round the collar's own middle, as `turned` places it)
      const z = p[2] - ZC
      const d = Math.atan2(p[0], z) - a * DEG
      if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > 0.22) continue
      r = Math.max(r, Math.sqrt(p[0] * p[0] + z * z))
    }
    return r
  }
  // (the reach of whatever the neck wears there, at the wider of the two heights, so it stands on it all round)
  const neck = (a: number): number => Math.min(0.125, Math.max(0.055, trunk.r(low, a), trunk.r(high, a), skinAt(a))) + GEAR.lift.collar
  const hang = (p: P3): Record<string, number> => {
    const k = smooth(low + 0.02, high + 0.02, p[1]) * 0.35
    return { spine_03: 1 - k, neck_01: k }
  }
  const out = (p: P3): P3 => [p[0], 0.2, p[2] + 0.01]
  // open in front, round the back
  const a0 = 32, a1 = 328
  const cols = 25
  const line = (y: number, flare: number): P3[] => Array.from({ length: cols }, (_, j) => {
    const a = mix(a0, a1, j / (cols - 1))
    const back = Math.max(0, -Math.cos(a * DEG))
    return turned(y + back * 0.012, a, neck(a) + flare)
  })
  S.begin('collar')
  const grid = [line(low, 0.012), line(low + 0.02, 0.006), line(high - 0.012, 0.004), line(high, 0.008)]
  S.add(SLOT.lacquer, c.lacquer, false, (look) => S.g.plate(grid, look, hang, out, { thick: 0.005, shade: (r) => [0.7, 0.95, 1.05, 1.15][r] }))
  S.add(SLOT.metal, c.trim, false, (look) => S.g.tube(grid[3], 0.0032, look, hang, { sides: 5 }))
  // a stitched line along the middle, and a clasp disc at each front end
  S.add(SLOT.cord, c.cord, true, (look) => S.g.tube(line((low + high) / 2 + 0.004, 0.0105), 0.0011, look, hang, { sides: 3 }))
  for (const j of [0, cols - 1]) {
    const p = grid[1][j]
    const q = grid[2][j]
    const mid: P3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]
    S.add(SLOT.metal, c.trim, true, (look) => S.g.dome(mid, out(mid), 0.009, 0.005, look, hang, 10))
  }
}

/** Where on the back a point (x, y) stands clear of the trunk and all it wears: z, negative. */
function clearBehind(trunk: Hull, x: number, y: number, r: number): number {
  for (let z = -0.04; z > -0.45; z -= 0.004) {
    const a = Math.atan2(x, z + 0.02) / DEG
    const d = Math.sqrt(x * x + (z + 0.02) * (z + 0.02))
    if (d > trunk.r(y, a) + r) return z
  }
  return -0.45
}

function blade(S: Sculpt, m: Measured, el: GearElement): void {
  const c = PALETTE[el]
  const B = GEAR.blade
  const t = B.tilt * DEG
  const d: P3 = [Math.cos(t), -Math.sin(t), 0]
  const y0 = m.waist + 0.035
  const guardX = -0.06
  const along = (u: number, z: number): P3 => [guardX + d[0] * u, y0 + d[1] * u, z]
  // one depth for the whole blade: clear of the back everywhere along it
  const sheathR = 0.0165
  let z = 0
  for (let u = -B.grip; u <= B.sheath; u += 0.02) {
    const p = along(u, 0)
    z = Math.min(z, clearBehind(m.trunk, p[0], p[1], sheathR + B.back))
  }
  const hang = SPINE([0, y0, 0])
  S.begin('blade')
  const N = 14
  const sheath = Array.from({ length: N }, (_, i) => along(0.012 + (i / (N - 1)) * (B.sheath - 0.012), z))
  S.add(SLOT.lacquer, c.lacquer, false, (look) => S.g.tube(sheath, (i) => sheathR * mix(1, 0.8, i / (N - 1)), look, hang, { sides: 9 }))
  // the throat and the chape in metal, the chape capped
  S.add(SLOT.metal, c.trim, false, (look) => S.g.tube([along(0.006, z), along(0.03, z)], sheathR + 0.0018, look, hang, { sides: 9 }))
  S.add(SLOT.metal, c.metal, false, (look) => S.g.tube([along(B.sheath - 0.035, z), along(B.sheath - 0.002, z)], sheathR * 0.82 + 0.0016, look, hang, { sides: 9 }))
  S.add(SLOT.metal, c.metal, true, (look) => S.g.dome(along(B.sheath - 0.002, z), d, sheathR * 0.82 + 0.0016, 0.008, look, hang, 9))
  // the guard: a lens of metal across the axis
  S.add(SLOT.metal, c.trim, false, (look) => {
    S.g.dome(along(0.004, z), d, 0.028, 0.004, look, hang, 14)
    S.g.dome(along(0.002, z), [-d[0], -d[1], -d[2]], 0.028, 0.004, look, hang, 14)
  })
  // the grip, its wrap crossing over it, the pommel
  const grip = [0, 0.33, 0.66, 1].map((k) => along(-0.004 - k * B.grip, z))
  S.add(SLOT.leather, c.leather, false, (look) => S.g.tube(grip, (i) => 0.0122 - i * 0.0006, look, hang, { sides: 8 }))
  for (const phase of [0, Math.PI]) {
    const helix: P3[] = []
    const A = new THREE.Vector3(0, 0, 1)
    const Bv = new THREE.Vector3().crossVectors(new THREE.Vector3(...d), A).normalize()
    for (let i = 0; i <= 24; i++) {
      const u = i / 24
      const ang = phase + u * Math.PI * 7
      const c0 = along(-0.008 - u * (B.grip - 0.012), z)
      const r = 0.0132
      helix.push([c0[0] + (A.x * Math.cos(ang) + Bv.x * Math.sin(ang)) * r, c0[1] + (A.y * Math.cos(ang) + Bv.y * Math.sin(ang)) * r, c0[2] + (A.z * Math.cos(ang) + Bv.z * Math.sin(ang)) * r])
    }
    S.add(SLOT.cord, c.cord, true, (look) => S.g.tube(helix, 0.0016, look, hang, { sides: 4 }))
  }
  const end = along(-B.grip - 0.004, z)
  S.add(SLOT.metal, c.trim, false, (look) => S.g.dome(end, [-d[0], -d[1], -d[2]], 0.0142, 0.009, look, hang, 9))
  // two hangers from the belt down to the scabbard
  for (const u of [0.05, 0.2]) {
    const p = along(u, z)
    const ring = Array.from({ length: 12 }, (_, i) => {
      const ang = (i / 12) * Math.PI * 2
      const A = new THREE.Vector3(0, 0, 1)
      const Bv = new THREE.Vector3().crossVectors(new THREE.Vector3(...d), A).normalize()
      const r = sheathR + 0.0032
      return [p[0] + (A.x * Math.cos(ang) + Bv.x * Math.sin(ang)) * r, p[1] + (A.y * Math.cos(ang) + Bv.y * Math.sin(ang)) * r, p[2] + (A.z * Math.cos(ang) + Bv.z * Math.sin(ang)) * r] as P3
    })
    S.add(SLOT.leather, c.strap, true, (look) => S.g.tube(ring, 0.0028, look, hang, { loop: true, sides: 4 }))
    const top: P3 = [p[0], Math.max(p[1] + 0.02, m.waist), clearBehind(m.trunk, p[0], Math.max(p[1] + 0.02, m.waist), 0.006)]
    S.add(SLOT.leather, c.strap, true, (look) => S.g.tube([[p[0], p[1] + sheathR, p[2] + 0.004], [(p[0] + top[0]) / 2, (p[1] + sheathR + top[1]) / 2, (p[2] + top[2]) / 2 - 0.003], top], 0.0035, look, hang, { sides: 4 }))
  }
}

/** Every piece the plan asks for, fitted to this body. Null when the body is not one gear can be fitted to. */
export function sculpt(body: BodyShape, el: GearElement, plan: Plan, bones: readonly string[]): Sculpted | null {
  if (!body.fits) return null
  const m = measure(body)
  const S = new Sculpt()
  if (plan.belt) belt(S, m, el, plan)
  if (plan.pauldrons) pauldrons(S, m, el)
  if (plan.bracers) bracers(S, m, el, plan.bracers)
  if (plan.cuffs) cuffs(S, m, el)
  if (plan.collar) collar(S, m, el)
  if (plan.blade) blade(S, m, el)
  return S.finish(bones)
}
