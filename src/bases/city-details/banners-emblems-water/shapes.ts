// Masonry and metalwork: mouldings, turned bowls, tubes, cast emblems, and `Parts`, which joins everything solid of a
// landmark into one mesh with one material (colour, roughness, metal, glow and grain travel per corner).
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FactionId, Rng } from '../../core/index.ts'
import { emblemShapes, glyphStrokes, type Pt } from './emblems.ts'
import { sculpt, smax, type Solid } from './sculpt.ts'

/** What a part is made of. `grain`: how much of the carved-stone relief shows (1 stone, 0 polished). */
export interface Finish {
  color: number
  rough: number
  metal?: number
  glow?: number
  grain?: number
}

export type Profile = readonly (readonly [radius: number, y: number])[]

const UP = new THREE.Vector3(0, 1, 0)

function geometry(pos: number[], normal: number[] | null, index: number[]): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  if (normal) g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setIndex(index)
  if (!normal) {
    const flat = g.toNonIndexed()
    g.dispose()
    g = flat
    g.computeVertexNormals()
  }
  return g
}

/** A many-sided plan with its corners cut, one unit from the middle to each side; the first side looks along +z. */
export function plan(sides: number, cut = 0.08): Pt[] {
  const out: Pt[] = []
  const r = 1 / Math.cos(Math.PI / sides)
  const at = (i: number): Pt => {
    const a = ((i - 0.5) / sides) * Math.PI * 2
    return [Math.sin(a) * r, Math.cos(a) * r]
  }
  for (let i = 0; i < sides; i++) {
    const c = at(i)
    if (cut <= 0) {
      out.push(c)
      continue
    }
    const a = at(i - 1)
    const b = at(i + 1)
    out.push([c[0] + (a[0] - c[0]) * cut, c[1] + (a[1] - c[1]) * cut], [c[0] + (b[0] - c[0]) * cut, c[1] + (b[1] - c[1]) * cut])
  }
  return out
}

/** A plan run up a profile, every face flat and every edge crisp. Closed at both ends. */
export function loft(shape: readonly Pt[], profile: Profile, bottom = false): THREE.BufferGeometry {
  const pos: number[] = []
  const index: number[] = []
  const n = shape.length
  for (const [r, y] of profile) for (const [x, z] of shape) pos.push(x * r, y, z * r)
  for (let k = 0; k < profile.length - 1; k++) {
    for (let i = 0; i < n; i++) {
      const a = k * n + i
      const b = k * n + ((i + 1) % n)
      index.push(a, b, b + n, a, b + n, a + n)
    }
  }
  const cap = (k: number, up: boolean): void => {
    if (profile[k][0] < 1e-4) return
    for (let i = 1; i < n - 1; i++) {
      if (up) index.push(k * n, k * n + i, k * n + i + 1)
      else index.push(k * n, k * n + i + 1, k * n + i)
    }
  }
  cap(profile.length - 1, true)
  if (bottom) cap(0, false)
  return geometry(pos, null, index)
}

/** Turned on a wheel: smooth round, creased only where the profile turns sharply. `lobes` scallop it as it widens. */
export function turned(profile: Profile, seg: number, lobes?: { n: number; amp: number }): THREE.BufferGeometry {
  const pos: number[] = []
  const normal: number[] = []
  const index: number[] = []
  const dir = profile.slice(1).map(([r, y], i) => {
    const dr = r - profile[i][0]
    const dy = y - profile[i][1]
    const l = Math.hypot(dr, dy) || 1
    return [dy / l, -dr / l] as const
  })
  const edge = (i: number, own: number): readonly [number, number] => {
    const a = dir[own]
    const b = dir[own === i ? i - 1 : i]
    if (!b || a[0] * b[0] + a[1] * b[1] < 0.72) return a
    const l = Math.hypot(a[0] + b[0], a[1] + b[1])
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]
  }
  for (let k = 0; k < profile.length - 1; k++) {
    const base = pos.length / 3
    for (const i of [k, k + 1]) {
      const [r, y] = profile[i]
      const [nr, ny] = edge(i, k)
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2
        const wave = lobes ? 1 + lobes.amp * Math.cos(a * lobes.n) : 1
        const slope = lobes ? (lobes.amp * lobes.n * Math.sin(a * lobes.n)) / wave : 0
        const sin = Math.sin(a)
        const cos = Math.cos(a)
        pos.push(sin * r * wave, y, cos * r * wave)
        const nx = sin * nr + cos * nr * slope
        const nz = cos * nr - sin * nr * slope
        const l = Math.hypot(nx, ny, nz) || 1
        normal.push(nx / l, ny / l, nz / l)
      }
    }
    for (let s = 0; s < seg; s++) {
      const a = base + s
      const c = a + seg + 1
      if (profile[k][0] > 1e-4) index.push(a, a + 1, c + 1)
      if (profile[k + 1][0] > 1e-4) index.push(a, c + 1, c)
    }
  }
  return geometry(pos, normal, index)
}

export function tube(points: readonly (readonly [number, number, number])[], radius: number, seg: number, sides = 6, closed = false): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed)
  return new THREE.TubeGeometry(curve, seg, radius, sides, closed)
}

/** A round bar from a to b. */
export function rod(a: readonly [number, number, number], b: readonly [number, number, number], ra: number, rb = ra, sides = 8): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a)
  const to = new THREE.Vector3(...b)
  const len = from.distanceTo(to)
  const g = new THREE.CylinderGeometry(rb, ra, len, sides, 1)
  g.translate(0, len / 2, 0)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, to.sub(from).normalize()))
  return g.translate(from.x, from.y, from.z)
}

/** The faction's emblem in relief, looking along +z, `size` from the middle to the edge. */
export function emblemGeometry(faction: FactionId, size: number, depth: number, bevel = true): THREE.BufferGeometry {
  const shapes = emblemShapes(faction).map((s) => {
    const shape = new THREE.Shape(s.outline.map(([x, y]) => new THREE.Vector2(x * size, y * size)))
    for (const h of s.holes ?? []) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x * size, y * size))))
    return shape
  })
  const b = bevel ? Math.min(depth * 0.45, size * 0.018) : 0
  return new THREE.ExtrudeGeometry(shapes, { depth: depth - b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 1 })
}

/** One raised cut of a glyph: a ridge with sloping sides. */
function ridge(ax: number, ay: number, bx: number, by: number, half: number, depth: number, out: number[]): void {
  const l = Math.hypot(bx - ax, by - ay) || 1
  const dx = ((bx - ax) / l) * half
  const dy = ((by - ay) / l) * half
  const base = [[ax - dx + dy, ay - dy - dx], [bx + dx + dy, by + dy - dx], [bx + dx - dy, by + dy + dx], [ax - dx - dy, ay - dy + dx]]
  const crest = [[ax, ay], [bx, by]]
  const tri = (...p: [number, number, number][]): void => { for (const q of p) out.push(...q) }
  const B = (i: number): [number, number, number] => [base[i][0], base[i][1], 0]
  const C = (i: number): [number, number, number] => [crest[i][0], crest[i][1], depth]
  tri(B(0), B(1), C(1)); tri(B(0), C(1), C(0)); tri(B(1), B(2), C(1))
  tri(B(2), B(3), C(0)); tri(B(2), C(0), C(1)); tri(B(3), B(0), C(0))
}

/** A run of glyphs in relief, looking along +z, its middle at the origin; across, or down when `column`. */
export function inscription(faction: FactionId, rng: Rng, count: number, size: number, depth: number, column = false): THREE.BufferGeometry {
  const pos: number[] = []
  for (let i = 0; i < count; i++) {
    const step = (i - (count - 1) / 2) * size * (column ? 1.3 : 0.98)
    const cx = column ? 0 : step
    const cy = column ? -step : 0
    for (const [a, b] of glyphStrokes(faction, rng)) {
      ridge(cx + a[0] * size, cy + a[1] * size, cx + b[0] * size, cy + b[1] * size, size * 0.055, depth, pos)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

/** Rough-hewn stone: a block that chisel and weather have taken the corners off. Its middle is at the origin. */
export function hewn(rng: Rng, hx: number, hy: number, hz: number, cell: number): THREE.BufferGeometry {
  const cuts = Array.from({ length: 11 }, () => {
    const v = new THREE.Vector3(rng() * 2 - 1, (rng() * 2 - 1) * 0.8, rng() * 2 - 1).normalize()
    return [v.x, v.y, v.z, Math.abs(v.x) * hx + Math.abs(v.y) * hy + Math.abs(v.z) * hz] as const
  }).map(([x, y, z, far]) => [x, y, z, far * (0.76 + rng() * 0.14)] as const)
  const p = rng() * 9
  const small = Math.min(hx, hy, hz)
  const solid: Solid = (x, y, z) => {
    let d = Math.max(Math.abs(x) - hx, Math.abs(y) - hy, Math.abs(z) - hz)
    for (const [a, b, c, far] of cuts) d = smax(d, a * x + b * y + c * z - far, small * 0.09)
    const f = 4.2 / Math.max(hx, hz)
    return d + small * 0.035 * (Math.sin(x * f + p) * Math.sin(y * f * 1.7 + p * 2) + Math.sin(z * f * 1.3 - p) * Math.sin(x * f * 2.1 + y * f))
  }
  const m = cell * 2
  return sculpt(solid, { min: [-hx - m, -hy - m, -hz - m], max: [hx + m, hy + m, hz + m] }, cell, small * 1.2)
}

export interface Pose {
  x?: number
  y?: number
  z?: number
  rx?: number
  ry?: number
  rz?: number
  s?: number
}

export function pose(p: Pose): THREE.Matrix4 {
  const s = p.s ?? 1
  return new THREE.Matrix4().compose(
    new THREE.Vector3(p.x ?? 0, p.y ?? 0, p.z ?? 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, 'YXZ')),
    new THREE.Vector3(s, s, s),
  )
}

export class Parts {
  private readonly list: THREE.BufferGeometry[] = []

  /** Takes the geometry over: it is changed here, and freed by `build`. */
  add(g: THREE.BufferGeometry, finish: Finish, at?: Pose | THREE.Matrix4): this {
    if (at) g.applyMatrix4(at instanceof THREE.Matrix4 ? at : pose(at))
    const n = g.attributes.position.count
    const shade = g.attributes.shade as THREE.BufferAttribute | undefined
    const c = new THREE.Color(finish.color)
    const color = new Float32Array(n * 3)
    const surf = new Float32Array(n * 4)
    for (let i = 0; i < n; i++) {
      const k = shade ? shade.getX(i) : 1
      color[i * 3] = c.r * k
      color[i * 3 + 1] = c.g * k
      color[i * 3 + 2] = c.b * k
      surf[i * 4] = finish.rough
      surf[i * 4 + 1] = finish.metal ?? 0
      surf[i * 4 + 2] = finish.glow ?? 0
      surf[i * 4 + 3] = finish.grain ?? 1
    }
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
    g.setAttribute('color', new THREE.BufferAttribute(color, 3))
    g.setAttribute('surf', new THREE.BufferAttribute(surf, 4))
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i))
    g.clearGroups()
    this.list.push(g)
    return this
  }

  build(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.list, false)
    if (!merged) throw new Error('parts do not match')
    for (const g of this.list) g.dispose()
    this.list.length = 0
    merged.computeBoundingSphere()
    return merged
  }
}
