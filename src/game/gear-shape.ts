// Building blocks for gear.ts: a mesh in the making (`GearMesh`: slabs, tubes, studs, each with its colour and the bones
// it hangs on) and a body measured from its own skin and cloth (`BodyShape`: how far it reaches in any direction), so
// one piece of armour fits every character. All in the body's bind pose, metres: left +x, up +y, forward +z, arms out.

import * as THREE from 'three'
import type { BodyParts } from './body-parts.ts'
import { partName } from './body-parts.ts'

export type P3 = readonly [number, number, number]
export type GearKind = 'plate' | 'metal' | 'cloth'
/** bone name -> share; or 'near': the bones of the body right under it, so it moves as the cloth there does ('trunk': of
 *  those only the ones of the back and the hips, never an arm's) */
export type Hang = Record<string, number> | 'near' | 'trunk' | ((p: P3) => Record<string, number>)

export const mix = (a: number, b: number, k: number): number => a + (b - a) * k
export const smooth = (a: number, b: number, v: number): number => {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return k * k * (3 - 2 * k)
}
const DEG = Math.PI / 180

/** One vertex of the body. */
interface Skin {
  p: P3
  part: string
  bones: [string, number][]
}

/** The vertices of a character, by part, with their bones. */
export class BodyShape {
  readonly skin: Skin[] = []
  readonly joints = new Map<string, P3>()

  constructor(meshes: readonly { mesh: THREE.SkinnedMesh; geo: THREE.BufferGeometry }[]) {
    const v = new THREE.Vector3()
    const m = new THREE.Matrix4()
    for (const { mesh, geo } of meshes) {
      const parts = geo.userData.parts as BodyParts | undefined
      const pos = geo.getAttribute('position')
      const si = geo.getAttribute('skinIndex')
      const sw = geo.getAttribute('skinWeight')
      const names = mesh.skeleton.bones.map((b) => b.name)
      for (let i = 0; i < pos.count; i++) {
        const part = parts ? parts.names[parts.of[i]] : partName(mesh.name)
        if (/Lining$/.test(part)) continue
        const bones: [string, number][] = []
        for (let k = 0; k < 4; k++) {
          const w = sw.getComponent(i, k)
          if (w > 0.004) bones.push([names[si.getComponent(i, k)], w])
        }
        this.skin.push({ p: [pos.getX(i), pos.getY(i), pos.getZ(i)], part, bones })
      }
      // (not `bindMatrixInverse`: that one follows the mesh about the world)
      const back = mesh.bindMatrix.clone().invert()
      mesh.skeleton.bones.forEach((b, i) => {
        if (this.joints.has(b.name)) return
        v.setFromMatrixPosition(m.copy(mesh.skeleton.boneInverses[i]).invert().premultiply(back))
        this.joints.set(b.name, [v.x, v.y, v.z])
      })
    }
  }

  /** The body stands as gear.ts expects it: the shared skeleton, arms straight out. */
  get fits(): boolean {
    const near = (name: string, x: number, y: number): boolean => {
      const j = this.joints.get(name)
      return !!j && Math.abs(j[0] - x) < 0.05 && Math.abs(j[1] - y) < 0.06
    }
    return near('upperarm_l', 0.21, 1.455) && near('hand_l', 0.706, 1.455) && near('hand_r', -0.706, 1.455) && near('calf_l', 0.114, 0.54) && near('Head', 0, 1.6)
  }

  of(part: RegExp, ok: (s: Skin) => boolean = () => true): Skin[] {
    return this.skin.filter((s) => part.test(s.part) && ok(s))
  }
}

export const shareOf = (s: Skin, bones: RegExp): number => s.bones.reduce((n, [b, w]) => n + (bones.test(b) ? w : 0), 0)

/**
 * How far something reaches from an axis: a table over the height along it and the angle round it, the furthest vertex in
 * each cell, holes filled from beside them, smoothed. `at` gives a vertex as [along, angle in degrees, radius].
 */
export class Hull {
  private readonly t: Float32Array
  private readonly nh: number
  constructor(
    list: readonly Skin[],
    at: (p: P3) => [number, number, number],
    private readonly from: number,
    to: number,
    private readonly step = 0.03,
    private readonly na = 48,
    soft = 2,
  ) {
    const nh = (this.nh = Math.max(2, Math.ceil((to - from) / step) + 1))
    let t = new Float32Array(nh * na)
    for (const s of list) {
      const [h, a, r] = at(s.p)
      const i = Math.round((h - from) / step)
      if (i < 0 || i >= nh) continue
      const k = i * na + (((Math.round((a / 360) * na) % na) + na) % na)
      if (r > t[k]) t[k] = r
    }
    const get = (i: number, k: number): number => t[Math.min(nh - 1, Math.max(0, i)) * na + ((k % na) + na) % na]
    // holes: the furthest of what is beside them, further and further off
    for (let pass = 0; pass < na && t.some((v) => v === 0); pass++) {
      const n = t.slice()
      for (let i = 0; i < nh; i++) for (let k = 0; k < na; k++) if (!t[i * na + k]) n[i * na + k] = Math.max(get(i, k - 1), get(i, k + 1), pass > 3 ? Math.max(get(i - 1, k), get(i + 1, k)) : 0)
      t = n
    }
    // (the most round it, then smoothed: nothing under it pokes through)
    for (let pass = 0; pass < soft; pass++) {
      const big = t.slice()
      if (!pass) for (let i = 0; i < nh; i++) for (let k = 0; k < na; k++) big[i * na + k] = Math.max(get(i, k), get(i, k - 1), get(i, k + 1), get(i - 1, k), get(i + 1, k))
      t = big
      const n = t.slice()
      for (let i = 0; i < nh; i++) for (let k = 0; k < na; k++) n[i * na + k] = (get(i, k) * 2 + get(i, k - 1) + get(i, k + 1) + get(i - 1, k) + get(i + 1, k)) / 6
      t = n
    }
    this.t = t
  }

  r(h: number, a: number): number {
    const { na, nh } = this
    const i = Math.min(nh - 1.001, Math.max(0, (h - this.from) / this.step))
    const k = ((((a / 360) * na) % na) + na) % na
    const i0 = Math.floor(i)
    const k0 = Math.floor(k)
    const g = (x: number, y: number): number => this.t[x * na + (y % na)]
    return mix(mix(g(i0, k0), g(i0, k0 + 1), k - k0), mix(g(i0 + 1, k0), g(i0 + 1, k0 + 1), k - k0), i - i0)
  }
}

/** Round the body's upright axis: angle 0 in front, 90 the left side. */
export const ZC = -0.02
export const round = (p: P3): [number, number, number] => [p[1], Math.atan2(p[0], p[2] - ZC) / DEG, Math.hypot(p[0], p[2] - ZC)]
export const turned = (y: number, a: number, r: number, z = ZC): P3 => [Math.sin(a * DEG) * r, y, z + Math.cos(a * DEG) * r]
/** Round an arm (mirrored on the right): along it outward, angle 0 on top, 90 in front. */
export const ARM = { y: 1.455, z: -0.069 }
export const roundArm = (p: P3): [number, number, number] => [Math.abs(p[0]), Math.atan2(p[2] - ARM.z, p[1] - ARM.y) / DEG, Math.hypot(p[1] - ARM.y, p[2] - ARM.z)]
export const armAt = (side: number, x: number, a: number, r: number): P3 => [side * x, ARM.y + Math.cos(a * DEG) * r, ARM.z + Math.sin(a * DEG) * r]

export interface Look {
  kind: GearKind
  color: number
}

export class GearMesh {
  readonly pos: number[] = []
  readonly nor: number[] = []
  readonly col: number[] = []
  readonly idx: Record<GearKind, number[]> = { plate: [], metal: [], cloth: [] }
  readonly hang: Hang[] = []
  private readonly c = new THREE.Color()

  private put(p: P3, n: P3, shade: number, hang: Hang): number {
    this.pos.push(...p)
    this.nor.push(...n)
    this.col.push(this.c.r * shade, this.c.g * shade, this.c.b * shade)
    this.hang.push(hang)
    return this.hang.length - 1
  }

  /**
   * A bent plate from a grid of points, rows down, columns across; `out(p)` points away from the body. `thick` metres
   * inwards from the points; its rims are sharp. `loop`: the columns close to a ring. `shade(row, col)` darkens.
   */
  plate(grid: readonly (readonly P3[])[], look: Look, hang: Hang, out: (p: P3) => P3, o: { thick?: number; loop?: boolean; shade?: (r: number, c: number) => number; back?: boolean } = {}): void {
    const { thick = 0.006, loop = false, shade = () => 1, back = true } = o
    this.c.set(look.color)
    const R = grid.length
    const C = grid[0].length
    const idx = this.idx[look.kind]
    const at = (r: number, c: number): P3 => grid[Math.min(R - 1, Math.max(0, r))][loop ? (c + C) % C : Math.min(C - 1, Math.max(0, c))]
    const normals: P3[][] = grid.map((row, r) => row.map((p, c) => {
      const a = at(r, c + 1), b = at(r, c - 1), d = at(r + 1, c), e = at(r - 1, c)
      const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = d[0] - e[0], vy = d[1] - e[1], vz = d[2] - e[2]
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
      const k = out(p)
      const l = Math.hypot(x, y, z) || 1
      const s = (x * k[0] + y * k[1] + z * k[2] < 0 ? -1 : 1) / l
      x *= s
      y *= s
      z *= s
      return [x, y, z]
    }))
    const face = (a: number, b: number, c: number, d: number, n: P3): void => {
      // a b / c d; wound so that it looks along n
      const P = (i: number): P3 => [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]]
      const [p, q, r] = [P(a), P(b), P(c)]
      const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]]
      const s = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2]
      if (s >= 0) idx.push(a, b, c, b, d, c)
      else idx.push(a, c, b, b, c, d)
    }
    const inner = (r: number, c: number): P3 => {
      const p = at(r, c)
      const n = normals[r][loop ? (c + C) % C : c]
      return [p[0] - n[0] * thick, p[1] - n[1] * thick, p[2] - n[2] * thick]
    }
    const side = (deep: boolean): void => {
      const ids = grid.map((row, r) => row.map((p, c) => {
        const n = normals[r][c]
        return deep ? this.put(inner(r, c), [-n[0], -n[1], -n[2]], 0.45 * shade(r, c), hang) : this.put(p, n, shade(r, c), hang)
      }))
      for (let r = 0; r < R - 1; r++) for (let c = 0; c < (loop ? C : C - 1); c++) {
        const c1 = (c + 1) % C
        const n = normals[r][c]
        face(ids[r][c], ids[r][c1], ids[r + 1][c], ids[r + 1][c1], deep ? [-n[0], -n[1], -n[2]] : n)
      }
    }
    side(false)
    if (back) side(true)
    if (thick <= 0) return
    const rim = (line: [number, number][], n: (i: number) => P3): void => {
      const ids = line.map(([r, c], i) => [this.put(at(r, c), n(i), 1.12 * shade(r, c), hang), this.put(inner(r, c), n(i), 0.7 * shade(r, c), hang)])
      for (let i = 0; i < ids.length - 1; i++) face(ids[i][0], ids[i + 1][0], ids[i][1], ids[i + 1][1], n(i))
    }
    const away = (a: P3, b: P3): P3 => {
      const d: P3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
      const l = Math.hypot(...d) || 1
      return [d[0] / l, d[1] / l, d[2] / l]
    }
    const cols = Array.from({ length: loop ? C + 1 : C }, (_, c) => c)
    rim(cols.map((c) => [0, c % C]), (c) => away(at(0, c), at(1, c)))
    rim(cols.map((c) => [R - 1, c % C]), (c) => away(at(R - 1, c), at(R - 2, c)))
    if (loop) return
    const rows = grid.map((_, r) => r)
    rim(rows.map((r) => [r, 0]), (r) => away(at(r, 0), at(r, 1)))
    rim(rows.map((r) => [r, C - 1]), (r) => away(at(r, C - 1), at(r, C - 2)))
  }

  /** A round cord or bead along a line of points. */
  tube(line: readonly P3[], r: number | ((i: number) => number), look: Look, hang: Hang, o: { loop?: boolean; sides?: number } = {}): void {
    const { loop = false, sides = 6 } = o
    this.c.set(look.color)
    const n = line.length
    const idx = this.idx[look.kind]
    const T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const rings: number[][] = []
    for (let i = 0; i < n; i++) {
      const a = line[loop ? (i - 1 + n) % n : Math.max(0, i - 1)]
      const b = line[loop ? (i + 1) % n : Math.min(n - 1, i + 1)]
      T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
      A.crossVectors(T, Math.abs(T.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize()
      B.crossVectors(T, A)
      const w = typeof r === 'number' ? r : r(i)
      const ring: number[] = []
      for (let k = 0; k < sides; k++) {
        const s = Math.sin((k / sides) * Math.PI * 2), c = Math.cos((k / sides) * Math.PI * 2)
        const d: P3 = [A.x * c + B.x * s, A.y * c + B.y * s, A.z * c + B.z * s]
        ring.push(this.put([line[i][0] + d[0] * w, line[i][1] + d[1] * w, line[i][2] + d[2] * w], d, 1, hang))
      }
      rings.push(ring)
    }
    for (let i = 0; i < (loop ? n : n - 1); i++) for (let k = 0; k < sides; k++) {
      const a = rings[i][k], b = rings[i][(k + 1) % sides], c = rings[(i + 1) % n][k], d = rings[(i + 1) % n][(k + 1) % sides]
      idx.push(a, b, c, b, d, c)
    }
  }

  /** A stud, a boss or a disc: a low dome of radius r, h high, on the skin at p. */
  dome(p: P3, n: P3, r: number, h: number, look: Look, hang: Hang, sides = 8): void {
    this.c.set(look.color)
    const N = new THREE.Vector3(...n).normalize()
    const A = new THREE.Vector3(Math.abs(N.y) > 0.9 ? 1 : 0, Math.abs(N.y) > 0.9 ? 0 : 1, 0).cross(N).normalize()
    const B = new THREE.Vector3().crossVectors(N, A)
    const idx = this.idx[look.kind]
    const ring = (k: number, lift: number, flat: number): number[] =>
      Array.from({ length: sides }, (_, i) => {
        const s = Math.sin((i / sides) * Math.PI * 2), c = Math.cos((i / sides) * Math.PI * 2)
        const d = new THREE.Vector3().addScaledVector(A, c).addScaledVector(B, s)
        const q = d.clone().multiplyScalar(r * k).addScaledVector(N, lift)
        const m = d.multiplyScalar(flat).addScaledVector(N, 1 - flat).normalize()
        return this.put([p[0] + q.x, p[1] + q.y, p[2] + q.z], [m.x, m.y, m.z], 1, hang)
      })
    const rings = [ring(1, -0.004, 1), ring(1, h * 0.35, 0.75), ring(0.72, h * 0.85, 0.35)]
    const tip = this.put([p[0] + N.x * h, p[1] + N.y * h, p[2] + N.z * h], [N.x, N.y, N.z], 1, hang)
    for (let j = 0; j < 2; j++) for (let i = 0; i < sides; i++) {
      const i1 = (i + 1) % sides
      idx.push(rings[j][i], rings[j][i1], rings[j + 1][i], rings[j][i1], rings[j + 1][i1], rings[j + 1][i])
    }
    for (let i = 0; i < sides; i++) idx.push(rings[2][i], rings[2][(i + 1) % sides], tip)
  }

  get triangles(): number {
    return (this.idx.plate.length + this.idx.metal.length + this.idx.cloth.length) / 3
  }

  /** The finished geometries, bound to `bones` (the body's skeleton); `under`: the skin 'near' pieces take their bones from. */
  build(bones: readonly string[], under: readonly Skin[]): Partial<Record<GearKind, THREE.BufferGeometry>> {
    const at = new Map(bones.map((b, i) => [b, i]))
    const n = this.hang.length
    const si = new Uint16Array(n * 4)
    const sw = new Float32Array(n * 4)
    // the body's vertices in boxes of 6 cm, so the nearest is found among a few
    const box = (v: number): number => Math.floor(v / 0.06)
    const cells = new Map<string, Skin[]>()
    for (const s of under) {
      const k = `${box(s.p[0])},${box(s.p[1])},${box(s.p[2])}`
      const l = cells.get(k)
      if (l) l.push(s)
      else cells.set(k, [s])
    }
    const near = (p: P3): Record<string, number> => {
      const [bx, by, bz] = p.map(box)
      const found: { s: Skin; d: number }[] = []
      for (let r = 1; r < 6 && found.length < 6; r++) {
        found.length = 0
        for (let x = bx - r; x <= bx + r; x++) for (let y = by - r; y <= by + r; y++) for (let z = bz - r; z <= bz + r; z++)
          for (const s of cells.get(`${x},${y},${z}`) ?? []) found.push({ s, d: Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]) })
      }
      // (a few of the nearest together: a plate does not crease where the cloth does)
      found.sort((a, b) => a.d - b.d)
      const out: Record<string, number> = {}
      for (const { s, d } of found.slice(0, 10)) for (const [b, w] of s.bones) out[b] = (out[b] ?? 0) + w / (0.02 + d)
      return out
    }
    for (let i = 0; i < n; i++) {
      const p: P3 = [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]]
      const h = this.hang[i]
      let w = h === 'near' || h === 'trunk' ? near(p) : typeof h === 'function' ? h(p) : h
      if (h === 'trunk') w = Object.fromEntries(Object.entries(w).filter(([b]) => !/arm|hand|clavicle|sleeve|cuff|hood|neck|Head/.test(b)))
      if (!Object.keys(w).length) w = { spine_03: 1 }
      const best = Object.entries(w).filter(([b, v]) => at.has(b) && v > 0).sort((a, b) => b[1] - a[1]).slice(0, 4)
      const sum = best.reduce((s, [, v]) => s + v, 0) || 1
      best.forEach(([b, v], k) => {
        si[i * 4 + k] = at.get(b)!
        sw[i * 4 + k] = v / sum
      })
    }
    const share = { position: new THREE.Float32BufferAttribute(this.pos, 3), normal: new THREE.Float32BufferAttribute(this.nor, 3), color: new THREE.Float32BufferAttribute(this.col, 3), skinIndex: new THREE.BufferAttribute(si, 4), skinWeight: new THREE.BufferAttribute(sw, 4) }
    const out: Partial<Record<GearKind, THREE.BufferGeometry>> = {}
    for (const kind of ['plate', 'metal', 'cloth'] as const) {
      if (!this.idx[kind].length) continue
      const g = new THREE.BufferGeometry()
      for (const [k, a] of Object.entries(share)) g.setAttribute(k, a)
      g.setIndex(this.idx[kind])
      out[kind] = g
    }
    return out
  }
}
