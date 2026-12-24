// The shapes the city is made of. Every part is built in metres, hard edges where stone and iron have them, with UVs at
// true size and `aHeat`: how strongly fire lights this corner.
import * as THREE from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, makeRng } from '../../core/index.ts'
import { FLAME, type LavaPool } from './plan.ts'
import { TILE, type SurfaceName } from './textures.ts'

type Heat = (x: number, y: number, z: number) => number
type P2 = [number, number]

/** Hard edges, true-size UVs from each face's own direction, and heat. Eats the geometry it is given. */
function dress(geo: THREE.BufferGeometry, surface: SurfaceName, opts: { heat?: Heat; crease?: number; keepUv?: boolean } = {}): THREE.BufferGeometry {
  const out = toCreasedNormals(geo, opts.crease ?? 0.3)
  if (out !== geo) geo.dispose()
  const pos = out.getAttribute('position')
  const n = pos.count
  const heat = new Float32Array(n)
  if (opts.heat) for (let i = 0; i < n; i++) heat[i] = clamp(opts.heat(pos.getX(i), pos.getY(i), pos.getZ(i)), 0, 1)
  out.setAttribute('aHeat', new THREE.BufferAttribute(heat, 1))
  if (!opts.keepUv) {
    const uv = new Float32Array(n * 2)
    const [a, b, c, ab, ac] = Array.from({ length: 5 }, () => new THREE.Vector3())
    const [tu, tv] = TILE[surface]
    for (let i = 0; i < n; i += 3) {
      a.fromBufferAttribute(pos, i)
      b.fromBufferAttribute(pos, i + 1)
      c.fromBufferAttribute(pos, i + 2)
      const f = ab.subVectors(b, a).cross(ac.subVectors(c, a)).normalize()
      // U level along the face, V up it; floors take x and z.
      const flat = Math.hypot(f.x, f.z)
      const ux = flat > 0.2 ? f.z / flat : 1
      const uz = flat > 0.2 ? -f.x / flat : 0
      const v = flat > 0.2 ? [-f.y * (f.x / flat), flat, -f.y * (f.z / flat)] : [0, 0, -1]
      for (let k = 0; k < 3; k++) {
        const p = k === 0 ? a : k === 1 ? b : c
        uv[(i + k) * 2] = (p.x * ux + p.z * uz) / tu
        uv[(i + k) * 2 + 1] = (p.x * v[0] + p.y * v[1] + p.z * v[2]) / tv
      }
    }
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  }
  return out
}

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = mergeGeometries(parts)
  if (!out) throw new Error('flame city: parts do not match')
  for (const p of parts) p.dispose()
  return out
}

/** A profile (radius, height) from the foot up, turned about the middle; UVs wrap whole times round. */
function turned(profile: readonly P2[], sides: number, surface: SurfaceName, heat?: Heat, crease = 0.6): THREE.BufferGeometry {
  const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides)
  const uv = geo.getAttribute('uv')
  const widest = Math.max(...profile.map((p) => p[0]))
  const round = Math.max(1, Math.round((2 * Math.PI * widest) / TILE[surface][0]))
  const run = [0]
  for (let i = 1; i < profile.length; i++) run.push(run[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]))
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * round, run[i % profile.length] / TILE[surface][1])
  return dress(geo, surface, { heat, crease, keepUv: true })
}

/** An outline (out, up) drawn along x, `length` long, its middle at x = 0. */
function drawn(outline: readonly P2[], length: number, surface: SurfaceName, heat?: Heat): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([o, y]) => new THREE.Vector2(o, y))), { depth: length, bevelEnabled: false })
  geo.rotateY(-Math.PI / 2)
  geo.translate(length / 2, 0, 0)
  return dress(geo, surface, { heat, crease: 0.1 })
}

function bar(w: number, h: number, d: number, x: number, y: number, z: number, turn?: (g: THREE.BufferGeometry) => void): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d)
  turn?.(geo)
  geo.translate(x, y, z)
  return dress(geo, 'iron', { crease: 0.1 })
}

/** One stretch of rampart: battered foot, corbelled parapet, walk along the top. */
export function wallGeometry(H: number, moat: boolean): THREE.BufferGeometry {
  const heat: Heat = (_, y, z) => (z > 1.2 && moat ? Math.exp(-y * 0.55) * 0.75 : 0)
  const outline: P2[] = [
    [2.1, 0], [2, 0.7], [1.92, 1.2], [1.68, 1.42], [1.6, 2.6], [1.5, 4], [1.42, H - 1], [1.52, H - 0.85], [1.56, H - 0.6], [1.8, H - 0.34],
    [1.84, H + 1], [1.78, H + 1.15], [1.08, H + 1.15], [1.02, H + 1.05], [1.02, H], [-1.42, H], [-1.5, H - 0.08], [-1.5, H - 0.4], [-1.36, H - 0.55],
    [-1.36, 0.95], [-1.5, 0.8], [-1.5, 0],
  ]
  return drawn(outline, FLAME.module, 'masonry', heat)
}

/** A hewn merlon with a slot through its sloping cap. */
export function merlonGeometry(lite: boolean): THREE.BufferGeometry {
  const w = 0.92
  const shape = new THREE.Shape([[-w, 0], [w, 0], [w * 0.94, 0.95], [w * 0.62, 1.32], [0.16, 1.32], [0.1, 0.7], [-0.1, 0.7], [-0.16, 1.32], [-w * 0.62, 1.32], [-w * 0.94, 0.95]].map(([x, y]) => new THREE.Vector2(x, y)))
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.62, bevelEnabled: !lite, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 1 })
  geo.translate(0, 0, -0.31)
  return dress(geo, 'masonry', { crease: 0.1 })
}

/** A six-sided basalt column of radius 1, `FLAME.columnLength` tall, its top broken off at a slant. */
export function columnGeometry(seed: number): THREE.BufferGeometry {
  const rnd = makeRng(seed)
  const L = FLAME.columnLength
  const pos: number[] = []
  const at = (r: number, k: number, y: number): number[] => [Math.sin((k * Math.PI) / 3) * r, y, Math.cos((k * Math.PI) / 3) * r]
  const reach = Array.from({ length: 6 }, () => 0.93 + rnd() * 0.12)
  const slant = Array.from({ length: 6 }, (_, k) => L - 0.16 - 0.14 * Math.sin((k * Math.PI) / 3 + 0.6) - rnd() * 0.05)
  const quad = (a: number[], b: number[], c: number[], d: number[]): void => void pos.push(...a, ...b, ...c, ...a, ...c, ...d)
  for (let k = 0; k < 6; k++) {
    const j = (k + 1) % 6
    quad(at(reach[k], k, 0), at(reach[j], j, 0), at(reach[j], j, slant[j]), at(reach[k], k, slant[k]))
    quad(at(reach[k], k, slant[k]), at(reach[j], j, slant[j]), at(reach[j] * 0.8, j, slant[j] + 0.1), at(reach[k] * 0.8, k, slant[k] + 0.1))
    pos.push(...at(reach[k] * 0.8, k, slant[k] + 0.1), ...at(reach[j] * 0.8, j, slant[j] + 0.1), 0.05, L - 0.07, -0.04)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return dress(geo, 'basalt', { crease: 0.1 })
}

/** A blade of volcanic glass about 1 tall, struck into uneven facets. */
export function bladeGeometry(seed: number): THREE.BufferGeometry {
  const rnd = makeRng(seed)
  const sides = 6
  const levels = [[0, 0.15], [0.3, 0.18], [0.64, 0.115], [0.87, 0.05]]
  const lean = [(rnd() - 0.5) * 0.2, 0.06 + rnd() * 0.1]
  const rings = levels.map(([y, r], i) =>
    Array.from({ length: sides }, (_, k) => {
      const a = ((k + (rnd() - 0.5) * 0.55 + i * 0.22) / sides) * Math.PI * 2
      const d = r * (0.72 + rnd() * 0.5)
      return [Math.sin(a) * d * 1.25 + lean[0] * y * y, y + (rnd() - 0.5) * 0.1 * Math.min(1, i), Math.cos(a) * d * 0.72 + lean[1] * y * y]
    }),
  )
  const pos: number[] = []
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < sides; k++) {
      const j = (k + 1) % sides
      pos.push(...rings[i][k], ...rings[i][j], ...rings[i + 1][j], ...rings[i][k], ...rings[i + 1][j], ...rings[i + 1][k])
    }
  }
  const top = rings[rings.length - 1]
  for (let k = 0; k < sides; k++) pos.push(...top[k], ...top[(k + 1) % sides], lean[0] * 1.1 + 0.02, 1.04, lean[1] * 1.1)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return dress(geo, 'obsidian', { crease: 0.05 })
}

/** A forged pike: twisted square shaft, collar, barbs and a leaf-shaped head. */
export function pikeGeometry(lite: boolean): THREE.BufferGeometry {
  const shaft = new THREE.BoxGeometry(0.075, 1.5, 0.075, 1, lite ? 3 : 8, 1)
  const p = shaft.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const a = clamp((p.getY(i) + 0.45) / 0.9, 0, 1) * Math.PI
    const x = p.getX(i)
    const z = p.getZ(i)
    p.setXYZ(i, x * Math.cos(a) - z * Math.sin(a), p.getY(i), x * Math.sin(a) + z * Math.cos(a))
  }
  shaft.translate(0, 0.75, 0)
  const head = new THREE.LatheGeometry([[0.03, 1.45], [0.1, 1.68], [0.055, 1.95], [0, 2.3]].map(([r, y]) => new THREE.Vector2(r, y)), 4)
  head.scale(1, 1, 0.5)
  const parts = [dress(shaft, 'iron', { crease: 0.4 }), dress(head, 'iron', { crease: 0.1 }), turned([[0.045, 1.38], [0.085, 1.42], [0.085, 1.48], [0.03, 1.52]], 6, 'iron')]
  for (const side of [-1, 1]) {
    parts.push(bar(0.05, 0.36, 0.035, side * 0.15, 1.56, 0, (g) => {
      const q = g.getAttribute('position')
      for (let i = 0; i < q.count; i++) if (q.getY(i) > 0) q.setXYZ(i, q.getX(i) * 0.2 + side * 0.03, q.getY(i), q.getZ(i) * 0.3)
      g.rotateZ(-side * 0.55)
    }))
  }
  return join(parts)
}

/** An iron band across the wall's face, with its rivets. */
export function bandGeometry(lite: boolean): THREE.BufferGeometry {
  const L = FLAME.module
  const parts = [bar(L, 0.3, 0.07, 0, 0, 1.575), bar(L, 0.05, 0.1, 0, 0.14, 1.575), bar(L, 0.05, 0.1, 0, -0.14, 1.575)]
  const n = lite ? 6 : 12
  for (let k = 0; k < n; k++) {
    const g = new THREE.ConeGeometry(0.06, 0.05, lite ? 4 : 6, 1, true)
    g.rotateX(Math.PI / 2)
    g.translate(((k + 0.5) / n - 0.5) * L, 0, 1.63)
    parts.push(dress(g, 'iron', { crease: 1 }))
  }
  return join(parts)
}

/** A tower's masonry drum with its corbelled crown. */
export function drumGeometry(H: number, moat: boolean): THREE.BufferGeometry {
  const T = H + 3
  const heat: Heat = (_, y) => (moat ? Math.exp(-y * 0.6) * 0.5 : 0) + (y > T - 0.1 ? 0.35 : 0)
  return turned([
    [2.9, 0], [2.78, 1.1], [2.5, 1.35], [2.36, 3.2], [2.26, T - 1.9], [2.34, T - 1.75], [2.34, T - 1.5], [2.68, T - 1.05], [2.74, T - 0.95],
    [2.74, T + 0.42], [2.66, T + 0.5], [2.16, T + 0.5], [2.1, T + 0.42], [2.1, T], [0, T],
  ], 12, 'masonry', heat, 0.3)
}

/** The gate's arch: 10 m across, 6.9 m high at its middle, between the two gate towers. */
export function archGeometry(H: number): THREE.BufferGeometry {
  const half = 5.6
  const top = Math.max(H + 1.9, 8.4)
  const shape = new THREE.Shape()
  shape.moveTo(-half, 4.6)
  shape.lineTo(-half, top)
  shape.lineTo(-half * 0.6, top + 0.35)
  shape.lineTo(-half * 0.2, top + 0.75)
  shape.lineTo(half * 0.2, top + 0.75)
  shape.lineTo(half * 0.6, top + 0.35)
  shape.lineTo(half, top)
  shape.lineTo(half, 4.6)
  const steps = 12
  for (let i = 0; i <= steps; i++) {
    const x = 5.2 - (10.4 * i) / steps
    shape.lineTo(x, 4.6 + 2.3 * Math.pow(Math.max(0, 1 - (x / 5.2) ** 2), 0.62))
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 2.5, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.12, bevelSegments: 1 })
  geo.translate(0, 0, -1.25)
  return dress(geo, 'masonry', { heat: (_, y) => clamp((6.6 - y) * 0.12, 0, 0.25), crease: 0.25 })
}

/** The radius of a stack `y` metres up, of `S`. */
const stackRadius = (y: number, S: number): number => 1.35 + 0.95 * Math.pow(1 - clamp((y - 3.2) / (S - 3.2), 0, 1), 1.5)
const SLOTS = [0.52, 0.72]

export function stackStoneGeometry(S: number, lite: boolean): THREE.BufferGeometry {
  const profile: P2[] = [[2.75, 0], [2.75, 2.6], [2.6, 2.9], [2.3, 3.2]]
  const steps = 5
  for (let i = 1; i <= steps; i++) {
    const y = 3.2 + ((S - 2.2 - 3.2) * i) / steps
    profile.push([stackRadius(y, S), y])
  }
  profile.push([1.62, S - 1.7], [1.72, S - 1.55], [1.72, S - 1.2], [1.98, S - 0.85], [2.02, S - 0.1], [1.92, S], [1.5, S], [1.36, S - 0.2], [1.3, S - 1.6])
  const heat: Heat = (x, y, z) => {
    const throat = y > S - 0.4 ? 0.9 * (1 - clamp((Math.hypot(x, z) - 1.3) / 0.75, 0, 1)) + 0.12 : 0
    return Math.max(throat, y < 3 && z > 1 ? 0.35 * Math.exp(-y * 0.4) : 0)
  }
  const parts = [turned(profile, lite ? 14 : 22, 'masonry', heat, 0.55)]
  // The furnace mouth: a stepped arch standing out from the foot.
  const mouth = new THREE.Shape()
  mouth.moveTo(-1.35, 0)
  mouth.lineTo(-1.35, 1.7)
  mouth.lineTo(-0.85, 2.45)
  mouth.lineTo(0.85, 2.45)
  mouth.lineTo(1.35, 1.7)
  mouth.lineTo(1.35, 0)
  mouth.lineTo(0.78, 0)
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI
    mouth.lineTo(Math.cos(a) * 0.78, 0.95 + Math.sin(a) * 0.78)
  }
  mouth.lineTo(-0.78, 0)
  const m = new THREE.ExtrudeGeometry(mouth, { depth: 1.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.06, bevelSegments: 1 })
  m.translate(0, 0, 2.1)
  parts.push(dress(m, 'masonry', { crease: 0.3, heat: (x, y, z) => (Math.abs(x) < 0.95 && y < 1.9 ? 0.85 : z > 3 ? 0.25 : 0) }))
  return join(parts)
}

export function stackIronGeometry(S: number, lite: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const sides = lite ? 14 : 22
  const hoops = lite ? 4 : 6
  for (let k = 0; k < hoops; k++) {
    const y = 4 + ((S - 7) * k) / (hoops - 1)
    const r = stackRadius(y, S)
    parts.push(turned([[r, y - 0.16], [r + 0.09, y - 0.13], [r + 0.09, y + 0.13], [r - 0.02, y + 0.16]], sides, 'iron'))
    // Where the hoop is drawn tight.
    parts.push(bar(0.32, 0.42, 0.2, 0, y, -(r + 0.12)))
  }
  parts.push(turned([[2.02, S - 0.55], [2.12, S - 0.5], [2.12, S - 0.25], [1.98, S - 0.2]], sides, 'iron'))
  // Pikes round the crown.
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2
    const g = new THREE.ConeGeometry(0.075, 0.95, 4)
    g.translate(0, S + 0.2, 0)
    g.translate(Math.sin(a) * 2.1, 0, Math.cos(a) * 2.1)
    parts.push(dress(g, 'iron', { crease: 0.1 }))
  }
  // Frames and bars of the draught slots.
  for (const [i, share] of SLOTS.entries()) {
    const y = S * share
    const r = stackRadius(y, S)
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + i * 0.785
      const slot = join([
        bar(0.09, 1.5, 0.2, -0.27, y, r - 0.02), bar(0.09, 1.5, 0.2, 0.27, y, r - 0.02),
        bar(0.66, 0.1, 0.24, 0, y + 0.76, r - 0.02), bar(0.66, 0.1, 0.24, 0, y - 0.76, r + 0.02),
        bar(0.045, 1.5, 0.05, 0, y, r + 0.05),
      ])
      slot.rotateY(a)
      parts.push(slot)
    }
  }
  if (!lite) {
    // Rungs up the side that looks at the city.
    for (let y = 3.6; y < S - 2; y += 0.55) parts.push(bar(0.42, 0.045, 0.045, 0, y, -(stackRadius(y, S) + 0.17)))
  }
  // The furnace grate.
  for (let k = -2; k <= 2; k++) parts.push(bar(0.06, 1.7 - Math.abs(k) * 0.14, 0.06, k * 0.27, 0.8 - Math.abs(k) * 0.07, 2.95))
  parts.push(bar(1.5, 0.07, 0.08, 0, 0.55, 2.98), bar(1.4, 0.07, 0.08, 0, 1.15, 2.98))
  return join(parts)
}

/** Everything in a stack that burns: the throat, the draught slots, the furnace. */
export function stackGlowGeometry(S: number): THREE.BufferGeometry {
  const hot = (g: THREE.BufferGeometry, k: number): THREE.BufferGeometry => dress(g, 'lava', { heat: () => k, crease: 0.1 })
  const throat = new THREE.CircleGeometry(1.32, 14)
  throat.rotateX(-Math.PI / 2)
  throat.translate(0, S - 0.75, 0)
  const parts = [hot(throat, 0.7)]
  for (const [i, share] of SLOTS.entries()) {
    const r = stackRadius(S * share + 0.75, S)
    const back = stackRadius(S * share - 0.75, S)
    for (let k = 0; k < 4; k++) {
      const g = new THREE.PlaneGeometry(0.5, 1.5)
      g.rotateX(-Math.atan((back - r) / 1.5))
      g.translate(0, S * share, (r + back) / 2 + 0.035)
      g.rotateY((k / 4) * Math.PI * 2 + i * 0.785)
      parts.push(hot(g, 0.5))
    }
  }
  const fire = new THREE.PlaneGeometry(1.6, 1.8)
  fire.translate(0, 0.88, 2.82)
  parts.push(hot(fire, 0.62))
  return join(parts)
}

/** Three metres of the moat's rim: rough basalt blocks, warmed by the lava behind them. Runs along x. */
export function kerbGeometry(seed: number, lite: boolean): THREE.BufferGeometry {
  const rnd = makeRng(seed)
  const parts: THREE.BufferGeometry[] = []
  let x = -1.5
  for (const w of lite ? [1.62, 1.38] : [0.82, 0.62, 0.9, 0.66]) {
    const h = 0.5 + rnd() * 0.16
    const g = new THREE.BoxGeometry(w - 0.02, h, 0.62)
    const p = g.getAttribute('position')
    // Every corner a little off, and the top drawn in.
    const nudge = new Map<string, number[]>()
    for (let i = 0; i < p.count; i++) {
      const key = `${p.getX(i) > 0}${p.getY(i) > 0}${p.getZ(i) > 0}`
      const by = nudge.get(key) ?? [(rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.09, (rnd() - 0.5) * 0.09]
      nudge.set(key, by)
      const up = p.getY(i) > 0
      p.setXYZ(i, p.getX(i) * (up ? (lite ? 0.98 : 0.94) : 1) + by[0], p.getY(i) + (up ? by[1] : 0), p.getZ(i) * (up ? 0.72 : 1) + by[2])
    }
    g.translate(x + w / 2, h / 2, 0)
    x += w
    parts.push(dress(g, 'masonry', { crease: 0.1, heat: (_, y) => 0.3 + (y < 0.1 ? 0.35 : 0) }))
  }
  return join(parts)
}

/** An iron grate 0.8 across and `FLAME.grateLength` long; its top is `FLAME.grateY` up. */
export function grateGeometry(lite: boolean): THREE.BufferGeometry {
  const L = FLAME.grateLength
  const y = FLAME.grateY
  const parts = [
    bar(0.09, 0.09, L, -0.4, y - 0.045, 0), bar(0.09, 0.09, L, 0.4, y - 0.045, 0),
    bar(0.72, 0.09, 0.08, 0, y - 0.045, -L / 2 + 0.04), bar(0.72, 0.09, 0.08, 0, y - 0.045, L / 2 - 0.04),
  ]
  const n = lite ? 5 : 8
  for (let k = 1; k <= n; k++) parts.push(bar(0.72, 0.045, 0.05, 0, y - 0.03, (k / (n + 1) - 0.5) * L))
  for (const x of [-0.15, 0.15]) parts.push(bar(0.04, 0.035, L, x, y - 0.055, 0))
  return join(parts)
}

/** A standing brazier 1.2 m to its rim: three curled legs, a ribbed bowl, thorns round the edge. */
export function brazierGeometry(lite: boolean): THREE.BufferGeometry {
  const sides = lite ? 7 : 14
  const parts = [
    turned(lite ? [[0.05, 0.72], [0.34, 0.9], [0.5, 1.2], [0.55, 1.28], [0.46, 1.28], [0.2, 0.98]] : [[0.05, 0.72], [0.16, 0.76], [0.34, 0.9], [0.46, 1.08], [0.5, 1.2], [0.55, 1.22], [0.55, 1.28], [0.46, 1.28], [0.4, 1.12], [0.2, 0.98]], sides, 'iron'),
    turned(lite ? [[0.045, 0.12], [0.05, 0.75]] : [[0.045, 0.12], [0.045, 0.4], [0.1, 0.45], [0.1, 0.52], [0.045, 0.57], [0.05, 0.75]], 6, 'iron'),
    turned([[0.3, 0.2], [0.33, 0.21], [0.33, 0.25], [0.3, 0.26]], sides, 'iron'),
  ]
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2
    const path = new THREE.CatmullRomCurve3([[0.04, 0.62], [0.2, 0.5], [0.26, 0.28], [0.34, 0.1], [0.46, 0.03], [0.5, 0.1]].map(([x, y]) => new THREE.Vector3(x, y, 0)))
    const leg = new THREE.TubeGeometry(path, lite ? 4 : 10, 0.032, lite ? 3 : 4)
    leg.rotateY(a)
    parts.push(dress(leg, 'iron', { crease: 0.9 }))
  }
  const thorns = lite ? 6 : 10
  for (let k = 0; k < thorns; k++) {
    const g = new THREE.ConeGeometry(0.035, 0.3, 4)
    g.translate(0, 0.14, 0)
    g.rotateX(0.35)
    g.translate(0, 1.26, 0.52)
    g.rotateY((k / thorns) * Math.PI * 2)
    parts.push(dress(g, 'iron', { crease: 0.1 }))
  }
  return join(parts)
}

/** The coals heaped in it. */
export function coalsGeometry(seed: number): THREE.BufferGeometry {
  const rnd = makeRng(seed)
  const parts: THREE.BufferGeometry[] = []
  for (let k = 0; k < 9; k++) {
    const g = new THREE.IcosahedronGeometry(0.11 + rnd() * 0.07, 0)
    const r = k === 0 ? 0 : 0.14 + rnd() * 0.18
    g.rotateY(rnd() * 6)
    g.scale(1.2, 0.8, 1)
    g.translate(Math.sin(k * 0.785) * r, 1.24 - r * 0.25, Math.cos(k * 0.785) * r)
    const hot = 0.2 + rnd() * 0.38
    parts.push(dress(g, 'lava', { heat: () => hot, crease: 0.1 }))
  }
  return join(parts)
}

/** Silk 1.7 m wide and 4.4 m long, cut to two points, hanging from y = 0 at `BANNER_OUT`. */
export const BANNER_OUT = 0.42
export function bannerGeometry(lite: boolean): THREE.BufferGeometry {
  const [w, tall] = TILE.banner
  const geo = new THREE.PlaneGeometry(w, tall, lite ? 4 : 8, lite ? 10 : 22)
  const pos = geo.getAttribute('position')
  const uv = geo.getAttribute('uv')
  for (let i = 0; i < pos.count; i++) {
    const v = uv.getY(i)
    // The notch between the two points.
    const cut = (1 - Math.abs(uv.getX(i) - 0.5) * 2) * 0.17
    const vv = cut + (1 - cut) * v
    uv.setY(i, vv)
    pos.setXYZ(i, pos.getX(i) * (1 - (1 - vv) * 0.05), (vv - 1) * tall, BANNER_OUT)
  }
  geo.computeVertexNormals()
  geo.setAttribute('aHeat', new THREE.BufferAttribute(new Float32Array(pos.count), 1))
  return geo
}

/** The iron it hangs from: a rod with flame-shaped ends on two curled brackets. */
export function rodGeometry(lite: boolean): THREE.BufferGeometry {
  const w = TILE.banner[0]
  const rod = turned([[0.035, -w / 2 - 0.22], [0.035, w / 2 + 0.22]], 6, 'iron')
  rod.rotateZ(Math.PI / 2)
  const parts = [rod]
  for (const side of [-1, 1]) {
    const tip = turned([[0.03, 0], [0.08, 0.06], [0.075, 0.13], [0.03, 0.24], [0, 0.34]], 6, 'iron')
    tip.rotateZ(-side * Math.PI / 2)
    tip.translate(side * (w / 2 + 0.2), 0, 0)
    parts.push(tip)
  }
  for (const p of parts) p.translate(0, 0.02, BANNER_OUT)
  for (const side of [-1, 1]) {
    const x = side * (w / 2 + 0.1)
    parts.push(bar(0.05, 0.05, BANNER_OUT + 0.02, x, 0.02, BANNER_OUT / 2), bar(0.12, 0.5, 0.04, x, -0.12, 0.01))
    if (lite) continue
    const curl = new THREE.CatmullRomCurve3([[-0.32, 0.03], [-0.26, 0.2], [-0.1, 0.32], [-0.02, 0.38]].map(([y, z]) => new THREE.Vector3(x, y, z)))
    parts.push(dress(new THREE.TubeGeometry(curl, 6, 0.02, 4), 'iron', { crease: 0.9 }))
  }
  return join(parts)
}

const SPOUT_Y = 4.3
/** The snout the lava leaves the wall by. */
export function spoutGeometry(): THREE.BufferGeometry {
  const parts = [
    bar(1.5, 0.16, 1.1, 0, SPOUT_Y - 0.38, 2, (g) => g.rotateX(0.12)),
    bar(0.16, 0.5, 1.1, -0.67, SPOUT_Y - 0.1, 2, (g) => g.rotateX(0.12)),
    bar(0.16, 0.5, 1.1, 0.67, SPOUT_Y - 0.1, 2, (g) => g.rotateX(0.12)),
    bar(1.9, 0.22, 0.3, 0, SPOUT_Y + 0.5, 1.62), bar(0.24, 1.3, 0.3, -0.84, SPOUT_Y - 0.05, 1.62), bar(0.24, 1.3, 0.3, 0.84, SPOUT_Y - 0.05, 1.62),
  ]
  for (const x of [-0.45, 0, 0.45]) {
    const fang = new THREE.ConeGeometry(0.07, 0.42, 4)
    fang.rotateX(Math.PI)
    fang.translate(x, SPOUT_Y + 0.2, 1.72)
    parts.push(dress(fang, 'iron', { crease: 0.1 }))
  }
  return join(parts)
}

/** The lava pouring from it, thrown clear of the wall's foot into the moat. */
export function fallGeometry(lite: boolean): THREE.BufferGeometry {
  const steps = lite ? 8 : 14
  const across = 6
  const pos: number[] = []
  const uv: number[] = []
  const heat: number[] = []
  const index: number[] = []
  let run = 0
  let last: P2 = [1.35, SPOUT_Y - 0.12]
  for (let i = 0; i <= steps; i++) {
    const k = i / steps
    const z = 1.35 + k * 5.85
    const over = Math.max(0, (z - 2.45) / 4.75)
    const y = SPOUT_Y - 0.12 - k * 0.12 - over * over * (SPOUT_Y - 0.5)
    run += Math.hypot(z - last[0], y - last[1])
    last = [z, y]
    // Thins as it speeds up, sways a little, and spreads where it lands.
    const half = 0.5 - over * 0.24 + over ** 6 * 0.3
    const sway = Math.sin(over * 7) * 0.05 * over
    for (let j = 0; j <= across; j++) {
      const s = (j / across) * 2 - 1
      const ragged = Math.abs(s) === 1 ? 1 + 0.22 * Math.sin(i * 2.4 + s * 1.3) : 1
      pos.push(s * half * ragged + sway, y + (1 - s * s) * 0.13 * (1 - over * 0.4), z + (1 - s * s) * 0.16 * over)
      uv.push((s * half) / 3 + 0.5, (-run / 3) * 0.6)
      heat.push(0.3 + (1 - s * s) * 0.34 * (0.75 + 0.25 * Math.sin(i * 1.7 + j)))
      if (i < steps && j < across) {
        const a = i * (across + 1) + j
        index.push(a, a + across + 1, a + 1, a + 1, a + across + 1, a + across + 2)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('aHeat', new THREE.Float32BufferAttribute(heat, 1))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

/** Level sheets of lava, one mesh; V runs the way each one flows. */
export function poolsGeometry(pools: readonly LavaPool[], surface: 'lava' | 'paver' = 'lava'): THREE.BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const [tile] = TILE[surface]
  pools.forEach((p, i) => {
    const long = p.maxX - p.minX > p.maxZ - p.minZ
    for (const [a, b] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
      const x = a ? p.maxX : p.minX
      const z = b ? p.maxZ : p.minZ
      pos.push(x, p.y, z)
      nor.push(0, 1, 0)
      const at = surface === 'lava' ? i * 0.37 : 0
      uv.push(...(long ? [z / tile + at, x / tile] : [x / tile + at, z / tile]))
    }
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('aHeat', new THREE.BufferAttribute(new Float32Array(pos.length / 3), 1))
  return geo
}
