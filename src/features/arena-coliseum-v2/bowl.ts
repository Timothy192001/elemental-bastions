// The coliseum's stone: seats, stairs, gates, arcade and fire bowls in one geometry and one draw call. Shade in the corners
// is in the vertex colours; the fires' light is worked out in the shader (fire.ts), so no light is added to the scene.
import * as THREE from 'three'
import { surfaceTextures } from '../../art/surface-textures.ts'
import { makeRng } from '../../bases/core/index.ts'
import { STAND, type Bay } from '../arena-crowd-atmosphere/rules.ts'
import { FIRELIGHT_GLSL, type Fires } from './fire.ts'
import { BOWL, CORNER, UPPER, fallen, firePlaces, hangBanners, levels, ringPieces, stairs, type Levels, type Piece } from './plan.ts'

type V3 = readonly [number, number, number]
/** [distance out, height, shade] */
type Point = readonly [number, number, number?]

/** metres a picture of the stone covers */
const TILE = 4.8
const STONE: V3 = [1.95, 1.7, 1.36]
const WORN: V3 = [2.15, 1.9, 1.54]
const IRON: V3 = [0.34, 0.25, 0.17]
const DEEP: V3 = [0.16, 0.13, 0.11]

export class Mason {
  readonly at: number[] = []
  readonly normal: number[] = []
  readonly uv: number[] = []
  readonly colour: number[] = []
  readonly index: number[] = []
  private readonly rnd = makeRng(3391)

  /** a little lighter or darker, block by block */
  tone(k = 0.16): number {
    return 1 - k / 2 + this.rnd() * k
  }

  /** Corners counter-clockwise as seen from where `n` points; a shade for each. */
  quad(p: readonly [V3, V3, V3, V3], n: V3 | readonly [V3, V3, V3, V3], uv: readonly number[], c: V3, shade: readonly [number, number, number, number]): void {
    const first = this.at.length / 3
    p.forEach((q, i) => {
      this.at.push(...q)
      this.normal.push(...((typeof n[0] === 'number' ? n : n[i]) as V3))
      this.colour.push(c[0] * shade[i], c[1] * shade[i], c[2] * shade[i])
    })
    for (const v of uv) this.uv.push(v / TILE)
    this.index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }

  /** A profile swept from `a0` to `a1`; it goes outwards and up, its face is on the court's side. */
  sweep(a0: number, a1: number, line: readonly Point[], c: V3, k = CORNER): void {
    let run = 0
    const tone = this.tone()
    for (let i = 0; i + 1 < line.length; i++) {
      const [r0, y0, s0 = 1] = line[i]
      const [r1, y1, s1 = 1] = line[i + 1]
      const long = Math.hypot(r1 - r0, y1 - y0)
      if (long < 1e-4) continue
      const nr = -(y1 - y0) / long
      const ny = (r1 - r0) / long
      const [q0, q1] = [[Math.sin(a0), Math.cos(a0)], [Math.sin(a1), Math.cos(a1)]]
      const p = (q: number[], r: number, y: number): V3 => [q[0] * r * k, y, q[1] * r * k]
      const n = (q: number[]): V3 => [q[0] * nr, ny, q[1] * nr]
      const u = (a: number): number => a * 40
      const own = tone * this.tone(0.1)
      this.quad([p(q0, r0, y0), p(q0, r1, y1), p(q1, r1, y1), p(q1, r0, y0)], [n(q0), n(q0), n(q1), n(q1)],
        [u(a0), run, u(a0), run + long, u(a1), run + long, u(a1), run], c, [s0 * own, s1 * own, s1 * own, s0 * own])
      run += long
    }
  }

  /** A box: its middle `d` out along `a` and `x` to its side. No underside, and no back. `sides`: shade of a narrow one's
   *  sides, which the sun would make a white line a pixel wide. */
  box(a: number, d: number, x: number, y0: number, y1: number, wide: number, deep: number, c: V3, foot = 0.7, sides = 1): void {
    const [s, k] = [Math.sin(a), Math.cos(a)]
    const p = (px: number, y: number, pd: number): V3 => [s * (d + pd) + k * (x + px), y, k * (d + pd) - s * (x + px)]
    const [w, t] = [wide / 2, deep / 2]
    const own = this.tone()
    const h = y1 - y0
    const lit: [number, number, number, number] = [foot * own, own, own, foot * own]
    const dim: [number, number, number, number] = [lit[0] * sides, lit[1] * sides, lit[2] * sides, lit[3] * sides]
    this.quad([p(-w, y0, -t), p(-w, y1, -t), p(w, y1, -t), p(w, y0, -t)], [-s, 0, -k], [x, 0, x, h, x + wide, h, x + wide, 0], c, lit)
    this.quad([p(w, y0, -t), p(w, y1, -t), p(w, y1, t), p(w, y0, t)], [k, 0, -s], [0, 0, 0, h, deep, h, deep, 0], c, dim)
    this.quad([p(-w, y0, t), p(-w, y1, t), p(-w, y1, -t), p(-w, y0, -t)], [-k, 0, s], [0, 0, 0, h, deep, h, deep, 0], c, dim)
    this.quad([p(-w, y1, -t), p(-w, y1, t), p(w, y1, t), p(w, y1, -t)], [0, 1, 0], [0, 0, 0, deep, wide, deep, wide, 0], c, [own, own, own, own])
  }

  /** A piece of wall with an arch through it: `half` its half width, `spring` where it begins to curve, `deep` to the dark. */
  arch(a: number, d: number, x: number, y0: number, y1: number, wide: number, half: number, spring: number, deep: number, c: V3): void {
    const [s, k] = [Math.sin(a), Math.cos(a)]
    const p = (px: number, y: number, pd = 0): V3 => [s * (d + pd) + k * (x + px), y, k * (d + pd) - s * (x + px)]
    const n: V3 = [-s, 0, -k]
    const own = this.tone()
    const w = wide / 2
    const face = (xa: number, xb: number, ya: number, yb: number, top: number): void =>
      this.quad([p(xa, ya), p(xa, top), p(xb, top), p(xb, yb)], n, [x + xa, ya, x + xa, top, x + xb, top, x + xb, yb], c, [own * 0.85, own, own, own * 0.85])
    face(-w, -half, y0, y0, y1)
    face(half, w, y0, y0, y1)
    // round the opening: its foot, its curve, its foot
    const rim: [number, number][] = [[-half, y0]]
    for (let i = 0; i <= 8; i++) rim.push([-Math.cos((i / 8) * Math.PI) * half, y0 + spring + Math.sin((i / 8) * Math.PI) * half])
    rim.push([half, y0])
    for (let i = 0; i + 1 < rim.length; i++) {
      const [xa, ya] = rim[i]
      const [xb, yb] = rim[i + 1]
      if (xb - xa > 1e-4) face(xa, xb, ya, yb, y1)
      const long = Math.hypot(xb - xa, yb - ya)
      const [tx, ty] = [(xb - xa) / long, (yb - ya) / long]
      this.quad([p(xa, ya, deep), p(xa, ya), p(xb, yb), p(xb, yb, deep)], [k * ty, -tx, -s * ty], [0, ya, deep, ya, deep, ya + long, 0, ya + long], c, [0.12, 0.72 * own, 0.72 * own, 0.12])
    }
    const high = y0 + spring + half
    this.quad([p(-half, y0, deep), p(-half, high, deep), p(half, high, deep), p(half, y0, deep)], n, [0, 0, 0, high - y0, half * 2, high - y0, half * 2, 0], DEEP, [0.6, 0.25, 0.25, 0.6])
    this.box(a, d - 0.05, x, high - 0.06, high + 0.5, 0.42, 0.16, WORN, 0.9)
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3))
    g.setIndex(this.index)
    return g
  }
}

/** Seats from (d, y): somewhere to walk, the bench, and on to the next. Ends at the last one's back. */
function seats(d: number, y: number, rows: number, depth: number, rise: number): Point[] {
  const out: Point[] = []
  for (let i = 0; i < rows; i++) {
    const [r, f] = [d + i * depth, y + i * rise]
    out.push([r, f, 0.8], [r + depth * BOWL.tread, f, 0.26], [r + depth * BOWL.tread, f + BOWL.bench - 0.09, 0.8], [r + depth * BOWL.tread - 0.04, f + BOWL.bench - 0.08, 0.5], [r + depth * BOWL.tread - 0.04, f + BOWL.bench, 1.35], [r + depth, f + BOWL.bench, 0.42])
  }
  return out
}

/** room before a box's front (m) */
const BOX = 0.6

/** One lower stand's bay: the wall before it, its rows, and up to the walkway. */
function lowerBay(m: Mason, bay: Bay, p: Piece, l: Levels, left: number, right: number): void {
  const foot = bay.foot - 0.5
  const { from, depth, rise } = STAND
  const { y, rows } = bay
  // (a box starts a little behind the last row: the front rows' tall pennants stand there)
  const box = from + rows * depth + (rows < STAND.rows ? BOX : 0)
  m.sweep(p.a0, p.a1, [[from - 0.42, foot, 0.4], [from - 0.42, bay.foot + 0.42, 0.8], [from - 0.3, bay.foot + 0.5, 0.9], [from - 0.3, y + 0.58, 0.85], [from - 0.42, y + 0.62, 0.6], [from - 0.42, y + 0.84], [from + 0.02, y + 0.84], [from + 0.02, y, 0.5]], STONE)
  m.sweep(p.a0, p.a1, [...seats(from, y, rows, depth, rise), ...(rows < STAND.rows ? [[box, y + (rows - 1) * rise + BOWL.bench, 0.4]] as Point[] : []), [box, l.walk, 1], [BOWL.wall, l.walk, 0.9]], STONE)
  // the ends: the sides of the rows, wherever the neighbour does not go up as far
  const end = (a: number, side: number, next: number): void => {
    const [s, k] = [Math.sin(a), Math.cos(a)]
    const n: V3 = [k * side, 0, -s * side]
    const q = (r: number, h: number): V3 => [s * r * CORNER, h, k * r * CORNER]
    const face = (r0: number, r1: number, h0: number, h1: number): void => {
      if (h1 <= h0) return
      const c: [V3, V3, V3, V3] = [q(r0, h0), q(r0, h1), q(r1, h1), q(r1, h0)]
      const uv = [r0, h0, r0, h1, r1, h1, r1, h0]
      const lit: [number, number, number, number] = [0.6, 0.95, 0.95, 0.6]
      if (side > 0) m.quad(c, n, uv, STONE, lit)
      else m.quad([c[3], c[2], c[1], c[0]], n, [r1, h0, r1, h1, r0, h1, r0, h0], STONE, lit)
    }
    if (next < 0) face(from - 0.42, from + 0.02, foot, y + 0.84)
    for (let i = 0; i < STAND.rows; i++) {
      const [r, f] = [from + i * depth, y + i * rise]
      const own = i < rows ? f : l.walk
      if (next < 0) {
        face(r, r + depth, foot, own)
        if (i < rows) face(r + depth * BOWL.tread, r + depth, f, f + BOWL.bench)
      } else if (i >= rows && i < next) face(Math.max(r, box), r + depth, f, l.walk)
    }
  }
  end(p.a0, -1, left)
  end(p.a1, 1, right)
}

/** The arcade over the last row, or what is left of it. */
function arcade(m: Mason, p: Piece, l: Levels): void {
  const [mid, half] = [(p.a0 + p.a1) / 2, (p.a1 - p.a0) / 2]
  const R = UPPER.to * CORNER
  const [wide, d] = [2 * R * Math.sin(half), R * Math.cos(half)]
  const n = Math.max(1, Math.round(wide / BOWL.arch))
  const one = wide / n
  const y0 = l.last + BOWL.bench
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5 - n / 2) * one
    if (fallen(mid + Math.atan2(x, d))) {
      for (let j = 0; j < 4; j++) {
        const high = 0.5 + 2.6 * (m.tone(1) - 0.5) ** 2 + (j === 0 ? 1.1 * (m.tone(1) - 0.5) : 0)
        m.box(mid, d + 0.55, x + ((j + 0.5) / 4 - 0.5) * one, y0, y0 + high, one / 4, 1.1, STONE)
      }
      continue
    }
    m.arch(mid, d, x, y0, l.top, one, 1.12, 2.35, 1.3, STONE)
    // a half column between two arches, with its foot and head
    const side = x - one / 2
    m.box(mid, d - 0.05, side, y0, l.top - 0.35, 0.52, 0.42, WORN, 0.75, 0.3)
    m.box(mid, d - 0.09, side, l.top - 0.62, l.top - 0.3, 0.72, 0.56, WORN, 0.7, 0.4)
    m.box(mid, d - 0.09, side, y0, y0 + 0.3, 0.72, 0.56, WORN, 0.7, 0.4)
  }
  if (!fallen(p.a0) && !fallen(p.a1)) m.sweep(p.a0, p.a1, [[UPPER.to, l.top - 0.3, 0.5], [UPPER.to - 0.5, l.top - 0.08, 0.7], [UPPER.to - 0.5, l.top + 0.3], [UPPER.to - 0.3, l.top + 0.34, 0.9], [UPPER.to - 0.3, l.top + 0.62], [UPPER.to + 1.4, l.top + 0.62]], WORN)
}

/** A gate's front: three arches, the middle one barred, and a plain bay with a banner at each side. */
function gateBay(m: Mason, p: Piece, l: Levels, foot: number): void {
  const [mid, half] = [(p.a0 + p.a1) / 2, (p.a1 - p.a0) / 2]
  const R = BOWL.wall * CORNER
  const [wide, d] = [2 * R * Math.sin(half), R * Math.cos(half)]
  const far = Math.abs(p.i - (BOWL.gate - 1) / 2)
  if (far > 1) return m.sweep(p.a0, p.a1, [[BOWL.wall, foot, 0.45], [BOWL.wall, l.walk, 1]], STONE)
  const [w, spring] = far ? [1.05, 2.5 - foot] : [1.5, 2.9 - foot]
  m.arch(mid, d, 0, foot, l.walk, wide, w, spring, 3, STONE)
  if (far) return
  for (let i = -3; i <= 3; i++) m.box(mid, d + 1, i * 0.42, foot + 1.9, foot + spring + w, 0.09, 0.09, IRON, 1)
  for (const y of [2.1, 2.9, 3.7]) m.box(mid, d + 0.97, 0, foot + y, foot + y + 0.1, w * 2, 0.09, IRON, 1)
}

export function buildBowl(bays: readonly Bay[]): THREE.BufferGeometry {
  const m = new Mason()
  const l = levels(bays)
  const pieces = ringPieces()
  const foot = Math.min(...bays.map((b) => b.foot)) - 0.6
  const bayAt = (p: Piece): Bay | undefined => p.kind === 'stand' ? bays.find((b) => Math.abs(b.a - (p.a0 + p.a1) / 2) < 0.01) : undefined
  // (a stand that is missing altogether, behind a ruin, is a plain wall)
  const rowsAt = (p: Piece): number => bayAt(p)?.rows ?? -1
  pieces.forEach((p, i) => {
    const bay = bayAt(p)
    if (bay) lowerBay(m, bay, p, l, rowsAt(pieces[(i + pieces.length - 1) % pieces.length]), rowsAt(pieces[(i + 1) % pieces.length]))
    else if (p.kind === 'gate') gateBay(m, p, l, foot)
    else m.sweep(p.a0, p.a1, [[BOWL.wall, foot, 0.45], [BOWL.wall, l.walk]], STONE)
    // the walkway with its parapet, the wall over it, the upper rows
    const w = BOWL.wall
    m.sweep(p.a0, p.a1, [[w, l.walk - 0.3, 0.7], [w - 0.14, l.walk - 0.22, 0.8], [w - 0.14, l.walk, 0.6], [w - 0.02, l.walk + 0.02, 0.3], [w - 0.02, l.walk + BOWL.parapet], [w + 0.3, l.walk + BOWL.parapet], [w + 0.3, l.walk, 0.5],
      [UPPER.from, l.walk, 0.5], [UPPER.from, l.first + 0.36, 1], [UPPER.from + 0.2, l.first + 0.36], [UPPER.from + 0.2, l.first, 0.5]], WORN)
    m.sweep(p.a0, p.a1, [...seats(UPPER.from, l.first, BOWL.rows, BOWL.depth, BOWL.rise), [UPPER.to + 1.6, l.last + BOWL.bench, 0.5]], STONE)
    arcade(m, p, l)
  })
  // stairs up the upper tier, worn pale
  for (const a of stairs()) for (let r = 0; r < BOWL.rows; r++) {
    const [d, y] = [UPPER.from + r * BOWL.depth, l.first + r * BOWL.rise]
    m.box(a, d + 0.32, 0, y, y + 0.06, BOWL.stair * 2, 0.62, WORN)
    m.box(a, d + 0.9, 0, y, y + BOWL.bench + 0.03, BOWL.stair * 2, 0.66, WORN, 0.6)
  }
  // iron bowls for the fires, on stone or on a bracket, and the rods the long banners hang from
  for (const f of firePlaces(l)) {
    const [a, d] = [Math.atan2(f.x, f.z), Math.hypot(f.x, f.z)]
    m.box(a, d, 0, f.y - 0.3 * f.size, f.y, 0.85 * f.size, 0.85 * f.size, IRON, 0.6)
    m.box(a, d, 0, f.y - 0.62 * f.size, f.y - 0.3 * f.size, 0.4 * f.size, 0.4 * f.size, IRON, 0.8)
  }
  for (const b of hangBanners(bays)) if (b.long) m.box(b.yaw - Math.PI, Math.hypot(b.x, b.z), 0, b.y - 0.03, b.y + 0.07, b.wide + 0.4, 0.1, IRON, 1)
  return m.done()
}

export class Bowl {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

  constructor(bays: readonly Bay[], fires: Fires) {
    const { map, normalMap, roughnessMap } = surfaceTextures('ashlar', 219)
    roughnessMap.dispose() // (one more texture to read for a wall that is dull all over)
    const material = new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.94, metalness: 0, vertexColors: true })
    fires.into(material, 'ebcv-stone', (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vStoneAt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStoneAt = position;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vStoneAt;\n${FIRELIGHT_GLSL}`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ebcvFirelight(vStoneAt, inverseTransformDirection(normal, viewMatrix));')
    })
    this.mesh = new THREE.Mesh(buildBowl(bays), material)
    this.mesh.name = 'coliseum-stone'
    this.mesh.frustumCulled = false // (all round the court)
    this.mesh.matrixAutoUpdate = false
  }

  dispose(): void {
    const { geometry, material } = this.mesh
    this.mesh.removeFromParent()
    geometry.dispose()
    material.map?.dispose()
    material.normalMap?.dispose()
    material.dispose()
  }
}
