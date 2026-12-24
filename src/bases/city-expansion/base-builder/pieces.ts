// What each piece looks like, per faction, build (look 0-2, from its level) and variant. All of a piece is one geometry
// round its footprint's middle, standing on y = 0, its front to +z.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import type { PieceKind } from './catalog.ts'
import { Mason, type RoofShape } from './mason.ts'

/** How a faction builds: the shapes that set it apart before any colour does. */
interface Style {
  /** Rise of a roof as a share of its narrow side. */
  pitch: number
  curve: number
  flick: number
  ridge: number
  merlon: 'square' | 'flame' | 'round' | 'spike'
  /** Walls framed in dark timber, or plain with stone corners. */
  framed: boolean
  lamp: number
}

const STYLES: Readonly<Record<FactionId, Style>> = {
  stone: { pitch: 0.42, curve: 1, flick: 0, ridge: 1, merlon: 'square', framed: true, lamp: 0xffb860 },
  flame: { pitch: 0.5, curve: 1.5, flick: 0.42, ridge: 0.55, merlon: 'flame', framed: true, lamp: 0xff7a30 },
  gale: { pitch: 0.62, curve: 1.25, flick: 0.12, ridge: 0.7, merlon: 'round', framed: false, lamp: 0xffd890 },
  tide: { pitch: 0.5, curve: 1.3, flick: 0.22, ridge: 0.62, merlon: 'spike', framed: false, lamp: 0x9fe4ff },
}

const CREAM = 0xffffff
const DARK = 0x9a8c80
const IRON = 0xb8b4b0

type Look = 0 | 1 | 2

class Yard extends Mason {
  readonly faction: FactionId
  readonly look: Look
  readonly s: Style
  constructor(faction: FactionId, look: Look, plain: boolean) {
    super(plain)
    this.faction = faction
    this.look = look
    this.s = STYLES[faction]
  }

  house(w: number, d: number, over = 0.5, more: Partial<RoofShape> = {}): RoofShape {
    const { pitch, curve, flick, ridge } = this.s
    return { w: w + over * 2, d: d + over * 2, h: Math.min(w, d) * pitch + 0.25, curve, flick, ridge, ...more }
  }

  /** A lit window with frame, bars, sill and shutters, in the x-y plane facing +z. */
  window(x: number, y: number, z: number, w = 0.7, h = 0.95, ry = 0, shutters = true): void {
    this.at(x, y, z, ry, () => {
      this.block('glow', w, h, 0.04, 0, 0, 0.02, { color: 0x6b4a22, cut: 0 })
      for (const k of [-1, 1]) this.block('timber', 0.1, h + 0.2, 0.14, k * (w / 2 + 0.03), -0.1, 0.05, { color: DARK })
      this.block('timber', w + 0.24, 0.12, 0.16, 0, h, 0.06, { color: DARK })
      this.block('dressed', w + 0.36, 0.1, 0.24, 0, -0.12, 0.08)
      this.block('timber', 0.04, h, 0.06, 0, 0, 0.05, { color: DARK, cut: 0 })
      this.block('timber', w, 0.04, 0.06, 0, h * 0.55, 0.05, { color: DARK, cut: 0 })
      if (shutters) for (const k of [-1, 1]) this.block('timber', w * 0.48, h, 0.05, k * (w * 0.76 + 0.08), 0, 0.12, { ry: k * -0.28, cut: 0.01 })
    })
  }

  /** A planked door in a stone frame, on a step. */
  door(x: number, y: number, z: number, w = 1, h = 2.05, ry = 0): void {
    this.at(x, y, z, ry, () => {
      this.block('timber', w, h, 0.09, 0, 0, 0.03, { cut: 0.01 })
      for (const k of [0.22, 0.74]) this.block('metal', w * 0.8, 0.08, 0.04, -w * 0.05, h * k, 0.09, { color: IRON, cut: 0 })
      this.lump('metal', 0.05, 0.05, 0.05, w * 0.34, h * 0.48, 0.12, 0, 0, 0)
      for (const k of [-1, 1]) this.block('dressed', 0.2, h + 0.05, 0.24, k * (w / 2 + 0.1), 0, 0.06)
      this.block('dressed', w + 0.56, 0.24, 0.3, 0, h, 0.08)
      this.block('dressed', w + 0.7, 0.14, 0.55, 0, -y, 0.3, { cut: 0.03 })
      if (y > 0.2) this.block('dressed', w + 0.4, y - 0.02, 0.3, 0, -y, 0.2, { cut: 0.03 })
    })
  }

  /** A hanging or standing lamp: iron cage round a light. */
  lamp(x: number, y: number, z: number, k = 1): void {
    this.post('glow', 0.09 * k, 0.11 * k, 0.24 * k, x, y, z, 6, { color: this.s.lamp })
    this.post('metal', 0.16 * k, 0.13 * k, 0.05 * k, x, y - 0.05 * k, z, 6)
    this.post('metal', 0.19 * k, 0.03 * k, 0.15 * k, x, y + 0.24 * k, z, 6)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.78
      this.block('metal', 0.02 * k, 0.26 * k, 0.02 * k, x + Math.cos(a) * 0.13 * k, y, z + Math.sin(a) * 0.13 * k, { cut: 0 })
    }
  }

  /** Cloth hung from a bar, with folds; its face to +z. */
  banner(x: number, y: number, z: number, w: number, h: number, ry = 0): void {
    this.at(x, y, z, ry, () => {
      this.beam('timber', [-w / 2 - 0.12, 0, 0], [w / 2 + 0.12, 0, 0], 0.07)
      const cols = 6
      for (let i = 0; i < cols; i++) {
        const t = (i + 0.5) / cols - 0.5
        const len = h * (1 - 0.16 * Math.abs(t) * 2)
        this.block('cloth', w / cols + 0.01, len, 0.025, t * w, -len, 0.05 + Math.sin(i * 1.9) * 0.022, { cut: 0, ry: Math.cos(i * 1.9) * 0.32, color: i === 0 || i === cols - 1 ? 0x8a8a8a : CREAM })
      }
      // The faction's plain mark: a ring and a bar, in metal.
      this.shape(ring(w * 0.2, w * 0.035), 'metal', 0, -h * 0.42, 0.11, { color: 0xffe8b8 })
      this.block('metal', w * 0.06, h * 0.26, 0.03, 0, -h * 0.55, 0.1, { color: 0xffe8b8, cut: 0 })
    })
  }

  /** Teeth along the top of a wall, from x0 to x1 at depth z. */
  merlons(x0: number, x1: number, y: number, z: number, gap: number, k = 1): void {
    const n = Math.max(1, Math.round((x1 - x0) / gap))
    const step = (x1 - x0) / n
    for (let i = 0; i < n; i++) {
      const x = x0 + (i + 0.5) * step
      const w = step * 0.58
      switch (this.s.merlon) {
        case 'square':
          this.block('masonry', w, 0.72 * k, 0.42, x, y, z)
          this.block('dressed', w + 0.12, 0.13, 0.54, x, y + 0.72 * k, z)
          break
        case 'flame':
          this.block('masonry', w, 0.5 * k, 0.42, x, y, z)
          this.post('dressed', w * 0.66, 0.03, 0.62 * k, x, y + 0.5 * k, z, 4, { ry: Math.PI / 4 })
          break
        case 'round':
          this.block('masonry', w, 0.42 * k, 0.4, x, y, z)
          this.shape(halfDisc(w / 2, 0.4), 'masonry', x, y + 0.42 * k, z)
          break
        case 'spike':
          this.block('masonry', w, 0.55 * k, 0.4, x, y, z)
          this.taper('dressed', w + 0.08, 0.5 * k, 0.48, 0.35, x, y + 0.55 * k, z)
          break
      }
    }
  }

  /** Four sides of teeth round a square top. */
  crown(half: number, y: number, gap: number, k = 1): void {
    for (let i = 0; i < 4; i++) this.at(0, 0, 0, (i * Math.PI) / 2, () => this.merlons(-half, half, y, half - 0.21, gap, k))
  }

  /** A framed or plain storey with stone corners. */
  storey(w: number, d: number, h: number, x: number, y: number, z: number, stone = false): void {
    this.block(stone ? 'masonry' : 'plaster', w, h, d, x, y, z, { cut: 0.03 })
    if (this.s.framed && !stone) {
      for (const k of [-1, 1]) {
        for (const j of [-1, 1]) this.block('timber', 0.24, h, 0.24, x + k * (w / 2 - 0.06), y, z + j * (d / 2 - 0.06), { cut: 0.02 })
        for (const at of [0, h - 0.2]) {
          this.block('timber', w + 0.08, 0.2, 0.12, x, y + at, z + k * (d / 2 + 0.01), { cut: 0.02 })
          this.block('timber', 0.12, 0.2, d + 0.08, x + k * (w / 2 + 0.01), y + at, z, { cut: 0.02 })
        }
        // Braces across the sides.
        for (const j of [-1, 1]) this.beam('timber', [x + k * (w / 2 + 0.01), y + 0.2, z + j * (d / 2 - 0.2)], [x + k * (w / 2 + 0.01), y + h - 0.2, z + j * (d / 2 - 1)], 0.14)
      }
    } else {
      const rows = Math.max(2, Math.floor(h / 0.42))
      for (const k of [-1, 1]) {
        for (const j of [-1, 1]) {
          for (let i = 0; i < rows; i++) {
            const long = i % 2 ? 0.5 : 0.32
            this.block('dressed', long, h / rows - 0.03, 0.82 - long, x + k * (w / 2 - long / 2 + 0.04), y + (i * h) / rows, z + j * (d / 2 - (0.82 - long) / 2 + 0.04), { cut: 0.02 })
          }
        }
      }
    }
  }

  chimney(x: number, z: number, y: number, h: number): void {
    this.block('masonry', 0.7, h, 0.7, x, y, z)
    this.block('dressed', 0.9, 0.16, 0.9, x, y + h - 0.1, z)
    for (const k of [-0.16, 0.16]) this.post('roof', 0.12, 0.1, 0.34, x + k, y + h + 0.06, z, 8)
  }

  crate(x: number, y: number, z: number, k = 0.6, ry = 0): void {
    this.at(x, y, z, ry, () => {
      this.block('timber', k * 0.92, k * 0.92, k * 0.92, 0, k * 0.04, 0, { cut: 0, color: 0xe8dccb })
      for (const a of [-1, 1]) {
        for (const b of [-1, 1]) {
          this.block('timber', 0.07, k, 0.07, (a * k) / 2 - a * 0.03, 0, (b * k) / 2 - b * 0.03, { cut: 0.01 })
          this.block('timber', k, 0.07, 0.05, 0, a > 0 ? k - 0.07 : 0, (b * k) / 2, { cut: 0 })
          this.block('timber', 0.05, 0.07, k, (b * k) / 2, a > 0 ? k - 0.07 : 0, 0, { cut: 0 })
        }
      }
    })
  }

  barrel(x: number, y: number, z: number, h = 0.85): void {
    const r = h * 0.36
    this.lathe('timber', [[0, 0], [r * 0.82, 0], [r * 0.97, h * 0.28], [r, h * 0.5], [r * 0.97, h * 0.72], [r * 0.82, h], [r * 0.74, h], [r * 0.74, h * 0.95], [0, h * 0.95]], x, y, z, 12)
    for (const t of [0.2, 0.72]) this.post('metal', r * 0.97, r * 0.97, 0.05, x, y + h * t, z, 12)
  }

  sack(x: number, y: number, z: number, k = 1): void {
    this.lump('burlap', 0.27 * k, 0.32 * k, 0.24 * k, x, y + 0.26 * k, z, x * 9 + z * 5, 1, 0.12)
  }

  /** Steps down to the front, out from z. */
  steps(w: number, z: number, high: number, n: number): void {
    for (let i = 0; i < n; i++) this.block('dressed', w, (high * (n - i)) / (n + 1), 0.34, 0, 0, z + 0.16 + i * 0.32, { cut: 0.03 })
  }

  finial(x: number, y: number, z: number, k = 1): void {
    this.lathe('metal', [[0.1, 0], [0.16, 0.06], [0.06, 0.16], [0.13, 0.32], [0.05, 0.46], [0.02, 0.95], [0, 1]].map(([r, h]) => [r * k, h * k] as const), x, y, z, 8, { color: 0xffe0a0 })
  }
}

function ring(r: number, tube: number): THREE.BufferGeometry {
  return new THREE.TorusGeometry(r, tube, 5, 14)
}
function halfDisc(r: number, d: number): THREE.BufferGeometry {
  const s = new THREE.Shape()
  s.absarc(0, 0, r, 0, Math.PI, false)
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 7 }).translate(0, 0, -d / 2)
}

type Draw = (m: Yard, look: Look, variant: number) => void

const DRAW: Readonly<Record<PieceKind, Draw>> = {
  keep(m, look) {
    m.taper('masonry', 11.4, 1.3, 11.4, 0.965, 0, 0, 0)
    m.block('dressed', 11.2, 0.2, 11.2, 0, 1.3, 0)
    m.steps(3, 5.6, 1.3, 2)
    m.storey(9, 9, 4.4, 0, 1.5, 0, true)
    m.block('dressed', 9.5, 0.3, 9.5, 0, 5.9, 0)
    for (let i = 0; i < 4; i++) {
      m.at(0, 0, 0, (i * Math.PI) / 2, () => {
        for (const x of [-2.2, 2.2]) {
          m.taper('masonry', 0.95, 3.7, 0.9, 0.72, x, 1.5, 4.75)
          m.window(x + (x > 0 ? 1.15 : -1.15), 3.4, 4.52, 0.6, 1.2, 0, false)
        }
        if (i) m.window(0, 3.2, 4.52, 0.9, 1.5, 0, false)
        for (const x of [-2.4, 0, 2.4]) m.window(x, 7.1, 3.62, 0.8, 1.1)
      })
    }
    m.door(0, 1.5, 4.52, 1.9, 2.7)
    m.arch('dressed', 1.15, 0.34, 0.5, 0, 4.1, 4.6, 9)
    for (const k of [-1, 1]) {
      m.lamp(k * 1.7, 3.3, 5.0, 1.3)
      m.banner(k * 3.35, 5.7, 4.9, 0.9, 2.1)
    }
    m.storey(7.2, 7.2, 2.5, 0, 6.2, 0)
    m.roof(m.house(7.2, 7.2, 1, { ridge: Math.min(0.4, m.s.ridge), h: look === 2 ? 1.5 : 3.1 }), 0, 8.7, 0)
    if (look === 2) {
      m.storey(4.2, 4.2, 1.9, 0, 9.4, 0)
      for (let i = 0; i < 4; i++) m.at(0, 0, 0, (i * Math.PI) / 2, () => m.window(0, 10, 2.12, 0.8, 0.9))
      m.roof(m.house(4.2, 4.2, 0.8, { ridge: 0 }), 0, 11.3, 0)
      m.finial(0, 13.5, 0, 1.1)
    } else m.finial(0, 11.75, 0)
    // Corner turrets come with the richer builds.
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) {
        const h = look >= 1 ? 6.2 : 2
        m.post('masonry', 1.05, 0.95, h, x * 4.6, 1.2, z * 4.6, 12)
        m.post('dressed', 1.02, 1.18, 0.35, x * 4.6, 1.2 + h, z * 4.6, 12)
        if (look >= 1) {
          m.lathe('roof', [[1.42, 0], [1.05, 0.34], [0.6, 1], [0.24, 1.75], [0, 2.3]], x * 4.6, 1.55 + h, z * 4.6, 12)
          m.finial(x * 4.6, 3.75 + h, z * 4.6, 0.7)
          m.window(x * 4.6 + x * 0.66, 5.2, z * 4.6 + z * 0.66, 0.35, 0.9, Math.atan2(x, z), false)
        } else m.lamp(x * 4.6, 1.65 + h, z * 4.6, 1.6)
      }
    }
  },

  house(m, look, variant) {
    const two = look === 2
    m.block('masonry', 5, 0.55, 4.6, 0, 0, -0.1)
    m.storey(4.6, 4.2, 2.5, 0, 0.5, -0.1)
    const doorX = variant ? 1.1 : -1.1
    m.door(doorX, 0.5, 2.02)
    m.window(-doorX * 1.0, 1.35, 2.02)
    for (const k of [-1, 1]) m.window(k * 2.32, 1.35, -0.2, 0.7, 0.95, (k * Math.PI) / 2)
    m.window(0, 1.35, -2.22, 0.7, 0.95, Math.PI)
    let y = 3
    if (two) {
      m.storey(4.9, 4.5, 2.1, 0, 3, -0.1)
      for (const x of [-1.2, 1.2]) m.window(x, 3.65, 2.17)
      for (const k of [-1, 1]) m.window(k * 2.47, 3.65, -0.2, 0.7, 0.95, (k * Math.PI) / 2)
      for (let i = -2; i <= 2; i++) m.beam('timber', [i, 2.95, 1.9], [i, 2.95, 2.4], 0.16)
      y = 5.1
    }
    const r = m.house(two ? 4.9 : 4.6, two ? 4.5 : 4.2, 0.45)
    m.roof(r, 0, y, -0.1)
    if (r.ridge === 1) gable(m, two ? 4.9 : 4.6, two ? 4.5 : 4.2, r, y, -0.1)
    m.chimney(variant ? -1.4 : 1.4, -0.9, y - 0.2, r.h + 0.6)
    if (look >= 1) {
      // A porch over the door, and boxes of green under the window.
      m.roof({ w: 1.9, d: 1.1, h: 0.5, curve: m.s.curve, flick: m.s.flick * 0.3, ridge: 0.6, trim: false }, doorX, 2.85, 2.4)
      for (const k of [-1, 1]) m.beam('timber', [doorX + k * 0.75, 0, 2.75], [doorX + k * 0.75, 2.8, 2.75], 0.13)
      m.block('timber', 0.95, 0.22, 0.28, -doorX, 1.02, 2.28)
      for (const k of [-0.28, 0, 0.28]) m.lump('leaf', 0.2, 0.16, 0.16, -doorX + k, 1.3, 2.3, k * 30)
      m.lamp(doorX + 0.72, 1.9, 2.3, 0.8)
    }
    if (variant) {
      m.barrel(-2, 0, 2.45)
      m.crate(-1.35, 0, 2.5, 0.5, 0.3)
    } else {
      // Firewood by the wall.
      for (let i = 0; i < 7; i++) m.shape(log(0.1, 0.8), 'timber', 2.62 - (i % 2) * 0.02, 0.1 + Math.floor(i / 3) * 0.19, -1.6 + (i % 3) * 0.2 + Math.floor(i / 3) * 0.1, { rz: Math.PI / 2, ry: 0 }, [1, 1])
      m.barrel(2.35, 0, 2.45, 0.8)
    }
  },

  hall(m, look) {
    m.block('masonry', 9.2, 0.8, 7, 0, 0, -0.2)
    m.steps(2.8, 3.3, 0.8, 2)
    m.storey(8.6, 6.2, 3, 0, 0.8, -0.3, true)
    m.block('dressed', 8.9, 0.2, 6.5, 0, 3.8, -0.3)
    m.storey(8.8, 6.4, 2.1, 0, 4, -0.3)
    m.door(0, 0.8, 2.84, 1.7, 2.3)
    m.arch('dressed', 1.05, 0.28, 0.35, 0, 3.05, 2.95, 7)
    for (const x of [-3.1, -1.9, 1.9, 3.1]) m.window(x, 1.8, 2.82, 0.6, 1.2, 0, false)
    for (const x of [-3.2, -1.6, 0, 1.6, 3.2]) m.window(x, 4.65, 2.92)
    for (const k of [-1, 1]) for (const z of [-1.9, 1]) {
      m.window(k * 4.32, 1.8, z, 0.6, 1.2, (k * Math.PI) / 2, false)
      m.window(k * 4.42, 4.65, z, 0.7, 0.95, (k * Math.PI) / 2)
    }
    const r = m.house(8.8, 6.4, 0.6)
    m.roof(r, 0, 6.1, -0.3)
    if (r.ridge === 1) gable(m, 8.8, 6.4, r, 6.1, -0.3)
    for (const k of [-1, 1]) {
      m.finial(k * ((r.ridge ?? 1) * r.w) * 0.5, 6.1 + r.h, -0.3, 0.8)
      m.lamp(k * 1.4, 2.6, 3.05, 1.1)
      if (look >= 1) m.banner(k * 2.5, 5.9, 3.25, 0.8, 2.2)
    }
    if (look === 2) {
      // A lantern turret on the ridge.
      m.block('timber', 1.7, 1.1, 1.7, 0, 5.8 + r.h, -0.3)
      for (let i = 0; i < 4; i++) m.at(0, 0, -0.3, (i * Math.PI) / 2, () => m.window(0, 6 + r.h, 0.87, 0.7, 0.6, 0, false))
      m.roof({ w: 2.4, d: 2.4, h: 1.3, curve: 1.4, flick: m.s.flick * 0.5, ridge: 0 }, 0, 6.9 + r.h, -0.3)
      m.finial(0, 8.2 + r.h, -0.3, 0.9)
    }
  },

  workshop(m, look) {
    m.block('paver', 7.4, 0.2, 7.4, 0, 0, 0)
    // The closed half at the back, the open forge under a lean-to in front.
    m.storey(6.8, 3.2, 3, 0, 0.2, -1.9, true)
    const r = m.house(6.8, 3.2, 0.4)
    m.roof(r, 0, 3.2, -1.9)
    if (r.ridge === 1) gable(m, 6.8, 3.2, r, 3.2, -1.9)
    m.door(-2.2, 0.2, -0.28, 1, 2)
    for (const k of [-1, 1]) m.window(k * 3.42, 1.4, -1.9, 0.7, 0.9, (k * Math.PI) / 2)
    m.beam('timber', [-3.4, 2.75, 2.9], [3.4, 2.75, 2.9], 0.22)
    for (const x of [-3.2, 0, 3.2]) {
      m.block('dressed', 0.44, 0.3, 0.44, x, 0.2, 2.9)
      m.block('timber', 0.24, 2.3, 0.24, x, 0.5, 2.9)
      m.beam('timber', [x, 2.1, 2.9], [x + (x > 0 ? -0.7 : 0.7), 2.72, 2.9], 0.14)
      m.beam('timber', [x, 2.8, 3.1], [x, 3.35, -0.4], 0.16)
    }
    m.shape(slab(7.2, 0.12, 3.8), 'roof', 0, 3.12, 1.35, { rx: 0.155 })
    // Hearth, hood and chimney.
    m.block('masonry', 2, 0.95, 1.5, 1.7, 0.2, 0.35)
    m.block('dressed', 2.15, 0.14, 1.65, 1.7, 1.15, 0.35)
    for (let i = 0; i < 9; i++) m.lump(i % 3 ? 'metal' : 'glow', 0.17, 0.12, 0.16, 1.15 + (i % 3) * 0.5, 1.33, -0.05 + Math.floor(i / 3) * 0.35, i, 0, 0.2, { color: i % 3 ? 0x504840 : 0xff5a18 })
    m.taper('masonry', 2.1, 1.3, 1.5, 0.45, 1.7, 2.3, 0.1)
    m.chimney(1.7, 0, 3.3, look === 2 ? 3.4 : 2.7)
    // Anvil on a stump, quenching tub, tools on the wall.
    m.post('timber', 0.36, 0.33, 0.5, -0.4, 0.2, 1.5, 12)
    m.block('metal', 0.34, 0.16, 0.26, -0.4, 0.7, 1.5)
    m.block('metal', 0.2, 0.14, 0.16, -0.4, 0.84, 1.5)
    m.block('metal', 0.62, 0.16, 0.24, -0.4, 0.97, 1.5)
    m.post('metal', 0.1, 0.02, 0.34, -0.72, 0.88, 1.5, 8, { rz: Math.PI / 2 })
    m.barrel(0.5, 0.2, 2, 0.75)
    m.block('timber', 1.6, 0.1, 0.12, -0.8, 1.9, -0.22)
    for (let i = 0; i < 4; i++) {
      m.block('timber', 0.04, 0.6, 0.04, -1.4 + i * 0.36, 1.35, -0.14, { cut: 0 })
      m.block('metal', 0.18, 0.1, 0.09, -1.4 + i * 0.36, 1.28, -0.14)
    }
    m.crate(-2.7, 0.2, 2.2, 0.65, 0.2)
    m.sack(-1.9, 0.2, 2.35)
    m.lamp(-3.2, 2.1, 3.12, 0.9)
    if (look >= 1) {
      m.banner(-2.4, 2.95, 3.16, 1, 0.9)
      m.crate(-2.8, 0.85, 2.15, 0.45, 0.6)
      m.barrel(2.9, 0.2, 2)
    }
  },

  storehouse(m, look) {
    m.block('masonry', 5.3, 0.7, 7, 0, 0, -0.2)
    m.storey(5, 6.6, 3, 0, 0.7, -0.2, look > 0)
    m.at(0, 0, 0, 0, () => {
      m.door(-0.62, 0.7, 3.12, 1.15, 2.2)
      m.door(0.62, 0.7, 3.12, 1.15, 2.2)
    })
    for (const k of [-1, 1]) for (const z of [-2, 0, 1.8]) m.window(k * 2.52, 2.4, z, 0.6, 0.6, (k * Math.PI) / 2, false)
    const r = m.house(5, 6.6, 0.5, { h: 2.4, ridge: 1 })
    m.roof(r, 0, 3.7, -0.2)
    gable(m, 5, 6.6, r, 3.7, -0.2)
    // The loft door with its hoist.
    m.block('timber', 1, 1.1, 0.12, 0, 4, 3.14)
    m.beam('timber', [0, 5.55, 2.6], [0, 5.55, 3.95], 0.18)
    m.post('metal', 0.12, 0.12, 0.08, 0, 5.4, 3.75, 10, { rz: Math.PI / 2 })
    m.block('burlap', 0.03, 2.2, 0.03, 0.12, 3.2, 3.75, { cut: 0 })
    m.sack(0.12, 2.65, 3.75, 0.9)
    m.crate(-2.1, 0, 3.55, 0.65, 0.15)
    m.barrel(2, 0, 3.5)
    m.sack(1.4, 0, 3.6)
    if (look === 2) {
      m.crate(-2.1, 0.65, 3.5, 0.5, 0.5)
      m.lamp(1.5, 2.6, 3.3, 1)
      m.lamp(-1.5, 2.6, 3.3, 1)
    }
  },

  wall(m, look) {
    // Ends are flush at two metres either way, so runs join without a gap.
    m.block('masonry', 4, 0.8, 1.9, 0, 0, 0, { cut: 0 })
    m.block('dressed', 4, 0.12, 1.96, 0, 0.8, 0, { cut: 0 })
    m.block('masonry', 4, 3.1, 1.5, 0, 0.9, 0, { cut: 0 })
    m.taper('masonry', 0.8, 2.9, 0.8, 0.7, 0, 0.8, 0.62)
    m.block('dressed', 4, 0.2, 1.9, 0, 3.95, 0, { cut: 0 })
    for (let i = 0; i < 5; i++) m.block('dressed', 0.22, 0.26, 0.24, -1.6 + i * 0.8, 3.7, 0.82)
    m.merlons(-2, 2, 4.15, 0.7, 1)
    if (look >= 1) {
      m.block('dressed', 4, 0.22, 1.62, 0, 2.3, 0, { cut: 0 })
      m.banner(0, 3.6, 1.0, 0.85, 1.7)
    }
    if (look === 2) {
      for (const x of [-1.25, 1.25]) {
        m.block('metal', 0.16, 2.8, 0.06, x, 0.95, 0.77)
        for (const y of [1.3, 2.1, 2.9]) m.lump('metal', 0.09, 0.09, 0.07, x, y, 0.82, 0, 0, 0)
        m.lamp(x, 4.2, -0.6, 1.1)
      }
    }
  },

  gatehouse(m, look) {
    const top = 6.6
    for (const k of [-1, 1]) {
      // Tower, then the short wall beside it out to the footprint's edge.
      m.taper('masonry', 4.1, 1, 3.96, 0.95, k * 4.05, 0, 0)
      m.block('masonry', 3.7, top - 1, 3.6, k * 4.05, 1, 0)
      m.block('dressed', 4.05, 0.26, 3.94, k * 4.05, top, 0)
      m.block('masonry', 1.95, 4, 1.5, k * 7.02, 0, 1, { cut: 0 })
      m.block('dressed', 1.95, 0.2, 1.9, k * 7.02, 3.95, 1, { cut: 0 })
      m.at(k * 7.02, 0, 0, 0, () => m.merlons(-0.98, 0.98, 4.15, 1.7, 1))
      for (const z of [-1, 1]) m.at(k * 4.05, 0, 0, z > 0 ? 0 : Math.PI, () => {
        m.merlons(-1.95, 1.95, top + 0.26, 1.72, 1)
        m.window(0, 4.6, 1.82, 0.5, 1.1, 0, false)
        m.window(0, 2, 1.82, 0.3, 1.2, 0, false)
      })
      m.at(k * 4.05, 0, 0, (k * Math.PI) / 2, () => m.merlons(-1.6, 1.6, top + 0.26, 1.72, 1))
      m.lamp(k * 2.35, 2.9, 2.05, 1.5)
      m.banner(k * 4.05, 4.3, 2.02, 1, 2)
    }
    // The span over the road, its arch, and the raised portcullis.
    m.block('masonry', 4.7, 2.0, 2.8, 0, 4.4, 0)
    m.block('dressed', 4.7, 0.24, 3.2, 0, 6.4, 0)
    for (const z of [-1, 1]) {
      m.at(0, 0, 0, z > 0 ? 0 : Math.PI, () => {
        m.merlons(-2, 2, 6.64, 1.4, 1)
        m.arch('dressed', 1.75, 0.42, 0.5, 0, 2.7, 1.35, 11)
        for (const k of [-1, 1]) {
          m.block('dressed', 0.5, 2.75, 0.6, k * 1.98, 0, 1.3)
          // Stone filling between arch and span.
          for (let i = 0; i < 4; i++) m.block('masonry', 0.5, 1.72 - i * 0.18 * (4 - i) * 0.42, 0.3, k * (2.0 - i * 0.46), 4.45 - (1.72 - i * 0.42), 1.24, { cut: 0 })
        }
      })
    }
    for (let i = -3; i <= 3; i++) m.block('metal', 0.09, 1.1, 0.09, i * 0.5, 3.35, 0, { cut: 0 })
    m.block('metal', 3.6, 0.09, 0.12, 0, 3.6, 0, { cut: 0 })
    if (look >= 1) {
      for (const k of [-1, 1]) {
        m.block('timber', 2.6, 1, 2.6, k * 4.05, top + 0.3, 0)
        m.roof(m.house(2.6, 2.6, 0.75, { ridge: 0 }), k * 4.05, top + 1.3, 0)
        m.finial(k * 4.05, top + 1.3 + 2.6 * m.s.pitch + 0.2, 0, 0.8)
      }
    }
    if (look === 2) {
      m.shape(ring(0.6, 0.09), 'metal', 0, 5.5, 1.46, { color: 0xffe0a0 })
      m.lump('glow', 0.24, 0.24, 0.08, 0, 5.5, 1.44, 1, 1, 0, { color: m.s.lamp })
    }
  },

  watchtower(m, look) {
    const h = look === 0 ? 5.6 : 6.4
    m.taper('masonry', 3.7, 1.5, 3.7, 0.9, 0, 0, 0)
    m.block('dressed', 3.45, 0.18, 3.45, 0, 1.5, 0)
    m.taper('masonry', 3.2, h - 1.6, 3.2, 0.94, 0, 1.66, 0)
    m.door(0, 0.02, 1.7, 0.9, 1.9)
    for (let i = 0; i < 4; i++) {
      m.at(0, 0, 0, (i * Math.PI) / 2, () => {
        m.window(0, 3.4, 1.55, 0.28, 1.1, 0, false)
        for (const x of [-1.2, -0.4, 0.4, 1.2]) m.taper('dressed', 0.26, 0.5, 0.42, 0.95, x, h - 0.4, 1.6)
      })
    }
    m.block('dressed', 3.9, 0.24, 3.9, 0, h + 0.05, 0)
    m.crown(1.92, h + 0.29, 1.2)
    m.lamp(1.3, h + 0.35, -1.3, 1.2)
    if (look === 0) {
      m.beam('timber', [-1.1, h, -1.1], [-1.1, h + 3.4, -1.1], 0.12)
      m.banner(-0.72, h + 3.2, -1.1, 0.75, 1.3)
    } else {
      // A roofed lookout.
      for (const x of [-1, 1]) for (const z of [-1, 1]) m.block('timber', 0.2, 1.9, 0.2, x * 1.35, h + 0.25, z * 1.35)
      const r = m.house(2.9, 2.9, 0.6, { ridge: 0 })
      if (look === 2) r.h += 0.7
      m.roof(r, 0, h + 2.15, 0)
      m.finial(0, h + 2.1 + r.h, 0, 0.9)
    }
    if (look === 2) for (let i = 0; i < 4; i++) m.at(0, 0, 0, (i * Math.PI) / 2, () => i && m.banner(0, h - 0.6, 1.72, 0.8, 1.5))
  },

  stall(m, look, variant) {
    for (const x of [-1, 1]) {
      m.block('timber', 0.13, 2.1, 0.13, x * 1.6, 0, 1.15)
      m.block('timber', 0.13, 2.75, 0.13, x * 1.6, 0, -1.25)
      m.beam('timber', [x * 1.6, 2.1, 1.4], [x * 1.6, 2.72, -1.35], 0.1)
    }
    // The awning: sagging stripes and a scalloped hem.
    const n = 8
    for (let i = 0; i < n; i++) {
      const x = -1.75 + (i + 0.5) * (3.5 / n)
      const sag = -0.07 * Math.sin(((i + 0.5) / n) * Math.PI)
      const color = i % 2 ? 0xffffff : 0x9a9a9a
      m.shape(slab(3.5 / n + 0.005, 0.03, 3), 'cloth', x, 2.46 + sag, 0.05, { rx: 0.22, color })
      m.block('cloth', 3.5 / n, 0.26, 0.025, x, 1.86 + sag, 1.52, { color, cut: 0, rx: 0.1 })
    }
    m.block('timber', 3.1, 0.1, 0.95, 0, 0.9, 0.85, { cut: 0.02 })
    m.block('timber', 3, 0.8, 0.07, 0, 0.08, 1.2, { cut: 0.01, color: 0xd8ccb8 })
    for (const k of [-1, 1]) m.block('timber', 0.07, 0.86, 0.8, k * 1.45, 0.04, 0.85, { cut: 0.01 })
    if (variant) {
      // Pots and bolts of cloth.
      for (let i = 0; i < 5; i++) m.lathe('roof', [[0, 0], [0.1, 0], [0.17, 0.12], [0.16, 0.24], [0.08, 0.32], [0.11, 0.38], [0.09, 0.38], [0.06, 0.3]], -1.2 + i * 0.36, 1, 0.75 + (i % 2) * 0.28, 10, { color: [0xffffff, 0xd8b890, 0xb0c8d0][i % 3] })
      for (let i = 0; i < 4; i++) m.shape(log(0.1, 0.62), 'cloth', 0.92 + (i % 2) * 0.24, 1.1 + Math.floor(i / 2) * 0.17, 0.85, { rx: Math.PI / 2, color: [0xffffff, 0xc8a878, 0x90a8b8, 0xe0d8c8][i] }, [1, 1])
    } else {
      // Crates of fruit, tipped to the buyer.
      for (let i = 0; i < 3; i++) {
        const x = -1 + i
        m.shape(slab(0.8, 0.12, 0.66), 'timber', x, 1.07, 0.85, { rx: 0.2 })
        for (let j = 0; j < 9; j++) m.lump('plaster', 0.105, 0.1, 0.105, x - 0.24 + (j % 3) * 0.24, 1.21 - (Math.floor(j / 3) - 1) * 0.045, 0.65 + Math.floor(j / 3) * 0.2, j, 0, 0.05, { color: [0xc84a24, 0xd8a02c, 0x7c9a34][i] })
      }
    }
    m.crate(-1, 0, -0.75, 0.6, 0.2)
    m.sack(0.1, 0, -0.8)
    m.barrel(1, 0, -0.75, 0.8)
    m.lamp(0, 1.72, 1.2, 0.8)
    if (look >= 1) {
      m.sack(0.55, 0, -0.5, 0.85)
      m.block('timber', 2.9, 0.07, 0.4, 0, 1.55, -1.15)
      for (let i = 0; i < 6; i++) m.lathe('roof', [[0, 0], [0.09, 0], [0.12, 0.13], [0.06, 0.25], [0.07, 0.29], [0, 0.29]], -1.2 + i * 0.48, 1.62, -1.15, 8, { color: i % 2 ? 0xd8c0a0 : 0xffffff })
    }
    if (look === 2) {
      m.lamp(-1.3, 1.72, 1.2, 0.8)
      m.lamp(1.3, 1.72, 1.2, 0.8)
      for (const k of [-1, 1]) m.finial(k * 1.6, 2.75, -1.25, 0.5)
    }
  },

  'training-yard'(m, look) {
    m.block('ground', 9.6, 0.1, 7.6, 0, 0, 0, { cut: 0.02 })
    // Rail fence, open in the middle of the front.
    const fence = (x0: number, z0: number, x1: number, z1: number): void => {
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.6))
      for (let i = 0; i <= n; i++) {
        const t = i / n
        m.post('timber', 0.1, 0.08, 1.15, x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t, 8)
      }
      for (const y of [0.5, 0.95]) m.beam('timber', [x0, y, z0], [x1, y, z1], 0.09)
    }
    fence(-4.7, -3.7, 4.7, -3.7)
    fence(-4.7, -3.7, -4.7, 3.7)
    fence(4.7, -3.7, 4.7, 3.7)
    fence(-4.7, 3.7, -1.2, 3.7)
    fence(1.2, 3.7, 4.7, 3.7)
    // Straw men: a padded body on a post, arms bent and bound at the elbow.
    for (const x of [-3.1, -1.1, 0.9]) {
      m.post('timber', 0.08, 0.07, 1.2, x, 0.05, -1.9, 8)
      m.block('timber', 0.8, 0.09, 0.1, x, 0.06, -1.9)
      m.lathe('burlap', [[0, 0], [0.15, 0.02], [0.2, 0.25], [0.24, 0.5], [0.19, 0.62], [0.07, 0.68], [0, 0.68]], x, 0.85, -1.9, 10)
      m.lump('burlap', 0.13, 0.16, 0.13, x, 1.68, -1.9, x, 1, 0.08)
      for (const k of [-1, 1]) {
        m.beam('burlap', [x + k * 0.2, 1.42, -1.9], [x + k * 0.44, 1.2, -1.8], 0.12)
        m.beam('burlap', [x + k * 0.43, 1.2, -1.82], [x + k * 0.4, 1.38, -1.5], 0.1)
      }
      for (const y of [1.02, 1.3]) m.post('timber', 0.245, 0.245, 0.05, x, y, -1.9, 10, { color: 0x806850 })
    }
    // Weapon rack.
    m.at(3.6, 0, -2.6, -0.5, () => {
      for (const k of [-1, 1]) m.beam('timber', [k * 0.8, 0, 0], [k * 0.8, 1.35, -0.12], 0.1)
      for (const y of [0.45, 1.15]) m.beam('timber', [-0.95, y, 0], [0.95, y, 0], 0.08)
      for (let i = 0; i < 5; i++) {
        const x = -0.64 + i * 0.32
        m.beam('timber', [x, 0.08, 0.2], [x, 1.9, -0.02], 0.045)
        m.post('metal', 0.055, 0.005, 0.3, x, 1.88, -0.02, 4)
      }
    })
    // Target: rings of wound straw on a trestle.
    m.at(-3.5, 0, 1.9, 1.2, () => {
      for (const k of [-1, 1]) m.beam('timber', [k * 0.5, 0, 0.1], [k * 0.12, 1.9, -0.1], 0.08)
      m.beam('timber', [0, 0, -0.8], [0, 1.8, -0.1], 0.08)
      for (const [r, z, color] of [[0.62, 0.12, 0xe8d8a8], [0.42, 0.17, 0xffffff], [0.2, 0.21, 0xe8d8a8]] as const) m.post('burlap', r, r, 0.12, 0, 1.15 - 0.06, z, 16, { rx: Math.PI / 2, color })
    })
    if (look >= 1) {
      m.block('paver', 4, 0.12, 3, 1.4, 0.06, 1.4)
      m.shape(ring(1.15, 0.05), 'dressed', 1.4, 0.18, 1.4, { rx: Math.PI / 2 })
      for (const x of [-4.7, 4.7]) for (const z of [-3.7, 3.7]) {
        m.beam('timber', [x, 0, z], [x, 2.5, z], 0.12)
        m.lamp(x, 2.5, z, 1.1)
      }
    }
    if (look === 2) {
      for (const x of [-1.4, 1.4]) m.block('timber', 0.2, 2.6, 0.2, x, 0, 3.7)
      m.beam('timber', [-1.8, 2.5, 3.7], [1.8, 2.5, 3.7], 0.2)
      m.banner(0, 2.42, 3.72, 1.6, 0.6)
    }
  },

  fountain(m, look) {
    m.post('paver', 2.95, 2.95, 0.12, 0, 0, 0, 8)
    m.post('dressed', 2.6, 2.55, 0.18, 0, 0.1, 0, 8)
    m.lathe('masonry', [[2.35, 0], [2.4, 0.08], [2.3, 0.5]], 0, 0.28, 0, 24)
    m.lathe('dressed', [[2.3, 0], [2.48, 0.03], [2.48, 0.15], [2.0, 0.15], [2.0, -0.35]], 0, 0.76, 0, 24)
    m.post('water', 2.02, 2.02, 0.05, 0, 0.66, 0, 24)
    m.lathe('dressed', [[0.62, 0], [0.62, 0.3], [0.34, 0.45], [0.26, 0.9], [0.36, 1.05], [0.5, 1.12]], 0, 0.5, 0, 14)
    m.lathe('dressed', [[0.3, 0], [0.8, 0.1], [1.15, 0.3], [1.2, 0.36], [1.1, 0.36], [0.9, 0.24], [0, 0.2]], 0, 1.5, 0, 20)
    m.post('water', 1.06, 1.06, 0.03, 0, 1.79, 0, 20)
    // Water falling from the rim.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2
      let [r, y] = [1.16, 1.84]
      for (const [r2, y2] of [[1.3, 1.7], [1.38, 1.25], [1.42, 0.7]]) {
        m.beam('plaster', [Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a) * r2, y2, Math.sin(a) * r2], 0.05, { color: 0xd8ecf4 })
        ;[r, y] = [r2, y2]
      }
    }
    if (look >= 1) {
      m.lathe('dressed', [[0.2, 0], [0.14, 0.5], [0.24, 0.6], [0.52, 0.76], [0.54, 0.8], [0, 0.72]], 0, 1.75, 0, 16)
      m.post('water', 0.47, 0.47, 0.03, 0, 2.5, 0, 16)
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4
        m.block('dressed', 0.5, 0.75, 0.5, Math.cos(a) * 2.55, 0.1, Math.sin(a) * 2.55, { ry: -a })
        m.lamp(Math.cos(a) * 2.55, 0.92, Math.sin(a) * 2.55, 1.2)
      }
    }
    m.finial(0, look >= 1 ? 2.45 : 1.75, 0, look === 2 ? 1.4 : 1)
  },

  monument(m, look) {
    m.block('paver', 3.8, 0.16, 3.8, 0, 0, 0)
    m.post('dressed', 1.75, 1.7, 0.3, 0, 0.14, 0, 8)
    m.post('masonry', 1.4, 1.32, 0.5, 0, 0.44, 0, 8)
    const h = [4.2, 4.8, 5.4][look]
    if (m.faction === 'stone') {
      m.taper('dressed', 1.25, h, 0.75, 0.72, 0, 0.9, 0, { cut: 0.14, ry: 0.06 })
      m.shape(ring(0.3, 0.05), 'glow', 0, 0.9 + h * 0.62, 0.36, { color: 0x7ce868, rx: -0.03 })
      for (const y of [0.2, 0.32, 0.44]) m.block('glow', 0.3, 0.05, 0.03, 0, 0.9 + h * y, 0.375 - y * 0.06, { color: 0x58b048, cut: 0 })
      for (let i = 0; i < 5; i++) m.lump('masonry', 0.3 + (i % 3) * 0.08, 0.22, 0.3, Math.cos(i * 1.26) * 1.25, 0.6, Math.sin(i * 1.26) * 1.25, i, 1, 0.3)
    } else if (m.faction === 'flame') {
      m.taper('masonry', 1.1, h - 1.2, 1.1, 0.6, 0, 0.9, 0)
      for (const t of [0.15, 0.55]) m.block('metal', 1.15 - t * 0.35, 0.14, 1.15 - t * 0.35, 0, 0.9 + (h - 1.2) * t, 0)
      const y = h - 0.3
      m.lathe('metal', [[0.2, 0], [0.42, 0.12], [0.72, 0.5], [0.78, 0.56], [0.68, 0.56], [0, 0.34]], 0, y, 0, 12)
      for (let i = 0; i < 5; i++) m.lathe('glow', [[0, 0], [0.17, 0.16], [0.15, 0.4], [0.05, 0.8], [0, 1]].map(([r, k]) => [r, k * (i ? 0.75 : 1.25)] as const), i ? Math.cos(i * 1.57) * 0.3 : 0, y + 0.42, i ? Math.sin(i * 1.57) * 0.3 : 0, 8, { color: i ? 0xff5a14 : 0xffa028 })
      for (let i = 0; i < 4; i++) m.at(0, 0, 0, (i * Math.PI) / 2, () => m.beam('metal', [0.35, y - 0.6, 0], [0.7, y + 0.5, 0], 0.06))
    } else if (m.faction === 'gale') {
      m.post('timber', 0.2, 0.1, h + 0.6, 0, 0.9, 0, 10)
      for (let i = 0; i < 3; i++) {
        const y = 0.9 + h * (0.5 + i * 0.2)
        const r = 1.15 - i * 0.28
        m.shape(ring(r, 0.035), 'metal', 0, y, 0, { rx: Math.PI / 2, color: 0xffe0a0 })
        for (const a of [0, Math.PI / 2]) m.at(0, 0, 0, a, () => m.beam('timber', [-r, y, 0], [r, y, 0], 0.06))
        for (let j = 0; j < 8; j++) {
          const a = (j / 8) * Math.PI * 2 + i
          m.post('metal', 0.045, 0.045, 0.4 + ((j * 3) % 4) * 0.09, Math.cos(a) * r, y - 0.72, Math.sin(a) * r, 6, { color: 0xffe0a0 })
        }
      }
      m.at(0, 0, 0, 0.5, () => m.banner(0.5, h + 1.2, 0, 0.8, 1.1))
      m.finial(0, h + 1.45, 0, 0.6)
    } else {
      for (const [x, z, k, lean] of [[0, 0, 1, 0], [0.5, 0.25, 0.55, -0.16], [-0.45, 0.3, 0.45, 0.18], [0.1, -0.5, 0.62, 0]]) {
        m.post('water', 0.46 * k + 0.1, 0.34 * k + 0.06, h * k * 0.82, x, 0.85, z, 6, { rz: lean, color: 0xe8ffff })
        m.at(x, 0, z, 0, () => m.post('dressed', 0.34 * k + 0.06, 0.02, h * k * 0.2, -Math.sin(lean) * h * k * 0.5, 0.85 + h * k * 0.81, 0, 6, { rz: lean }))
      }
      m.lump('glow', 0.2, 0.32, 0.2, 0, 1.5, 0.62, 2, 1, 0.1, { color: 0x58c8f0 })
    }
    if (look === 2) for (const x of [-1, 1]) for (const z of [-1, 1]) {
      m.block('dressed', 0.36, 0.7, 0.36, x * 1.55, 0.14, z * 1.55)
      m.lamp(x * 1.55, 0.9, z * 1.55, 1.1)
    }
  },

  garden(m, look, variant) {
    m.post('dressed', 1.7, 1.62, 0.42, 0, 0, 0, 8)
    m.post('ground', 1.42, 1.42, 0.06, 0, 0.4, 0, 16)
    // A trunk that bends and forks.
    const lean = variant ? -0.35 : 0.3
    const knee: [number, number, number] = [lean, 1.6, 0.1]
    const fork: [number, number, number] = [lean * 0.5, 2.5, -0.05]
    m.beam('timber', [0, 0.35, 0], knee, 0.34, { color: DARK })
    m.beam('timber', knee, fork, 0.27, { color: DARK })
    const crowns: [number, number, number, number][] = [[lean * 0.4, 3.9, 0, 1.15], [1, 3.3, 0.3, 0.82], [-0.95, 3.4, -0.3, 0.86], [0.1, 3.3, -0.95, 0.76], [-0.1, 3.2, 0.95, 0.72]]
    crowns.forEach(([x, y, z, r], i) => {
      m.beam('timber', fork, [x * 0.8, y - r * 0.3, z * 0.8], 0.13, { color: DARK })
      m.lump('leaf', r, r * 0.78, r, x, y + look * 0.2, z, i * 2.1 + variant * 5, 2, 0.2, { color: [0xffffff, 0xe0e8d0, 0xf4f0d8][i % 3] })
    })
    for (let i = 0; i < 6 + look * 2; i++) {
      const a = i * 2.4
      m.lump('leaf', 0.27, 0.22, 0.25, Math.cos(a) * 1.05, 0.55, Math.sin(a) * 1.05, i, 1, 0.25, { color: i % 2 ? 0xffffff : 0xd8e8b8 })
      if (look >= 1) m.lump('cloth', 0.08, 0.07, 0.08, Math.cos(a) * 1.05, 0.79, Math.sin(a) * 1.05, i, 0, 0.1)
    }
    if (look === 2) for (const [x, y, z] of [[1.1, 2.55, 0.5], [-1, 2.6, -0.5], [0, 2.4, 1.2]]) m.lamp(x, y, z, 0.8)
  },

  lantern(m, look) {
    m.block('dressed', 0.72, 0.18, 0.72, 0, 0, 0)
    if (m.faction === 'stone' || m.faction === 'tide') {
      m.taper('dressed', 0.44, 0.3, 0.44, 0.7, 0, 0.18, 0)
      m.post('dressed', 0.14, 0.12, 1, 0, 0.45, 0, 8)
      m.taper('dressed', 0.38, 0.16, 0.38, 1.5, 0, 1.42, 0)
      for (const x of [-1, 1]) for (const z of [-1, 1]) m.block('dressed', 0.1, 0.42, 0.1, x * 0.21, 1.58, z * 0.21, { cut: 0.015 })
      m.block('glow', 0.32, 0.36, 0.32, 0, 1.6, 0, { color: m.s.lamp, cut: 0 })
      m.roof({ w: 0.95, d: 0.95, h: 0.4, curve: 1.4, flick: 0.08, ridge: 0, trim: false }, 0, 2.03, 0)
      m.lump('dressed', 0.09, 0.13, 0.09, 0, 2.5, 0, 0, 1, 0)
    } else {
      m.block('timber', 0.17, 2.6, 0.17, 0, 0.16, 0)
      m.beam('timber', [0, 2.5, -0.1], [0, 2.5, 0.62], 0.1)
      m.beam('timber', [0, 2.05, 0], [0, 2.45, 0.38], 0.07)
      m.lamp(0, 1.95, 0.52, 1.35)
      m.finial(0, 2.74, 0, 0.35)
    }
    if (look >= 1) for (let i = 0; i < 4; i++) m.lump('leaf', 0.2, 0.17, 0.2, Math.cos(i * 1.57 + 0.78) * 0.5, 0.14, Math.sin(i * 1.57 + 0.78) * 0.5, i)
    if (look === 2) m.banner(0, 1.36, 0.16, 0.34, 0.75)
  },
}

/** The wall under each end of a gable roof. */
function gable(m: Yard, w: number, d: number, r: RoofShape, y: number, z: number): void {
  const alongX = r.w >= r.d
  const half = (alongX ? d : w) / 2
  const reach = (alongX ? r.d : r.w) / 2
  const top = r.h - 0.12
  const foot = r.h * (1 - half / reach) - 0.1
  const s = new THREE.Shape()
  s.moveTo(-half, -0.05)
  s.lineTo(half, -0.05)
  s.lineTo(half, Math.max(0, foot))
  s.lineTo(0, top)
  s.lineTo(-half, Math.max(0, foot))
  const end = (alongX ? w : d) / 2
  for (const k of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false }).translate(0, 0, -0.08)
    m.shape(g, 'plaster', alongX ? k * (end - 0.08) : 0, y, z + (alongX ? 0 : k * (end - 0.08)), { ry: alongX ? Math.PI / 2 : 0 })
    if (m.s.framed) m.block('timber', alongX ? 0.1 : 0.2, top, alongX ? 0.2 : 0.1, alongX ? k * (end + 0.02) : 0, y, z + (alongX ? 0 : k * (end + 0.02)), { cut: 0.01 })
  }
}

const log = (r: number, len: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, len, 9)
const slab = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d)

export function makePiece(kind: PieceKind, faction: FactionId, look: 0 | 1 | 2, variant: number, plain = false): THREE.BufferGeometry {
  const yard = new Yard(faction, look, plain)
  DRAW[kind](yard, look, variant)
  return yard.finish()
}
