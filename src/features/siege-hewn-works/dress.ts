// Gives what was built of plain coloured boxes and rounds a surface: finds each piece again in the merged shape, tells from its
// colour what it is made of, lays the sheet along its grain, lets canvas hang, and has the ground's dirt climb up its foot.
// Runs once as a siege is built (behind the loading screen); no mesh, material or draw call more.
import * as THREE from 'three'
import { MEAN, RIM, SHEET, STRIP, giveSheet, takeSheet, type Stuff } from './sheet.ts'

export const HANG = {
  /** cloth thinner than this, and at least so wide (m), hangs; a cell of it is so long at most */
  thin: 0.07,
  wide: 0.3,
  cell: 0.36,
  /** a flag's cells are finer: the stripe sewn on it lies 5 mm proud, and must bow as it does */
  flagCell: 0.16,
  /** how far a roof sinks between its rails, a wall is blown in, and a flag swings (m) */
  roof: 0.085,
  wall: 0.035,
  flag: 0.03,
} as const
export const DIRT = { up: 0.6, most: 0.55, color: [0.075, 0.052, 0.032] } as const

/** What a piece is made of, told by its colour (linear): the builders have a colour for each stuff, only lighter or darker. */
export function stuffOf(r: number, g: number, b: number): Stuff {
  const most = Math.max(r, g, b)
  const pale = most > 0 ? 1 - Math.min(r, g, b) / most : 0
  if (g >= r || b > r) return pale < 0.35 && most < 0.2 ? 'iron' : 'cloth'
  if (g < r * 0.25) return 'cloth' // (red)
  if (pale < 0.5) return most > 0.4 ? 'cloth' : 'rope'
  return g < r * 0.6 ? 'wood' : 'rope'
}

/** Weathered: wood greys, dyes fade a little; `out` in place. */
function weather(stuff: Stuff, c: THREE.Color): void {
  const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
  const k = stuff === 'wood' ? 0.42 : stuff === 'cloth' ? 0.16 : 0
  c.r += (l * 1.14 - c.r) * k
  c.g += (l - c.g) * k
  c.b += (l * 0.84 - c.b) * k
}

/** Pieces of a merged shape: corners that lie on each other belong together. For each triangle the number of its piece. */
export function pieces(at: ArrayLike<number>, corners: ArrayLike<number>): { of: Int32Array; count: number } {
  const tris = corners.length / 3
  const up = Int32Array.from({ length: tris }, (_, i) => i)
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]]
    return i
  }
  const seen = new Map<string, number>()
  for (let i = 0; i < corners.length; i++) {
    const v = corners[i] * 3
    const key = `${Math.round(at[v] * 2e3)},${Math.round(at[v + 1] * 2e3)},${Math.round(at[v + 2] * 2e3)}`
    const t = Math.floor(i / 3)
    const other = seen.get(key)
    if (other === undefined) seen.set(key, t)
    else up[root(t)] = root(other)
  }
  const names = new Map<number, number>()
  const of = new Int32Array(tris)
  for (let t = 0; t < tris; t++) {
    const r = root(t)
    let n = names.get(r)
    if (n === undefined) names.set(r, (n = names.size))
    of[t] = n
  }
  return { of, count: names.size }
}

interface Frame { mid: THREE.Vector3; axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3]; size: [number, number, number]; box: boolean }

/** A piece's own axes, the longest first, and its size along each. */
export function frameOf(p: readonly THREE.Vector3[]): Frame {
  // the sides of a box are the legs of its triangles
  const legs: THREE.Vector3[] = []
  for (let i = 0; i + 2 < p.length; i += 3) {
    const e = [p[i + 1].clone().sub(p[i]), p[i + 2].clone().sub(p[i + 1]), p[i].clone().sub(p[i + 2])].sort((a, b) => a.lengthSq() - b.lengthSq())
    legs.push(e[0].normalize(), e[1].normalize())
  }
  let axes: THREE.Vector3[] = []
  if (p.length === 36) for (const l of legs) if (axes.every((a) => Math.abs(a.dot(l)) < 0.02)) axes.push(l)
  const box = axes.length === 3 && legs.every((l) => axes.some((a) => Math.abs(a.dot(l)) > 0.999))
  const mid = new THREE.Vector3()
  for (const q of p) mid.addScaledVector(q, 1 / p.length)
  if (!box) {
    // else the way it reaches farthest, then across that
    const far = (from: THREE.Vector3, not: THREE.Vector3 | null): THREE.Vector3 => {
      const best = new THREE.Vector3()
      const d = new THREE.Vector3()
      for (const q of p) {
        d.copy(q).sub(from)
        if (not) d.addScaledVector(not, -d.dot(not))
        if (d.lengthSq() > best.lengthSq() * 1.0001) best.copy(d)
      }
      return best
    }
    const turn = longAxis(p, mid)
    const side = far(mid, turn)
    if (side.lengthSq() < 1e-10) side.set(turn.y, turn.z, turn.x).addScaledVector(turn, -side.dot(turn))
    side.normalize()
    axes = [turn, side, turn.clone().cross(side).normalize()]
  }
  const sized = axes.map((a) => {
    let lo = Infinity
    let hi = -Infinity
    for (const q of p) {
      const d = q.dot(a)
      lo = Math.min(lo, d)
      hi = Math.max(hi, d)
    }
    return { a, d: hi - lo, c: (hi + lo) / 2 }
  }).sort((a, b) => b.d - a.d)
  mid.set(0, 0, 0)
  for (const s of sized) mid.addScaledVector(s.a, s.c)
  return { mid, axes: [sized[0].a, sized[1].a, sized[2].a], size: [sized[0].d, sized[1].d, sized[2].d], box }
}

/** The direction its corners are spread along the most (power iteration on their spread). */
function longAxis(p: readonly THREE.Vector3[], mid: THREE.Vector3): THREE.Vector3 {
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0
  for (const q of p) {
    const x = q.x - mid.x, y = q.y - mid.y, z = q.z - mid.z
    xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z
  }
  const v = new THREE.Vector3(0.31, 0.83, 0.47)
  for (let i = 0; i < 40; i++) {
    v.set(xx * v.x + xy * v.y + xz * v.z, xy * v.x + yy * v.y + yz * v.z, xz * v.x + yz * v.y + zz * v.z)
    if (v.lengthSq() < 1e-20) return new THREE.Vector3(0, 1, 0)
    v.normalize()
  }
  return v
}

/** Back and forth over 0..`room`: goes on without a seam where a piece is wider than its strip. */
const fold = (x: number, room: number): number => {
  const k = ((x % (2 * room)) + 2 * room) % (2 * room)
  return k < room ? k : 2 * room - k
}

/** What is written for a shape while it is dressed. */
class Cloth {
  readonly pos: number[] = []
  readonly nor: number[] = []
  readonly rgb: number[] = []
  readonly uv: number[] = []

  put(p: THREE.Vector3, n: THREE.Vector3, r: number, g: number, b: number, u: number, v: number): void {
    this.pos.push(p.x, p.y, p.z)
    this.nor.push(n.x, n.y, n.z)
    this.rgb.push(r, g, b)
    this.uv.push(u, v)
  }
}

/** Metres along and across a piece to a place on the sheet. `shift`: no two pieces show the same part. */
function place(stuff: Stuff, along: number, across: number, wide: number, shift: number, out: { u: number; v: number }): void {
  const { from, rows, perMetre } = STRIP[stuff]
  const room = (rows - RIM * 2) / perMetre
  // (a sheet of cloth is shown whole, however wide; anything else goes back and forth)
  const k = stuff === 'cloth' && wide > room ? room / wide : 1
  out.u = (along * k * perMetre) / SHEET + shift
  out.v = (from + RIM + fold(across * k + (wide * k < room ? (room - wide * k) * ((shift * 7) % 1) : 0), room) * perMetre) / SHEET
}

/** A sheet of canvas or a flag: cut into cells, sunk between its rails, blown in, or swinging. */
function hang(out: Cloth, f: Frame, color: THREE.Color, foot: number, shift: number, flat: boolean): void {
  const [a, b, t] = f.axes
  const [long, wide, thin] = f.size
  const roof = Math.abs(t.y) > 0.35
  const flag = !roof && wide < 0.55
  // (a flag bows only down its length)
  const upright = Math.abs(a.y) > 0.7
  const cells = (size: number, down: boolean): number => (flag && !down ? 1 : Math.max(1, Math.ceil(size / (flag ? HANG.flagCell : HANG.cell))))
  const n = cells(long, upright)
  const m = cells(wide, !upright)
  const out1 = new THREE.Vector3()
  const at = (i: number, j: number, side: number): THREE.Vector3 => {
    const s = i / n - 0.5
    const w = j / m - 0.5
    const p = f.mid.clone().addScaledVector(a, s * long).addScaledVector(b, w * wide).addScaledVector(t, side * thin * 0.5)
    if (flat) return p
    // (a roof's breadths sink alike, so that they stay sewn together; a flag's stripes swing as one)
    if (roof) p.y -= HANG.roof * (Math.cos(s * Math.PI) ** 2 + 0.22 * Math.cos(w * Math.PI) ** 2 * Math.cos(s * Math.PI))
    else if (flag) p.addScaledVector(out1.copy(t).multiplyScalar(t.x + t.z < 0 ? -1 : 1), HANG.flag * Math.sin(p.y * 4.6 + (p.x + p.z) * 3.1))
    else p.addScaledVector(t, HANG.wall * Math.cos(s * Math.PI) * Math.cos(w * Math.PI) * (1 + 0.7 * Math.sin(s * 9 + w * 5)))
    return p
  }
  const spot = { u: 0, v: 0 }
  const du = new THREE.Vector3()
  const dv = new THREE.Vector3()
  const hand = Math.sign(a.clone().cross(b).dot(t)) || 1
  const point = (i: number, j: number, side: number, normal: THREE.Vector3 | null): void => {
    const p = at(i, j, side)
    if (!normal) {
      du.copy(at(Math.min(n, i + 1), j, side)).sub(at(Math.max(0, i - 1), j, side))
      dv.copy(at(i, Math.min(m, j + 1), side)).sub(at(i, Math.max(0, j - 1), side))
    }
    const k = normal ?? du.cross(dv).normalize().multiplyScalar(side * hand)
    place('cloth', (i / n) * long, (j / m) * wide, wide, shift, spot)
    soiled(out, p, k, color, foot, spot.u, spot.v)
  }
  const quad = (c: readonly (readonly [number, number, number])[], normal: THREE.Vector3 | null, turned: boolean): void => {
    for (const q of turned ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) point(c[q][0], c[q][1], c[q][2], normal)
  }
  for (const side of [1, -1]) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) quad([[i, j, side], [i + 1, j, side], [i + 1, j + 1, side], [i, j + 1, side]], null, side * hand < 0)
  // the four hems
  for (const e of [1, -1]) {
    const na = a.clone().multiplyScalar(e)
    const nb = b.clone().multiplyScalar(e)
    const i = e > 0 ? n : 0
    const j = e > 0 ? m : 0
    for (let q = 0; q < m; q++) quad([[i, q, -1], [i, q + 1, -1], [i, q + 1, 1], [i, q, 1]], na, e * hand < 0)
    for (let q = 0; q < n; q++) quad([[q, j, -1], [q + 1, j, -1], [q + 1, j, 1], [q, j, 1]], nb, e * hand > 0)
  }
}

function soiled(out: Cloth, p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, foot: number, u: number, v: number): void {
  const k = 1 - Math.min(1, Math.max(0, (p.y - foot) / DIRT.up))
  const d = DIRT.most * k * k
  const [r, g, b] = DIRT.color
  out.put(p, n, (c.r + (r - c.r) * d) / MEAN, (c.g + (g - c.g) * d) / MEAN, (c.b + (b - c.b) * d) / MEAN, u, v)
}

/** Dresses one merged shape in place. It has corners, facings and colours, as the looks of the siege build them.
 *  `stands`: it stands on the ground, and has dirt at its foot. */
export function dressShape(g: THREE.BufferGeometry, stands = true): void {
  const P = g.getAttribute('position')
  const N = g.getAttribute('normal')
  const C = g.getAttribute('color')
  if (!P || !N || !C || g.getAttribute('uv')) return
  const corners = g.index ? Array.from(g.index.array) : Array.from({ length: P.count }, (_, i) => i)
  const { of, count } = pieces(P.array, corners)
  const lists: number[][] = Array.from({ length: count }, () => [])
  for (let i = 0; i < corners.length; i++) lists[of[Math.floor(i / 3)]].push(corners[i])

  const parts = lists.map((list) => {
    const p = list.map((i) => new THREE.Vector3().fromBufferAttribute(P, i))
    const low = p.reduce((y, q) => Math.min(y, q.y), Infinity)
    return { list, p, low, frame: frameOf(p) }
  })
  const out = new Cloth()
  const color = new THREE.Color()
  const n = new THREE.Vector3()
  const d = new THREE.Vector3()
  const across = new THREE.Vector3()
  const spot = { u: 0, v: 0 }
  parts.forEach(({ list, p, frame }, which) => {
    // (the ground is where the lowest piece round about stands: two tents in one shape are not on one level)
    let foot = stands ? Infinity : -Infinity
    if (stands) for (const q of parts) if (Math.hypot(q.frame.mid.x - frame.mid.x, q.frame.mid.z - frame.mid.z) < 3.5) foot = Math.min(foot, q.low)
    color.fromBufferAttribute(C, list[0])
    const stuff = stuffOf(color.r, color.g, color.b)
    const shift = (which * 0.61803) % 1
    const { mid, axes, size } = frame
    if (frame.box && stuff === 'cloth' && size[2] < HANG.thin && size[1] >= HANG.wide) {
      weather(stuff, color)
      // (a pale board that is no stripe of a flag is the medics' sign, and stays flat behind its sprig)
      hang(out, frame, color, foot, shift, size[1] > 0.6 && size[0] < 1)
      return
    }
    // a round beam is unrolled, anything else is laid on flat from each of its sides
    const round = !frame.box && size[0] > size[1] * 1.3 && size[2] > size[1] * 0.45 && p.length > 36
    const radius = (size[1] + size[2]) / 4
    for (let i = 0; i < list.length; i += 3) {
      const a = p[i]
      n.copy(p[i + 1]).sub(a).cross(d.copy(p[i + 2]).sub(a)).normalize()
      const end = Math.abs(n.dot(axes[0])) > 0.75
      // (what runs along: the grain, or on a sawn end the wider of the two that are left)
      const grain = end ? axes[1] : axes[0]
      across.copy(n).cross(grain).normalize()
      let first = 0
      for (let k = 0; k < 3; k++) {
        const q = p[i + k]
        d.copy(q).sub(mid)
        let v: number
        let wide: number
        if (round && !end) {
          let w = Math.atan2(d.dot(axes[2]), d.dot(axes[1]))
          if (k === 0) first = w
          else if (w - first > Math.PI) w -= Math.PI * 2
          else if (w - first < -Math.PI) w += Math.PI * 2
          v = (w + Math.PI) * radius
          wide = Math.PI * 2 * radius
        } else {
          wide = size[1]
          v = d.dot(across) + wide / 2
        }
        place(stuff, d.dot(grain), v, wide, shift, spot)
        color.fromBufferAttribute(C, list[i + k])
        weather(stuff, color)
        soiled(out, q, d.fromBufferAttribute(N, list[i + k]), color, foot, spot.u, spot.v)
      }
    }
  })
  g.setIndex(null)
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.rgb, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2))
}

/** Is a shape that is put down in many places made to stand at height 0? (Not a wheel about its axle, nor a ram's trunk.) */
function grounded(g: THREE.BufferGeometry): boolean {
  const { min, max } = new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute)
  return Math.abs(min.y) < 0.35 && max.y > 0.7
}

/** Everything in `group` that is lit and coloured corner by corner. The materials stay the looks' own, to be let go of by them. */
export function dress(group: THREE.Object3D): void {
  const mats = new Set<THREE.MeshStandardMaterial>()
  group.traverse((o) => {
    const mesh = o as THREE.Mesh
    const mat = mesh.material as THREE.MeshStandardMaterial
    if (!mesh.isMesh || !mat.isMeshStandardMaterial || !mat.vertexColors || (mat.map && !mats.has(mat))) return
    dressShape(mesh.geometry, !(mesh as THREE.InstancedMesh).isInstancedMesh || grounded(mesh.geometry))
    if (mats.has(mat)) return
    mats.add(mat)
    const { map, normalMap, orm } = takeSheet()
    mat.map = map
    mat.normalMap = normalMap
    // (at full strength the lit side of every fibre glitters on whatever lies in the shade)
    mat.normalScale.setScalar(0.45)
    mat.roughnessMap = mat.metalnessMap = orm
    mat.roughness = mat.metalness = 1
    mat.flatShading = false
    mat.needsUpdate = true
    mat.addEventListener('dispose', function gone() {
      mat.removeEventListener('dispose', gone)
      giveSheet()
    })
  })
}
