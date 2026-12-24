// The creatures' bodies, built in code. Metres at body length 1 for birds and fish (scaled by the instance); forward +z,
// up +y. Every geometry has position, normal, uv, color and `aRig`, which tells the shader what moves it.
import * as THREE from 'three'

type V3 = readonly [number, number, number]
type Rgb = readonly [number, number, number]

const { sin, cos, PI, max, min, sqrt, abs } = Math
const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const mix3 = (a: Rgb, b: Rgb, k: number): Rgb => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]
const step = (a: number, b: number, x: number): number => {
  const t = min(1, max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** 0xrrggbb as linear light, which is what vertex colours are. */
export function rgb(hex: number): Rgb {
  const c = new THREE.Color(hex)
  return [c.r, c.g, c.b]
}

interface Corner { p: V3; uv: readonly [number, number]; c: Rgb; /** see each creature */ rig?: readonly [number, number, number]; /** where it lies with the wing shut */ shut?: V3 }

/** Grids of corners, joined into one indexed geometry. */
export class Mesher {
  private readonly pos: number[] = []
  private readonly uv: number[] = []
  private readonly col: number[] = []
  private readonly rig: number[] = []
  private readonly shut: number[] = []
  private readonly index: number[] = []

  /** `at(i, j)` for i in 0..nu, j in 0..nv; faces look the way du x dv does. */
  grid(nu: number, nv: number, at: (u: number, v: number) => Corner): this {
    const base = this.pos.length / 3
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const { p, uv, c, rig = [0, 0, 0], shut = p } = at(i / nu, j / nv)
        this.pos.push(...p)
        this.uv.push(...uv)
        this.col.push(...c)
        this.rig.push(...rig)
        this.shut.push(...shut)
      }
    const row = nv + 1
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const a = base + i * row + j
        this.face(a, a + row, a + 1)
        this.face(a + 1, a + row, a + row + 1)
      }
    return this
  }

  /** Leaves out faces with no area: a loft's closed ends. */
  private face(a: number, b: number, c: number): void {
    const P = (i: number): V3 => [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]]
    const [p, q, r] = [P(a), P(b), P(c)]
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]
    const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]]
    const n = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
    if (n > 1e-10) this.index.push(a, b, c)
  }

  /** A tube along `n` stations; `ring(u)` gives the middle and the two half widths. */
  loft(nu: number, nv: number, ring: (u: number) => { z: number; y: number; rx: number; ry: number }, look: (u: number, a: number) => { c: Rgb; rig?: V3; uv?: readonly [number, number] }): this {
    // Whichever way it runs, its faces look out.
    const way = ring(1).z > ring(0).z ? 1 : -1
    return this.grid(nu, nv, (u, v) => {
      const a = v * PI * 2 * way
      const r = ring(u)
      return { p: [sin(a) * r.rx, r.y + cos(a) * r.ry, r.z], uv: [u * 3, v * 3], ...look(u, a) }
    })
  }

  ball(x: number, y: number, z: number, r: number, c: Rgb, rig: V3 = [0, 0, 0]): this {
    return this.grid(4, 6, (u, v) => {
      const a = v * PI * 2
      const b = u * PI
      return { p: [x + sin(b) * sin(a) * r, y + sin(b) * cos(a) * r, z - cos(b) * r], uv: [0, 0], c, rig }
    })
  }

  build(withShut: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('aRig', new THREE.Float32BufferAttribute(this.rig, 3))
    g.setIndex(this.index)
    if (withShut) {
      const shut = new THREE.BufferGeometry()
      shut.setAttribute('position', new THREE.Float32BufferAttribute(this.shut, 3))
      shut.setIndex(this.index)
      shut.computeVertexNormals()
      g.setAttribute('aShut', shut.getAttribute('position'))
      g.setAttribute('aShutN', shut.getAttribute('normal'))
    }
    g.computeVertexNormals()
    weldSeams(g)
    return g
  }
}

/** Corners at one spot whose normals are close share one: no seam down a loft's back. */
function weldSeams(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const at = new Map<string, number[]>()
  for (let i = 0; i < p.count; i++) {
    if (!(n.getX(i) || n.getY(i) || n.getZ(i))) n.setXYZ(i, 0, 1, 0)
    const k = `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`
    const list = at.get(k)
    if (list) list.push(i)
    else at.set(k, [i])
  }
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  for (const list of at.values()) {
    if (list.length < 2) continue
    a.fromBufferAttribute(n, list[0])
    const sum = new THREE.Vector3()
    const alike = list.filter((i) => b.fromBufferAttribute(n, i).dot(a) > 0.2)
    for (const i of alike) sum.add(b.fromBufferAttribute(n, i))
    if (sum.lengthSq() < 1e-6) continue
    sum.normalize()
    for (const i of alike) n.setXYZ(i, sum.x, sum.y, sum.z)
  }
}

// ---- birds

export interface BirdLook {
  /** [z, half width, half height, y] from the crown back to the rump. */
  body: readonly (readonly [number, number, number, number])[]
  back: number
  breast: number
  belly: number
  head: number
  /** Flight feathers: near the body, and at their ends. */
  wing: number
  tip: number
  bar?: number
  beak: number
  hooked: boolean
  /** Half span, the wrist's share of it, chord at the shoulder and at the tip. */
  span: number
  wrist: number
  chord: number
  tipChord: number
  /** How far back the hand sweeps, and how far the last feathers stand apart. */
  sweep: number
  fingers: number
  feathers: number
  tail: { length: number; spread: number; fork: number; color: number; band?: number }
  /** Leg length; 0 keeps them tucked away for good. */
  legs: number
  leg: number
}

/** Shoulder and wrist, in body lengths: the shader's hinges. */
export const hinge = (b: BirdLook): [number, number] => [b.body[3][1] * 0.72, b.span * b.wrist]

/** The feather picture's two halves: one long feather in the lower, small overlapping ones in the upper, there and back. */
const vane = (v: number): number => 0.01 + v * 0.48
const plume = (v: number): number => 0.52 + 0.46 * abs((((v % 1) + 1) % 1) * 2 - 1)

/**
 * `aRig` of a bird: x the wing (its side times how far out, 0 at the shoulder .. 1; 0 = no wing),
 * y how much it goes with the head, z how much with the legs.
 */
export function birdGeometry(b: BirdLook): THREE.BufferGeometry {
  const m = new Mesher()
  const at = (u: number): { z: number; y: number; rx: number; ry: number } => {
    const f = u * (b.body.length - 1)
    const i = min(b.body.length - 2, Math.floor(f))
    const k = f - i
    const P = (n: number, j: number): number => b.body[min(b.body.length - 1, max(0, n))][j]
    const c = (j: number): number => {
      const [p0, p1, p2, p3] = [P(i - 1, j), P(i, j), P(i + 1, j), P(i + 2, j)]
      return p1 + 0.5 * k * (p2 - p0 + k * (2 * p0 - 5 * p1 + 4 * p2 - p3 + k * (3 * (p1 - p2) + p3 - p0)))
    }
    return { z: c(0), rx: max(0, c(1)), ry: max(0, c(2)), y: c(3) }
  }
  /** The body's cross-section at a z: the stations are not evenly spaced. */
  const across = (z: number): ReturnType<typeof at> => {
    let lo = 0.3
    let hi = 0.97
    for (let i = 0; i < 14; i++) {
      const u = (lo + hi) / 2
      if (at(u).z > z) lo = u
      else hi = u
    }
    return at(lo)
  }
  const back = rgb(b.back)
  const breast = rgb(b.breast)
  const belly = rgb(b.belly)
  const head = rgb(b.head)
  const wing = rgb(b.wing)
  const tip = rgb(b.tip)
  const bar = b.bar === undefined ? null : rgb(b.bar)
  const neck = b.body[3][0]
  const crown = b.body[0][0]
  const headK = (z: number): number => step(neck, mix(neck, crown, 0.55), z)
  m.loft(16, 10, at, (u, a) => {
    const { z } = at(u)
    const under = step(0.15, -0.55, cos(a))
    const skin = mix3(back, mix3(breast, belly, step(0.3, 0.75, u)), under)
    return { c: mix3(skin, head, headK(z)), rig: [0, headK(z), 0], uv: [u * 3.2, plume(a / (PI * 2))] }
  })
  // Beak, and eyes set into the sides of the head.
  const face = at(0.03)
  const beak = rgb(b.beak)
  const L = face.z
  const bl = b.hooked ? 0.075 : 0.07
  m.loft(3, 6, (u) => ({ z: L - 0.012 + u * bl, y: face.y - (b.hooked ? 0.035 * u * u : 0.012 * u), rx: 0.02 * (1 - u) ** 0.8, ry: (b.hooked ? 0.03 : 0.018) * (1 - u) ** 0.7 }), () => ({ c: beak, rig: [0, 1, 0] }))
  const eye = at(0.13)
  for (const s of [-1, 1]) m.ball(s * eye.rx * 0.86, eye.y + eye.ry * 0.3, eye.z, 0.0115, [0.012, 0.009, 0.007], [0, 1, 0])

  // Tail: feathers fanned from the rump, the outer ones under the middle ones.
  const rump = at(0.97)
  const tail = rgb(b.tail.color)
  const band = b.tail.band === undefined ? tail : rgb(b.tail.band)
  for (let i = 0; i < 6; i++) {
    const f = (i / 5) * 2 - 1
    const a = f * b.tail.spread
    const len = b.tail.length * (1 - b.tail.fork + b.tail.fork * f * f * 1.6)
    m.grid(3, 2, (u, v) => {
      const w = (v - 0.5) * 0.085 * (0.7 + 0.5 * u) * (u > 0.99 ? 0.72 : 1)
      const d = u * len
      return {
        p: [f * 0.02 - sin(a) * -d + cos(a) * w, rump.y + 0.012 - abs(f) * 0.012 - d * 0.04, rump.z + 0.05 - cos(a) * d + sin(a) * w],
        uv: [u * 0.9, vane(v)], c: mix3(tail, band, step(0.62, 0.78, u)),
      }
    })
  }

  // Wings: coverts over the bone, and a row of flight feathers.
  const [hx] = hinge(b)
  const shoulder = at(0.52)
  const bone = (s: number): { x: number; z: number } => {
    const w = b.wrist
    const fwd = 0.1 * b.chord
    return s < w
      ? { x: hx + s * b.span, z: shoulder.z + fwd * (s / w) }
      : { x: hx + s * b.span, z: shoulder.z + fwd - b.sweep * ((s - w) / (1 - w)) ** 1.4 }
  }
  /** The shut wing on the flank: `d` from the shoulder back to the rump, 0..1, `up` -0.6 by the spine .. 0.6 low down. */
  const flank = (side: number, d: number, up: number, over: number): V3 => {
    const z = mix(shoulder.z + 0.07, rump.z - 0.02, d)
    const r = across(min(z, shoulder.z + 0.02))
    // It narrows toward the tail, along the back.
    const a = 0.98 - d * 0.22 + up * 0.95 * (1 - 0.72 * d * d)
    const pad = 0.022 + over
    return [side * sin(a) * (r.rx + pad), r.y + cos(a) * (r.ry + pad), z]
  }
  for (const side of [-1, 1]) {
    const n = b.feathers
    for (let i = 0; i < n; i++) {
      const s = 0.03 + (0.97 * i) / (n - 1)
      const root = bone(s)
      const hand = step(b.wrist * 0.8, 1, s)
      // From straight back at the body to nearly straight out at the tip.
      const a = hand * (0.95 + b.fingers * 0.3)
      const len = mix(b.chord, b.tipChord, hand) * (1 - 0.1 * step(0.9, 1, s))
      const gap = (b.span / (n - 1)) * (1.55 - 0.35 * hand)
      m.grid(4, 2, (u, v) => {
        // Rounded at the end; the last ones narrow into fingers.
        const w = (0.5 - v) * gap * (1 - 0.6 * step(0.6, 1, u)) * (1 - hand * b.fingers * 0.55 * step(0.45, 0.8, u))
        const d = u * len
        const camber = 0.055 * b.chord * sin(u * PI * 0.9)
        const x = root.x + sin(a) * d + cos(a) * w
        const z = root.z - cos(a) * d + sin(a) * w
        const c = mix3(wing, tip, max(step(0.55, 0.95, u) * 0.8, hand * 0.75))
        const out = min(1, max(0.001, (x - hx) / b.span))
        return {
          p: [side * x, shoulder.y + shoulder.ry * 0.45 + camber - v * 0.006 - i * 0.0006, z],
          uv: [u, vane(v)], c: bar && u > 0.5 && u < 0.8 && s < b.wrist * 1.2 ? bar : c,
          rig: [side * out, 0, 0],
          // Only their ends show from under the coverts, the hand's the longest and lowest.
          shut: flank(side, mix(0.3, 0.66 + 0.36 * s, u), mix(-0.5, 0.42, s) + (v - 0.5) * 0.3, s * 0.006),
        }
      })
    }
    m.grid(8, 3, (u, v) => {
      const s = u * 0.94
      const r = bone(s)
      const c = mix(b.chord * 0.52, b.tipChord * 0.2, step(0.1, 1, s))
      const thick = 0.03 * (1 - s * 0.7)
      return {
        p: [side * (r.x - (u === 0 ? hx * 0.5 : 0)), shoulder.y + shoulder.ry * 0.45 + 0.008 + thick * sin((0.12 + v * 0.88) * PI), r.z + c * 0.13 - v * c],
        uv: [v * 0.7, plume(u * 2)], c: mix3(back, wing, v * 0.7),
        rig: [side * max(0.001, s), 0, 0],
        shut: flank(side, v * (0.6 - 0.12 * abs(u - 0.4)), mix(-0.62, 0.6, u) * (0.55 + 0.45 * sin(min(1, v * 1.6 + 0.12) * PI * 0.5)), 0.014 * sin((0.1 + v * 0.8) * PI)),
      }
    })
  }

  if (b.legs) {
    const c = rgb(b.leg)
    const hip = at(0.6)
    const tube = (p0: V3, p1: V3, r: number): void => {
      const d = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize()
      const e = abs(d.y) > 0.8 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)
      const f = e.clone().cross(d).normalize()
      e.copy(d).cross(f)
      m.grid(1, 5, (u, v) => {
        const a = v * PI * 2
        const rr = r * (1 - u * 0.35)
        return {
          p: [mix(p0[0], p1[0], u) + (f.x * sin(a) + e.x * cos(a)) * rr, mix(p0[1], p1[1], u) + (f.y * sin(a) + e.y * cos(a)) * rr, mix(p0[2], p1[2], u) + (f.z * sin(a) + e.z * cos(a)) * rr],
          uv: [0, 0], c, rig: [0, 0, 1],
        }
      })
    }
    for (const s of [-1, 1]) {
      const x = s * 0.075
      const knee: V3 = [x, b.legs * 0.55, hip.z - 0.03]
      const foot: V3 = [x, 0.012, hip.z + 0.02]
      tube([x, hip.y - hip.ry * 0.7, hip.z + 0.02], knee, 0.028)
      tube(knee, foot, 0.013)
      for (const a of [-0.55, 0, 0.55, PI]) tube(foot, [x + sin(a) * 0.085, 0.006, foot[2] + cos(a) * (a === PI ? 0.05 : 0.09)], 0.011)
    }
  }
  return m.build(true)
}

const FLIER_Y = 0
export const KITE_LOOK: BirdLook = {
  body: [
    [0.5, 0, 0, FLIER_Y + 0.02], [0.46, 0.055, 0.055, 0.022], [0.38, 0.07, 0.068, 0.015], [0.28, 0.085, 0.082, 0], [0.12, 0.112, 0.105, -0.01],
    [-0.08, 0.1, 0.092, -0.008], [-0.26, 0.06, 0.055, 0.002], [-0.38, 0.02, 0.02, 0.01],
  ],
  back: 0x5d4330, breast: 0x9a7350, belly: 0xb48f68, head: 0xcdbda2, wing: 0x6b4d36, tip: 0x241a15, bar: 0x8a6a4a,
  beak: 0x2b2a2c, hooked: true, span: 1.22, wrist: 0.46, chord: 0.36, tipChord: 0.52, sweep: 0.1, fingers: 1, feathers: 17,
  tail: { length: 0.4, spread: 0.34, fork: 0.24, color: 0x8b5c3a, band: 0x3d2a20 }, legs: 0, leg: 0,
}
export const SWIFT_LOOK: BirdLook = {
  body: [
    [0.5, 0, 0, 0.01], [0.46, 0.06, 0.055, 0.012], [0.38, 0.085, 0.08, 0.008], [0.28, 0.098, 0.092, 0], [0.12, 0.11, 0.105, -0.005],
    [-0.08, 0.092, 0.085, 0], [-0.26, 0.055, 0.05, 0.004], [-0.38, 0.018, 0.018, 0.008],
  ],
  back: 0x2b3038, breast: 0xd9d4c8, belly: 0xe9e6de, head: 0x23272e, wing: 0x353b45, tip: 0x15171b,
  beak: 0x17171a, hooked: false, span: 1.12, wrist: 0.24, chord: 0.24, tipChord: 0.5, sweep: 0.42, fingers: 0.1, feathers: 18,
  tail: { length: 0.36, spread: 0.26, fork: 0.42, color: 0x23272e }, legs: 0, leg: 0,
}
export const DOVE_LOOK: BirdLook = {
  body: [
    [0.4, 0, 0, 0.665], [0.375, 0.052, 0.052, 0.667], [0.315, 0.068, 0.07, 0.655], [0.24, 0.085, 0.1, 0.55], [0.11, 0.152, 0.165, 0.415],
    [-0.08, 0.162, 0.155, 0.375], [-0.26, 0.095, 0.085, 0.36], [-0.4, 0.03, 0.03, 0.35],
  ],
  back: 0x8f959c, breast: 0x9c8488, belly: 0xb2b0ae, head: 0x59636f, wing: 0x7d858e, tip: 0x3a3d42, bar: 0x33363b,
  beak: 0x3c3634, hooked: false, span: 0.98, wrist: 0.42, chord: 0.36, tipChord: 0.46, sweep: 0.14, fingers: 0.45, feathers: 14,
  tail: { length: 0.36, spread: 0.2, fork: -0.05, color: 0x858b92, band: 0x2f3237 }, legs: 0.27, leg: 0xb5584a,
}

// ---- butterflies and moths

export interface WingLook {
  /** Reach of the fore and hind wing by the angle round the root: 0 straight ahead, 1 straight back. */
  fore: (k: number) => number
  hind: (k: number) => number
  body: number
  /** Thorax half width; a moth's is stout and furred. */
  stout: number
  feathered: boolean
}

const lobe = (k: number, at: number, wide: number): number => Math.exp(-(((k - at) / wide) ** 2))

export const BUTTERFLY_LOOK: WingLook = {
  fore: (k) => 0.36 + 0.68 * lobe(k, 0.24, 0.24) + 0.05 * sin(k * 30) * k,
  hind: (k) => 0.4 + 0.36 * lobe(k, 0.42, 0.34) + 0.035 * sin(k * 34) + 0.12 * lobe(k, 0.8, 0.08),
  body: 0x2a2320, stout: 0.05, feathered: false,
}
export const MOTH_LOOK: WingLook = {
  fore: (k) => 0.34 + 0.62 * lobe(k, 0.32, 0.27) + 0.02 * sin(k * 26),
  hind: (k) => 0.42 + 0.26 * lobe(k, 0.45, 0.4) + 0.02 * sin(k * 22),
  body: 0x4a3326, stout: 0.085, feathered: true,
}

/** `aRig`: x the wing's side (0 = body), y 1 on a hind wing, z 1 on a wing. Uv: out from the root, and the angle. */
export function wingedGeometry(w: WingLook): THREE.BufferGeometry {
  const m = new Mesher()
  const body = rgb(w.body)
  const dark = mix3(body, [0, 0, 0], 0.5)
  const S = w.stout
  // Head, thorax, waist, abdomen.
  const rings: V3[] = [[0.36, 0, 0], [0.33, S * 0.6, 0.004], [0.27, S * 0.5, 0], [0.2, S, 0.01], [0.08, S * 0.95, 0.008], [0.02, S * 0.5, 0], [-0.12, S * 0.72, -0.012], [-0.32, S * 0.42, -0.03], [-0.42, 0, -0.04]]
  m.loft(rings.length - 1, 7, (u) => {
    const r = rings[Math.round(u * (rings.length - 1))]
    return { z: r[0], rx: r[1], ry: r[1], y: r[2] }
  }, (u) => ({ c: Math.round(u * 8) % 2 ? body : dark }))
  for (const s of [-1, 1]) {
    m.ball(s * S * 0.5, 0.012, 0.325, S * 0.32, [0.015, 0.01, 0.008])
    m.grid(4, 1, (u, v) => {
      const wide = w.feathered ? 0.05 * sin(u * PI * 0.9) + 0.008 : u > 0.9 ? 0.028 : 0.009
      return { p: [s * (0.015 + u * 0.17) + (v - 0.5) * wide, 0.02 + 0.07 * u, 0.34 + 0.22 * u - (v - 0.5) * wide * s], uv: [0, 0], c: dark }
    })
    for (const hind of [1, 0]) {
      const reach = hind ? w.hind : w.fore
      const [from, to] = hind ? [1.15, 2.95] : [0.32, 1.75]
      const root: V3 = [s * S * 0.55, hind ? 0.008 : 0.016, hind ? 0.07 : 0.16]
      m.grid(4, 14, (u, v) => {
        const a = mix(from, to, v)
        const r = max(0.02, u) * reach(v)
        return {
          p: [root[0] + s * sin(a) * r, root[1] + 0.05 * r * sin(u * PI) - 0.02 * r * sin(v * PI * 7) * u * 0.35, root[2] + cos(a) * r],
          // The fore wing has the picture's lower half, the hind wing the upper.
          uv: [0.02 + u * 0.96, (hind ? 0.5 : 0) + 0.02 + v * 0.46],
          c: [1, 1, 1], rig: [s, hind, 1],
        }
      })
    }
  }
  return m.build(false)
}

// ---- fish

/** A carp's body. `aRig.x`: how far down the body, 0 nose .. 1 tail, so the swing grows toward the tail. */
export function fishGeometry(): THREE.BufferGeometry {
  const m = new Mesher()
  const S: readonly V3[] = [[0.5, 0.012, 0.012], [0.46, 0.045, 0.05], [0.36, 0.078, 0.095], [0.2, 0.092, 0.128], [0, 0.085, 0.125], [-0.18, 0.058, 0.088], [-0.32, 0.03, 0.05], [-0.4, 0.014, 0.044]]
  const at = (u: number): { z: number; y: number; rx: number; ry: number } => {
    const f = u * (S.length - 1)
    const i = min(S.length - 2, Math.floor(f))
    const k = f - i
    const e = k * k * (3 - 2 * k) * 0.35 + k * 0.65
    return { z: mix(S[i][0], S[i + 1][0], k), rx: mix(S[i][1], S[i + 1][1], e), ry: mix(S[i][2], S[i + 1][2], e), y: 0 }
  }
  const down = (z: number): number => min(1, max(0, 0.5 - z))
  const white: Rgb = [1, 1, 1]
  const shade: Rgb = [0.42, 0.47, 0.52]
  m.grid(14, 12, (u, v) => {
    const a = v * PI * -2
    const r = at(u)
    // The mouth is a blunt end, closed.
    const rx = u === 0 ? 0 : r.rx
    const ry = u === 0 ? 0 : r.ry
    return { p: [sin(a) * rx, cos(a) * ry, r.z], uv: [u * 5, v * 4], c: mix3(white, shade, step(0.2, 0.95, cos(a))), rig: [down(r.z), 0, 0] }
  })
  for (const s of [-1, 1]) m.ball(s * 0.066, 0.022, 0.385, 0.017, [0.02, 0.018, 0.015], [down(0.385), 0, 0])
  const fin = (nu: number, nv: number, p: (u: number, v: number) => V3): void => {
    m.grid(nu, nv, (u, v) => {
      const q = p(u, v)
      // Thin toward the edge: paler, with the rays showing.
      return { p: q, uv: [u * 0.3, v * 1.5], c: mix3([0.8, 0.8, 0.82], v * (nu * 1.0) % 2 ? shade : white, 0.35 * u), rig: [down(q[2]), 0, 0] }
    })
  }
  // Back fin, forked tail, belly fin, and the pair at the breast.
  fin(2, 6, (u, v) => [0, 0.1 + u * (0.1 * (1 - v * 0.65)) - v * 0.025, 0.14 - v * 0.3 - u * 0.05])
  fin(3, 6, (u, v) => {
    const f = v * 2 - 1
    return [0, f * (0.036 + u * 0.135), -0.385 - u * (0.09 + 0.12 * abs(f))]
  })
  fin(2, 3, (u, v) => [0, -0.075 - u * 0.075 * (1 - v * 0.5), -0.14 - v * 0.09 - u * 0.05])
  for (const s of [-1, 1]) fin(2, 3, (u, v) => [s * (0.075 + u * 0.115), -0.055 - u * 0.045, 0.24 - v * 0.075 * (1 - u * 0.55) - u * 0.12])
  return m.build(false)
}

// ---- the rest

/** A blossom petal, cupped, with the notch at its end. 1 long. */
export function petalGeometry(): THREE.BufferGeometry {
  const base = rgb(0xf0a9bb)
  const pale = rgb(0xfdeef0)
  return new Mesher().grid(4, 4, (u, v) => {
    const f = v * 2 - 1
    const w = 0.42 * sin(PI * min(1, 0.06 + u * 0.8)) ** 0.8
    return { p: [f * w, 0.16 * f * f * u + 0.13 * sin(u * PI) * -1 + 0.13, -0.5 + u * (1 - 0.13 * (1 - abs(f)) * u)], uv: [u, v], c: mix3(base, pale, step(0, 0.7, u)) }
  }).build(false)
}

/** A sliver of ice: six sides, pointed at both ends. 1 long. */
export function shardGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.12, 0.16, 0.45, 6, 1, true)
  const parts = [g, new THREE.ConeGeometry(0.12, 0.33, 6, 1, true).translate(0, 0.39, 0), new THREE.ConeGeometry(0.16, 0.24, 6, 1, true).rotateX(PI).translate(0, -0.345, 0)]
  const pos: number[] = []
  for (const p of parts) {
    const flat = p.toNonIndexed()
    pos.push(...(flat.getAttribute('position').array as Float32Array))
    flat.dispose()
    p.dispose()
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.computeVertexNormals()
  return out
}

export function dropGeometry(): THREE.BufferGeometry {
  // Drawn out along its flight.
  return new THREE.IcosahedronGeometry(1, 1).scale(0.75, 0.75, 1.7)
}

export const cardGeometry = (): THREE.BufferGeometry => new THREE.PlaneGeometry(1, 1)
/** Lies on the ground, facing up. */
export const discGeometry = (): THREE.BufferGeometry => new THREE.PlaneGeometry(2, 2).rotateX(-PI / 2)

export const triangles = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3
/** Longest radius, for the checks. */
export function reachOf(g: THREE.BufferGeometry): number {
  const p = g.getAttribute('position')
  let r = 0
  for (let i = 0; i < p.count; i++) r = max(r, sqrt(p.getX(i) ** 2 + p.getY(i) ** 2 + p.getZ(i) ** 2))
  return r
}
