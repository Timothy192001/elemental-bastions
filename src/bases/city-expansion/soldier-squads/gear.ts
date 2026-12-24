// What the soldiers carry, per faction (weapon, shield, colours), and Flame's hood: made from numbers, no files. Each piece is
// built in the frame of what holds it: the weapon along +y with the grip at 0, its front +z; the shield in the x-y plane with
// its face to +z and the arm behind its middle; the hood round the middle of the head.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { emblemShapes } from '../../city-details/banners-emblems-water/index.ts'

export interface SquadLook {
  weapon: 'halberd' | 'glaive' | 'trident' | 'winged'
  shield: 'slab' | 'round' | 'shell' | 'leaf'
  /** 0xrrggbb: shield face, its second colour, metal trim, dark metal, wood, banner cloth, banner sign */
  face: number
  field: number
  trim: number
  steel: number
  wood: number
  banner: number
  sign: number
  /** this fighter's own hood lies on its shoulders: one is drawn up over its head */
  hood: boolean
}

export const SQUAD_LOOKS: Readonly<Record<FactionId, Readonly<SquadLook>>> = {
  stone: { weapon: 'halberd', shield: 'slab', face: 0x55613c, field: 0x3a452b, trim: 0xb8893a, steel: 0x8d8a80, wood: 0x5d4329, banner: 0x3f6b34, sign: 0xd9c78c, hood: false },
  tide: { weapon: 'trident', shield: 'shell', face: 0x2a5f92, field: 0x1c3c62, trim: 0xc3ccd4, steel: 0xaab6c0, wood: 0x54493f, banner: 0x1f5f9c, sign: 0xe4eef4, hood: false },
  flame: { weapon: 'glaive', shield: 'round', face: 0x7a1d18, field: 0x2c2322, trim: 0xc8963c, steel: 0x7d7670, wood: 0x3a261c, banner: 0xa3221c, sign: 0xf0b04a, hood: true },
  gale: { weapon: 'winged', shield: 'leaf', face: 0xcabf9f, field: 0x7f95a4, trim: 0xc99a45, steel: 0xbcbdb8, wood: 0x8a6a45, banner: 0xd9d4c2, sign: 0xd0742c, hood: false },
}

/** Which soldiers show a piece: everybody, those with a weapon, the bearer of the colours. */
export const WORN = { all: 0, armed: 1, bearer: 2 } as const
export type Worn = (typeof WORN)[keyof typeof WORN]
/** What a piece moves with. */
export type Holder = 'fist' | 'arm' | 'head'

export interface GearPiece {
  holder: Holder
  worn: Worn
  /** Surface: `cloth` the coat's own, `art` the painted picture (see `paintArt`), `plain` colour on worn metal or wood. */
  look: 'plain' | 'cloth' | 'art'
  rough: number
  metal: number
  position: number[]
  normal: number[]
  uv: number[]
  /** linear rgb per corner */
  color: number[]
  index: number[]
}

type V = readonly [number, number, number]
const C = new THREE.Color()

class Shape {
  readonly pieces: GearPiece[] = []
  private now!: GearPiece

  part(holder: Holder, worn: Worn, rough: number, metal: number, look: GearPiece['look'] = 'plain'): this {
    this.now = { holder, worn, rough, metal, look, position: [], normal: [], uv: [], color: [], index: [] }
    this.pieces.push(this.now)
    return this
  }

  /** A grid of points; `closed`: the last column meets the first. Normals from its neighbours. */
  grid(rows: number, cols: number, at: (u: number, v: number) => V, color: number | ((u: number, v: number) => number), o: { closed?: boolean; flip?: boolean; scale?: number; uv?: (p: V, u: number, v: number) => readonly [number, number] } = {}): void {
    const { now } = this, base = now.position.length / 3, w = cols + 1
    const p: THREE.Vector3[] = []
    for (let i = 0; i <= rows; i++) for (let j = 0; j < w; j++) p.push(new THREE.Vector3(...at(j / cols, i / rows)))
    const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3()
    for (let i = 0; i <= rows; i++) for (let j = 0; j < w; j++) {
      const q = p[i * w + j]
      const l = o.closed ? (j === 0 ? cols - 1 : j - 1) : Math.max(0, j - 1), r = o.closed ? (j === cols ? 1 : j + 1) : Math.min(cols, j + 1)
      // (where a row closes to a point, the next row says which way it faces)
      let row = i
      if (p[i * w].distanceToSquared(p[i * w + (cols >> 1)]) < 1e-10) row = i === 0 ? 1 : i - 1
      a.subVectors(p[row * w + r], p[row * w + l])
      b.subVectors(p[Math.min(rows, i + 1) * w + j], p[Math.max(0, i - 1) * w + j])
      n.crossVectors(b, a)
      if (n.lengthSq() < 1e-16) n.set(0, 1, 0)
      n.normalize().multiplyScalar(o.flip ? -1 : 1)
      now.position.push(q.x, q.y, q.z)
      now.normal.push(n.x, n.y, n.z)
      if (o.uv) now.uv.push(...o.uv([q.x, q.y, q.z], j / cols, i / rows))
      else now.uv.push((j / cols) * (o.scale ?? 1), (i / rows) * (o.scale ?? 1))
      C.setHex(typeof color === 'function' ? color(j / cols, i / rows) : color)
      now.color.push(C.r, C.g, C.b)
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const k = base + i * w + j, t = o.flip ? [k, k + 1, k + w, k + 1, k + w + 1, k + w] : [k, k + w, k + 1, k + 1, k + w, k + w + 1]
      now.index.push(...t)
    }
  }

  /** A turned bar along y: [height, radius] from the top down. */
  bar(line: readonly (readonly [number, number])[], sides: number, color: number, z = 0, x = 0): void {
    this.grid(line.length - 1, sides, (u, v) => {
      const [y, r] = line[Math.round(v * (line.length - 1))], a = u * Math.PI * 2
      return [x + Math.sin(a) * r, y, z + Math.cos(a) * r]
    }, color, { closed: true })
  }

  /** A flat blade in the y-z plane (points are [forward, up]) with a ground edge: thick in the middle, sharp at the rim. */
  blade(outline: readonly (readonly [number, number])[], y0: number, thick: number, color: number): void {
    const { now } = this, n = outline.length
    const cz = outline.reduce((s, q) => s + q[0], 0) / n, cy = outline.reduce((s, q) => s + q[1], 0) / n
    C.setHex(color)
    for (const s of [1, -1]) for (let i = 0; i < n; i++) {
      const a = outline[i], b = outline[(i + 1) % n], base = now.position.length / 3
      const pts: V[] = [[s * thick, y0 + cy, cz], [0, y0 + a[1], a[0]], [0, y0 + b[1], b[0]]]
      const u = new THREE.Vector3(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]), v = new THREE.Vector3(pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2])
      const m = u.cross(v).normalize(), turned = m.x * s < 0
      if (turned) m.negate()
      for (const q of pts) {
        now.position.push(...q)
        now.normal.push(m.x, m.y, m.z)
        now.uv.push(0, 0)
        now.color.push(C.r, C.g, C.b)
      }
      now.index.push(base, base + (turned ? 2 : 1), base + (turned ? 1 : 2))
    }
  }
}

/** The grip's height over the ground: how long the shaft is below the fist. */
export const GRIP_HEIGHT = 1.12
const TOP = 0.98

function weapon(s: Shape, l: Readonly<SquadLook>): void {
  const foot = 0.05 - GRIP_HEIGHT
  s.part('fist', WORN.all, 0.62, 0).bar([[TOP, 0.0145], [0.2, 0.0155], [foot + 0.05, 0.0145]], 7, l.wood)
  s.part('fist', WORN.all, 0.4, 0.85).bar([[foot + 0.1, 0.019], [foot + 0.03, 0.02], [foot, 0.004]], 7, l.steel)
  s.part('fist', WORN.all, 0.75, 0).bar([[0.13, 0.016], [0.12, 0.019], [-0.12, 0.019], [-0.13, 0.016]], 7, 0x3a281c)
  s.part('fist', WORN.armed, 0.38, 0.85).bar([[TOP + 0.05, 0.012], [TOP + 0.03, 0.021], [TOP - 0.12, 0.021], [TOP - 0.13, 0.016]], 8, l.trim)
  // a tuft in the faction's colour
  s.part('fist', WORN.armed, 0.95, 0).bar([[TOP - 0.13, 0.018], [TOP - 0.16, 0.034], [TOP - 0.25, 0.03], [TOP - 0.29, 0.006]], 8, l.banner)
  s.part('fist', WORN.armed, 0.28, 0.9)
  const y = TOP
  const spike = (h: number, w: number): void => s.blade([[-w * 0.4, 0], [-w, h * 0.3], [0, h], [w, h * 0.3], [w * 0.4, 0]], y, 0.008, l.steel)
  if (l.weapon === 'halberd') {
    spike(0.34, 0.028)
    s.blade([[0.012, -0.02], [0.06, 0.0], [0.15, -0.07], [0.178, 0.02], [0.18, 0.1], [0.155, 0.18], [0.06, 0.1], [0.012, 0.12]], y, 0.009, l.steel)
    s.blade([[-0.012, 0.02], [-0.012, 0.1], [-0.08, 0.085], [-0.14, 0.03], [-0.07, 0.04]], y, 0.008, l.steel)
  } else if (l.weapon === 'glaive') {
    s.blade([[-0.02, 0], [-0.03, 0.14], [-0.024, 0.27], [0.01, 0.4], [0.075, 0.5], [0.078, 0.38], [0.064, 0.24], [0.042, 0.1], [0.022, 0]], y, 0.009, l.steel)
  } else if (l.weapon === 'trident') {
    spike(0.4, 0.024)
    for (const k of [1, -1]) s.blade([[0.01 * k, 0.03], [0.012 * k, 0.07], [0.07 * k, 0.1], [0.08 * k, 0.2], [0.1 * k, 0.33], [0.118 * k, 0.2], [0.108 * k, 0.08], [0.06 * k, 0.04]], y, 0.008, l.steel)
  } else {
    s.blade([[-0.014, 0], [-0.036, 0.12], [-0.03, 0.28], [0, 0.46], [0.03, 0.28], [0.036, 0.12], [0.014, 0]], y, 0.009, l.steel)
    for (const k of [1, -1]) s.blade([[0.014 * k, 0.0], [0.014 * k, 0.05], [0.07 * k, 0.08], [0.14 * k, 0.17], [0.115 * k, 0.05], [0.06 * k, 0.005]], y, 0.007, l.trim)
  }
}

/** The colours: a longer pole with a hanging cloth, stirred by `wave` (radians round the clip's loop). */
function banner(s: Shape, l: Readonly<SquadLook>): void {
  s.part('fist', WORN.bearer, 0.6, 0).bar([[TOP + 0.95, 0.012], [TOP, 0.0145]], 7, l.wood)
  s.part('fist', WORN.bearer, 0.36, 0.85).bar([[TOP + 1.08, 0], [TOP + 1.03, 0.016], [TOP + 0.98, 0.026], [TOP + 0.93, 0.012]], 8, l.trim)
  s.part('fist', WORN.bearer, 0.5, 0.3)
  s.grid(1, 6, (u, v) => [-0.3 + v * 0.6, TOP + 0.9 + Math.sin(u * Math.PI * 2) * 0.011, -0.035 + Math.cos(u * Math.PI * 2) * 0.011], l.trim, { closed: true })
  s.part('fist', WORN.bearer, 1, 1, 'art')
  // two layers a hair apart, so that both faces are lit from their own side
  for (const side of [1, -1]) {
    s.grid(9, 6, (u, v) => {
      // swallow-tailed at the foot
      const x = u - 0.5, tail = v > 0.8 ? (v - 0.8) * (1 - Math.abs(x) * 2) * 0.9 : 0
      return [x * CLOTH.wide, TOP + 0.89 - v * CLOTH.long + tail, -0.035 + side * 0.002]
    }, 0xffffff, { flip: side > 0, uv: (p, u) => [0.51 + u * 0.48, 0.01 + ((TOP + 0.89 - p[1]) / CLOTH.long) * 0.98] })
  }
}
const CLOTH = { wide: 0.56, long: 1.12 }

type Rim = (a: number) => readonly [number, number]
/** The outline of each faction's shield: [x, y] at an angle, 0 the top. */
const RIMS: Readonly<Record<SquadLook['shield'], { rim: Rim; bulge: number }>> = {
  slab: {
    bulge: 0.075,
    rim: (a) => {
      // a tall slab: straight sides, cut corners, a shallow point below
      const s = Math.sin(a), c = Math.cos(a), k = Math.min(0.27 / Math.max(1e-6, Math.abs(s)), 0.46 / Math.max(1e-6, Math.abs(c)), 0.62 / (Math.abs(s) + Math.abs(c)))
      return [s * k, c * k - (c < 0 ? (1 - Math.abs(s * k) / 0.27) * 0.06 : 0)]
    },
  },
  round: { bulge: 0.1, rim: (a) => [Math.sin(a) * 0.33, Math.cos(a) * 0.33] },
  shell: { bulge: 0.11, rim: (a) => [Math.sin(a) * (0.29 + 0.012 * Math.cos(a * 12)), Math.cos(a) * (0.42 + 0.012 * Math.cos(a * 12))] },
  leaf: { bulge: 0.085, rim: (a) => [Math.sin(a) * 0.27 * (1 - 0.3 * Math.max(0, -Math.cos(a)) ** 2), Math.cos(a) * (Math.cos(a) > 0 ? 0.4 : 0.55)] },
}

function shield(s: Shape, l: Readonly<SquadLook>): void {
  const { rim, bulge } = RIMS[l.shield], cols = 28
  const at = (u: number, v: number, back = 0): V => {
    const [x, y] = rim(u * Math.PI * 2)
    return [x * v, y * v, bulge * (1 - v * v) - back]
  }
  s.part('arm', WORN.all, 1, 1, 'art').grid(6, cols, (u, v) => at(u, v * 0.955), 0xffffff, { closed: true, flip: true, uv: (p) => [0.25 + p[0] * ART, 0.25 - p[1] * ART] })
  s.part('arm', WORN.all, 0.85, 0).grid(1, cols, (u, v) => at(u, 0.97 * v, 0.022), l.wood, { closed: true })
  // a rolled metal rim and a boss
  s.part('arm', WORN.all, 0.34, 0.85).grid(4, cols, (u, v) => {
    const t = v * Math.PI * 2, p = at(u, 0.965 + Math.cos(t) * 0.04)
    return [p[0], p[1], p[2] - 0.008 + Math.sin(t) * 0.016]
  }, l.trim, { closed: true, flip: true })
  s.part('arm', WORN.all, 0.32, 0.88).grid(4, 12, (u, v) => [Math.sin(u * Math.PI * 2) * 0.062 * Math.sin(v * 1.57), Math.cos(u * Math.PI * 2) * 0.062 * Math.sin(v * 1.57), bulge - 0.008 + Math.cos(v * 1.57) * 0.045], l.steel, { closed: true, flip: true })
}

/** A hood drawn up: open at the face, a soft point behind, its skirt on the shoulders. Sizes for a head 0.155 m wide. */
function hood(s: Shape): void {
  // z, half width, top, bottom, from inside the rim over it and back
  const rings: readonly V4[] = [
    [0.05, 0.083, 0.125, -0.15], [0.088, 0.088, 0.134, -0.155], [0.1, 0.097, 0.146, -0.165], [0.086, 0.106, 0.155, -0.175], [0.045, 0.113, 0.161, -0.185],
    [0, 0.117, 0.163, -0.19], [-0.05, 0.116, 0.155, -0.19], [-0.095, 0.105, 0.133, -0.185], [-0.13, 0.083, 0.096, -0.17], [-0.152, 0.053, 0.053, -0.135], [-0.165, 0.022, 0.013, -0.08], [-0.168, 0, -0.03, -0.03],
  ]
  s.part('head', WORN.all, 0.9, 0, 'cloth').grid(rings.length - 1, 24, (u, v) => {
    const r = rings[Math.round(v * (rings.length - 1))], a = u * Math.PI * 2, c = Math.cos(a), low = Math.max(0, -c)
    const w = r[1] * (1 - low * 0.2) + (v > 0.3 ? Math.sin(a * 6 + v * 4) * 0.003 : 0)
    return [Math.sin(a) * w, (r[2] + r[3]) / 2 + (c * (r[2] - r[3])) / 2, r[0] - low * 0.03 * (1 - v)]
  }, 0xffffff, { closed: true, scale: 1.4 })
  // its edge, bound in metal thread
  s.part('head', WORN.all, 0.6, 0.35).grid(4, 24, (u, v) => {
    const a = u * Math.PI * 2, t = v * Math.PI * 2, c = Math.cos(a), r = rings[2]
    const k = 1 + Math.cos(t) * 0.05, low = Math.max(0, -c)
    return [Math.sin(a) * r[1] * (1 - low * 0.2) * k, (r[2] + r[3]) / 2 + ((c * (r[2] - r[3])) / 2) * k, r[0] - low * 0.03 + Math.sin(t) * 0.006]
  }, 0xc8963c, { closed: true })
}
type V4 = readonly [number, number, number, number]

export function buildGear(l: Readonly<SquadLook>): GearPiece[] {
  const s = new Shape()
  weapon(s, l)
  banner(s, l)
  shield(s, l)
  if (l.hood) hood(s)
  return s.pieces
}

/** Picture widths per metre of shield. */
const ART = 0.38

/**
 * One square picture for what is painted: the shield's face in its upper left quarter, the banner in its right half.
 * `metal`: the same drawing again as a mask, white where it is gilded, black elsewhere.
 */
export function paintArt(c: CanvasRenderingContext2D, size: number, faction: FactionId, metal: boolean): void {
  const l = SQUAD_LOOKS[faction], ink = (hex: number, gilt = false): string => (metal ? (gilt ? '#fff' : '#000') : `#${hex.toString(16).padStart(6, '0')}`)
  const box = (x: number, y: number, w: number, h: number, color: string): void => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const emblem = (x: number, y: number, r: number, color: string): void => {
    c.fillStyle = color
    for (const s of emblemShapes(faction)) {
      c.beginPath()
      for (const ring of [s.outline, ...(s.holes ?? [])]) {
        ring.forEach(([a, b], i) => (i ? c.lineTo(x + a * r, y - b * r) : c.moveTo(x + a * r, y - b * r)))
        c.closePath()
      }
      c.fill('evenodd')
    }
  }
  // the shield, in metres round its middle
  c.save()
  box(0, 0, size, size, ink(l.face))
  c.beginPath()
  c.rect(0, 0, size / 2, size / 2)
  c.clip()
  c.translate(size / 4, size / 4)
  c.scale(size * ART, -size * ART)
  if (l.shield === 'slab') {
    // planks under paint, two iron bands
    for (let x = -0.27; x < 0.28; x += 0.09) box(x - 0.003, -0.7, 0.006, 1.4, ink(l.field))
    for (const y of [0.33, -0.37]) box(-0.3, y - 0.028, 0.6, 0.056, ink(l.trim, true))
  } else if (l.shield === 'round') {
    // eight tongues of fire
    for (let i = 0; i < 8; i++) {
      c.save()
      c.rotate((i * Math.PI) / 4)
      c.fillStyle = ink(l.field)
      c.beginPath()
      c.moveTo(-0.07, 0.14)
      c.quadraticCurveTo(-0.1, 0.24, 0.045, 0.325)
      c.quadraticCurveTo(0.0, 0.25, 0.07, 0.14)
      c.fill()
      c.restore()
    }
    c.lineWidth = 0.014
    c.strokeStyle = ink(l.trim, true)
    c.beginPath()
    c.arc(0, 0, 0.275, 0, 7)
    c.stroke()
  } else if (l.shield === 'shell') {
    // the ribs of a shell from its hinge
    for (let i = -7; i <= 7; i++) {
      c.fillStyle = ink(i % 2 ? l.field : l.face)
      c.beginPath()
      c.moveTo(0, -0.46)
      c.lineTo(Math.tan((i - 0.5) * 0.075) * 0.95, 0.5)
      c.lineTo(Math.tan((i + 0.5) * 0.075) * 0.95, 0.5)
      c.fill()
    }
  } else {
    // a feather's halves
    box(0, -0.6, 0.4, 1.2, ink(l.field))
    c.lineWidth = 0.012
    c.strokeStyle = ink(l.sign)
    for (let y = -0.62; y < 0.4; y += 0.085) {
      c.beginPath()
      c.moveTo(-0.3, y + 0.17)
      c.lineTo(0, y)
      c.lineTo(0.3, y + 0.17)
      c.stroke()
    }
  }
  if (l.shield !== 'leaf') {
    c.fillStyle = ink(l.face)
    c.beginPath()
    c.arc(0, 0, l.shield === 'round' ? 0.165 : 0.2, 0, 7)
    c.fill()
  }
  emblem(0, 0, l.shield === 'round' ? 0.15 : 0.18, ink(l.trim, true))
  c.restore()
  // the banner
  const W = size / 2, m = W * 0.05
  box(W, 0, W, size, ink(l.banner))
  c.lineWidth = m * 0.7
  c.strokeStyle = ink(l.sign)
  c.strokeRect(W + m, m, W - m * 2, size)
  box(W, size * 0.045, W, m * 0.7, ink(l.sign))
  emblem(W * 1.5, size * 0.36, W * 0.36, ink(l.sign))
}
