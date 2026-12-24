// The pieces a city is put together from, each drawn once per faction and stood many times. Fronts face +z, feet stand
// at y = 0, sizes are metres. `far` is the plain version for what is a street or more away.
import type { FactionId } from '../../core/index.ts'
import { Shape, type RoofLine } from './shape.ts'
import { GATES } from './specs.ts'
import type { GateLevel } from './types.ts'
import type { Surface } from './surfaces.ts'

type V3 = readonly [number, number, number]

interface Style {
  line: RoofLine
  /** Roof height against half its depth. */
  pitch: number
  gable: boolean
  over: number
  upper: Surface
  lower: Surface
  /** Round roofs: height against radius. */
  spire: number
  merlon: 'step' | 'spike' | 'round' | 'cap'
  sides: number
}

/** What makes a faction's city its own: Stone's broad hips, Flame's steep gables, Gale's swept eaves, Tide's round-backed roofs. */
const STYLES: Readonly<Record<FactionId, Readonly<Style>>> = {
  stone: { line: [[0, 0], [1, 1]], pitch: 0.62, gable: false, over: 0.7, upper: 'plaster', lower: 'wall', spire: 0.95, merlon: 'step', sides: 8 },
  flame: { line: [[0, 0], [0.18, 0.1], [1, 1]], pitch: 1.12, gable: true, over: 0.6, upper: 'plaster', lower: 'wall', spire: 2.1, merlon: 'spike', sides: 8 },
  gale: { line: [[0, 0], [0.3, 0.13], [0.6, 0.38], [0.85, 0.75], [1, 1]], pitch: 0.95, gable: false, over: 1.05, upper: 'plaster', lower: 'plaster', spire: 1.7, merlon: 'round', sides: 10 },
  tide: { line: [[0, 0], [0.12, 0.34], [0.34, 0.68], [0.65, 0.92], [1, 1]], pitch: 0.8, gable: false, over: 0.45, upper: 'plaster', lower: 'wall', spire: 1.15, merlon: 'cap', sides: 10 },
}

export const WALL_PIECE = 6

class Kit {
  readonly s = new Shape()
  readonly f: FactionId
  readonly far: boolean
  constructor(f: FactionId, far: boolean) {
    this.f = f
    this.far = far
  }
  get st(): Style {
    return STYLES[this.f]
  }

  /** The same on all four sides, `out` metres from the middle. */
  at4(out: number, draw: (z: number) => void): void {
    for (let q = 0; q < 4; q++) this.s.at(0, 0, 0, (q * Math.PI) / 2, () => draw(out))
  }

  /** What a faction puts on the top of a roof or a post. */
  finial(x: number, y: number, z: number, k: number): void {
    const s = this.s
    if (this.far && k < 1.5) return
    if (this.f === 'flame') {
      for (const q of [-1, 1]) {
        const foot: V3 = [x + q * 0.1 * k, y, z], heel: V3 = [x + q * 0.42 * k, y + 0.12 * k, z], tip: V3 = [x + q * 0.62 * k, y + 1.1 * k, z]
        s.face([foot, heel, tip], 'iron')
        s.face([tip, heel, foot], 'iron')
      }
      s.box(x, y - 0.1, z, 0.24 * k, 1.5 * k, 0.24 * k, 'iron', { taper: 0.1 })
    } else if (this.f === 'gale') {
      s.drum(x, y - 0.1, z, 0.07 * k, 0.04 * k, 1.9 * k, 5, 'trim')
      s.drum(x, y + 0.9 * k, z, 0.3 * k, 0.3 * k, 0.1 * k, 8, 'trim')
      s.box(x + 0.35 * k, y + 1.45 * k, z, 0.7 * k, 0.32 * k, 0.03, 'cloth', { taper: [0.7, 1] })
    } else if (this.f === 'tide') {
      s.drum(x, y - 0.1, z, 0.13 * k, 0.26 * k, 0.4 * k, 6, 'trim')
      s.drum(x, y + 0.3 * k, z, 0.26 * k, 0, 1.2 * k, 6, 'trim')
    } else {
      s.box(x, y - 0.1, z, 0.5 * k, 0.3 * k, 0.5 * k, 'wall')
      s.box(x, y + 0.2 * k, z, 0.3 * k, 0.55 * k, 0.3 * k, 'wall', { taper: 0.5 })
    }
  }

  /** A window on a wall that faces +z at depth z, its sill at y. */
  window(x: number, y: number, z: number, w: number, h: number, shutters = false): void {
    const s = this.s
    if (this.far) {
      s.face([[x - w / 2, y, z + 0.03], [x + w / 2, y, z + 0.03], [x + w / 2, y + h, z + 0.03], [x - w / 2, y + h, z + 0.03]], 'window', 1, { fit: true })
      return
    }
    const t = 0.13
    // A stone or timber surround standing proud, the panes set back in it.
    const frame: Surface = this.f === 'tide' || this.f === 'gale' ? 'trim' : 'wood'
    s.box(x - w / 2 - t / 2, y, z + 0.06, t, h, 0.16, frame)
    s.box(x + w / 2 + t / 2, y, z + 0.06, t, h, 0.16, frame)
    s.box(x, y + h, z + 0.08, w + t * 3, 0.17, 0.22, frame, { bottom: true, tint: 0.92 })
    s.box(x, y - 0.13, z + 0.12, w + t * 3.2, 0.13, 0.3, this.st.lower, { bottom: true })
    s.face([[x - w / 2, y, z + 0.02], [x + w / 2, y, z + 0.02], [x + w / 2, y + h, z + 0.02], [x - w / 2, y + h, z + 0.02]], 'window', 1, { fit: true })
    if (shutters) for (const q of [-1, 1]) s.box(x + q * (w / 2 + t + w * 0.24), y + 0.02, z + 0.05, w * 0.46, h - 0.04, 0.07, 'wood', { tint: 1.15 })
  }

  door(x: number, y: number, z: number, w: number, h: number): void {
    const s = this.s
    if (this.far) {
      s.face([[x - w / 2, y, z + 0.04], [x + w / 2, y, z + 0.04], [x + w / 2, y + h, z + 0.04], [x - w / 2, y + h, z + 0.04]], 'wood', 0.6)
      return
    }
    for (const q of [-1, 1]) s.box(x + q * (w / 2 + 0.13), y, z + 0.09, 0.26, h, 0.24, 'trim')
    s.box(x, y + h, z + 0.12, w + 0.9, 0.3, 0.34, 'trim', { bottom: true })
    s.face([[x - w / 2, y, z + 0.03], [x + w / 2, y, z + 0.03], [x + w / 2, y + h, z + 0.03], [x - w / 2, y + h, z + 0.03]], 'wood', 0.75)
    for (const q of [0.25, 0.72]) s.box(x, y + h * q, z + 0.05, w * 0.94, 0.1, 0.06, 'iron')
    for (let i = 0; i < 2; i++) s.box(x, y - 0.18 * (i + 1), z + 0.35 + i * 0.32, w + 0.8 + i * 0.5, 0.18, 0.7 + i * 0.1, 'pave')
  }

  /**
   * The body of a building: a battered plinth, storeys with a course between them, corners in stone or timber, and
   * windows on every side. `bays` across the front and down the sides.
   */
  body(w: number, d: number, y: number, h: number, floors: number, bays: readonly [number, number],
    o: { lower?: Surface; upper?: Surface; door?: number; shutters?: boolean; sizes?: readonly [number, number]; blindGround?: boolean } = {}): void {
    const s = this.s
    const lower = o.lower ?? this.st.lower
    const upper = o.upper ?? this.st.upper
    const each = h / floors
    s.box(0, y, 0, w + 0.36, Math.min(0.7, h * 0.16), d + 0.36, 'wall', { taper: [w / (w + 0.36), d / (d + 0.36)], tint: 0.86 })
    for (let i = 0; i < floors; i++) {
      s.box(0, y + i * each, 0, w, each, d, i === 0 ? lower : upper, { tint: i === floors - 1 ? 0.97 : 1 })
      if (i > 0 && !this.far) s.box(0, y + i * each - 0.13, 0, w + 0.26, 0.26, d + 0.26, upper === 'wall' ? 'trim' : 'wood', { bottom: true, tint: 0.95 })
    }
    if (!this.far) {
      const post = Math.min(0.5, 0.2 + h * 0.018)
      const corner: Surface = this.f === 'gale' ? 'wood' : this.f === 'flame' ? 'wood' : 'wall'
      for (const a of [-1, 1]) for (const b of [-1, 1]) s.box((a * w) / 2, y, (b * d) / 2, post, h, post, corner, { tint: 0.9 })
      s.box(0, y + h - 0.22, 0, w + 0.32, 0.24, d + 0.32, 'trim', { bottom: true })
    }
    const [ww, wh] = o.sizes ?? [0.95, 1.35]
    const row = (across: number, n: number, depth: number, yaw: number, front: boolean): void => {
      s.at(0, 0, 0, yaw, () => {
        for (let i = 0; i < floors; i++) {
          for (let b = 0; b < n; b++) {
            if (i === 0 && ((front && o.door === b) || o.blindGround)) continue
            const x = ((b + 0.5) / n - 0.5) * across * 0.94
            this.window(x, y + i * each + (each - wh) * 0.52, depth, ww, wh, o.shutters && front)
          }
        }
      })
    }
    row(w, bays[0], d / 2, 0, true)
    row(w, bays[0], d / 2, Math.PI, false)
    row(d, bays[1], w / 2, Math.PI / 2, false)
    row(d, bays[1], w / 2, -Math.PI / 2, false)
    if (o.door !== undefined) this.door(((o.door + 0.5) / bays[0] - 0.5) * w * 0.94, y + (this.far ? 0 : 0.36), d / 2, 1.25, 2.15)
  }

  /** The faction's roof over a building; its height is given back. */
  top(w: number, d: number, y: number, o: { k?: number; ends?: Surface; finials?: number } = {}): number {
    const st = this.st
    const turned = d > w
    const [a, b] = turned ? [d, w] : [w, d]
    const h = (b / 2 + st.over) * st.pitch * (o.k ?? 1)
    this.s.at(0, y, 0, turned ? Math.PI / 2 : 0, () => {
      this.s.roof(0, 0, 0, a, b, h, st.line, { gable: st.gable ? (o.ends ?? st.upper) : undefined, over: st.over })
      const ridge = st.gable ? a / 2 + st.over - 0.1 : (a - b) / 2
      const k = o.finials ?? 0.55
      if (k > 0) {
        if (ridge > 0.6) for (const q of [-1, 1]) this.finial(q * ridge, h, 0, k)
        else this.finial(0, h, 0, k * 1.3)
      }
    })
    return h
  }

  chimney(x: number, y: number, z: number, h: number, w = 0.75): void {
    this.s.box(x, y, z, w, h, w, 'wall', { taper: 0.88 })
    this.s.box(x, y + h, z, w * 1.15, 0.2, w * 1.15, 'wall', { bottom: true, tint: 0.8 })
    if (!this.far) this.s.box(x, y + h + 0.2, z, w * 0.5, 0.35, w * 0.5, 'iron', { tint: 0.7 })
  }

  /** One tooth of a battlement, `w` wide. */
  merlon(x: number, y: number, z: number, w: number, h: number, t: number, yaw = 0): void {
    const s = this.s
    const kind = this.st.merlon
    if (this.far) {
      s.box(x, y, z, w, h * 1.05, t, 'wall', { yaw })
      return
    }
    s.at(x, y, z, yaw, () => {
      if (kind === 'step') {
        s.box(0, 0, 0, w, h * 0.68, t, 'wall')
        s.box(0, h * 0.68, 0, w * 0.56, h * 0.32, t, 'wall')
      } else if (kind === 'spike') {
        s.box(0, 0, 0, w, h * 0.62, t, 'wall')
        s.box(0, h * 0.62, 0, w, h * 0.7, t, 'wall', { taper: [0.12, 0.5] })
      } else if (kind === 'round') {
        s.box(0, 0, 0, w, h * 0.7, t, 'wall')
        s.box(0, h * 0.7, 0, w, h * 0.24, t, 'wall', { taper: [0.62, 1] })
      } else {
        s.box(0, 0, 0, w, h * 0.72, t, 'wall')
        s.box(0, h * 0.72, 0, w * 1.14, h * 0.24, t * 1.3, 'trim', { taper: [0.75, 0.6], bottom: true })
      }
    })
  }

  /** A dark slit an archer looks out of. */
  slit(x: number, y: number, z: number, h: number): void {
    if (this.far) return
    this.s.box(x, y - 0.12, z, 0.62, h + 0.24, 0.1, 'trim', { tint: 0.8 })
    this.s.box(x, y, z + 0.03, 0.17, h, 0.1, 'iron', { tint: 0.12 })
  }

  banner(x: number, y: number, z: number, w: number, h: number): void {
    const s = this.s
    // Cloth hung from a rod, in three falling widths with a slight belly.
    s.box(x, y, z + 0.1, w + 0.3, 0.09, 0.09, 'wood')
    const n = this.far ? 1 : 4
    for (let i = 0; i < n; i++) {
      const y0 = y - (h * i) / n
      const y1 = y - (h * (i + 1)) / n
      const b0 = Math.sin((i / n) * Math.PI) * 0.12
      const b1 = Math.sin(((i + 1) / n) * Math.PI) * 0.12
      const p: V3[] = [[x - w / 2, y1, z + 0.12 + b1], [x + w / 2, y1, z + 0.12 + b1], [x + w / 2, y0, z + 0.12 + b0], [x - w / 2, y0, z + 0.12 + b0]]
      s.face(p, 'cloth', 1 - (i % 2) * 0.06)
      s.face([...p].reverse(), 'cloth', 0.6)
    }
    const e = z + 0.13
    s.face([[x - w / 2, y - h, e], [x, y - h - w * 0.42, e], [x + w / 2, y - h, e]], 'cloth')
    // The faction's sign, a disc of trim.
    if (!this.far) s.at(x, y - h * 0.42, z + 0.24, 0, () => {
      const r = w * 0.27
      s.face(Array.from({ length: 10 }, (_, i): V3 => [Math.cos((i / 10) * 6.2832) * r, Math.sin((i / 10) * 6.2832) * r, 0]), 'trim', 1.25)
    })
  }

  brazier(x: number, y: number, z: number, k: number): void {
    const s = this.s
    s.drum(x, y, z, 0.12 * k, 0.09 * k, 0.8 * k, 5, 'iron')
    s.drum(x, y + 0.75 * k, z, 0.22 * k, 0.52 * k, 0.36 * k, 7, 'iron', { cap: 'glow' })
  }

  /** The battlements round the top of a tower. */
  crown(r: number, y: number, sides: number, h: number): void {
    const s = this.s
    s.drum(0, y - 0.7, 0, r, r + 0.42, 0.7, sides, 'wall', { tint: 0.72, cap: false })
    s.drum(0, y, 0, r + 0.42, r + 0.42, 0.85, sides, 'wall', { cap: 'pave' })
    const n = this.far ? sides : sides * 2
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2
      const q = (r + 0.2) * (n === sides ? 0.96 : 0.93)
      this.merlon(Math.sin(a) * q, y + 0.85, Math.cos(a) * q, Math.min(1.1, ((r * 6.28) / n) * 0.6), h, 0.42, a)
    }
  }

  /** A stone tower on a battered foot, slits up its sides, battlements and, if `roofed`, a pavilion under the faction's spire. */
  tower(r: number, h: number, roofed: boolean, sides = this.st.sides): void {
    const s = this.s
    s.drum(0, 0, 0, r * 1.18, r, h * 0.2, sides, 'wall', { tint: 0.92, cap: false })
    s.drum(0, h * 0.2, 0, r, r * 0.95, h * 0.8, sides, 'wall', { cap: false })
    if (!this.far) {
      s.drum(0, h * 0.2 - 0.1, 0, r + 0.16, r + 0.16, 0.24, sides, 'trim')
      s.drum(0, h * 0.62, 0, r * 0.97 + 0.14, r * 0.97 + 0.14, 0.22, sides, 'trim')
      for (const y of h > 9 ? [0.34, 0.48, 0.76] : [0.4, 0.74]) {
        for (let i = 0; i < sides; i += 2) {
          const a = (i / sides) * Math.PI * 2
          s.at(0, 0, 0, a, () => this.slit(0, h * y, r * Math.cos(Math.PI / sides) * 0.98, 1.1))
        }
      }
    }
    this.crown(r * 0.95, h, sides, 0.85)
    if (roofed) {
      const p = r * 0.62
      const ph = Math.max(2.2, r * 0.7)
      s.drum(0, h + 0.85, 0, p, p, ph, sides, this.st.upper, { cap: false })
      if (!this.far) for (let i = 0; i < 4; i++) s.at(0, 0, 0, (i * Math.PI) / 2, () => this.window(0, h + 1.35, p * 0.95, Math.min(1, p * 0.6), ph * 0.55))
      const rr = p + this.st.over * 0.75
      const rh = rr * this.st.spire
      s.cone(0, h + 0.85 + ph, 0, rr, rh, sides, this.st.line)
      this.finial(0, h + 0.85 + ph + rh, 0, 0.5 + r * 0.14)
    } else {
      this.brazier(0, h + 0.85, 0, 1.5)
    }
  }

  tree(): void {
    const s = this.s
    const tall = this.f === 'stone' || this.f === 'tide'
    const h = tall ? 2.6 : 2.2
    let x = 0
    let z = 0
    for (let i = 0; i < 3; i++) {
      s.drum(x, (h * i) / 3, z, 0.27 - i * 0.05, 0.22 - i * 0.05, h / 3 + 0.05, 6, 'wood', { smooth: true, cap: false, tint: 0.8 })
      x += 0.07
      z -= 0.05
    }
    const cards = this.far ? 12 : 34
    // Crossed cards of leaves over a lumpy crown, lit as if the crown were one round thing.
    for (let i = 0; i < cards; i++) {
      const t = (i + 0.5) / cards
      const a = i * 2.39996
      const up = 1 - 2 * t
      const ring = Math.sqrt(1 - up * up)
      const lump = 1 + 0.18 * Math.sin(a * 3 + up * 5)
      const R = tall ? 1.55 : 1.9
      const cx = Math.sin(a) * ring * R * lump * 0.75
      const cy = h + (tall ? 1.7 : 1.1) + up * (tall ? 1.9 : 1.15)
      const cz = Math.cos(a) * ring * R * lump * 0.75
      const n: V3 = [Math.sin(a) * ring * 0.8, 0.35 + up * 0.6, Math.cos(a) * ring * 0.8]
      const l = Math.hypot(...n)
      const nn: V3 = [n[0] / l, n[1] / l, n[2] / l]
      const size = (this.far ? 1.45 : 1.0) * (0.85 + 0.3 * Math.abs(Math.sin(i * 7.1)))
      const spin = a + 0.7 + Math.sin(i * 3.3)
      const tip = up * 0.9 + Math.sin(i * 5.7) * 0.5
      const ux = Math.cos(spin), uz = -Math.sin(spin)
      const vx = Math.sin(spin) * Math.sin(tip), vy = Math.cos(tip), vz = Math.cos(spin) * Math.sin(tip)
      const p = (q: number, r: number): V3 => [cx + (ux * q + vx * r) * size, cy + vy * r * size, cz + (uz * q + vz * r) * size]
      const pts = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)]
      const tint = 0.62 + 0.38 * (0.5 + up * 0.5)
      s.face(pts, 'leaf', tint, { fit: true, normals: [nn, nn, nn, nn] })
      s.face([pts[1], pts[0], pts[3], pts[2]], 'leaf', tint * 0.94, { fit: true, normals: [nn, nn, nn, nn] })
    }
  }
}

// ---------- the pieces ----------

function wallPiece(k: Kit, h: number, t: number): void {
  const s = k.s
  const L = WALL_PIECE
  if (h < 4.5) {
    // The outpost's wall: rough stone breast high to a man on a horse, a coping, and a pier at every join.
    s.box(0, 0, 0, L, h * 0.3, t + 0.4, 'wall', { taper: [1, t / (t + 0.4)], tint: 0.9 })
    s.box(0, h * 0.3, 0, L, h * 0.62, t, 'wall')
    s.box(0, h * 0.92, 0, L, h * 0.14, t + 0.3, 'wall', { taper: [1, 0.5], bottom: true, tint: 0.88 })
    s.box(-L / 2, 0, 0, 0.9, h * 1.12, t + 0.5, 'wall', { taper: 0.94 })
    s.box(-L / 2, h * 1.12, 0, 1.05, 0.2, t + 0.7, 'trim', { taper: [0.7, 0.7], bottom: true })
    return
  }
  s.box(0, 0, 0.15, L, h * 0.2, t + 1.1, 'wall', { taper: [1, t / (t + 1.1)], tint: 0.9 })
  s.box(0, h * 0.2, 0, L, h * 0.8, t, 'wall', { top: 'pave' })
  const out = t / 2
  // The parapet stands out over the wall on corbels, with a lower breast wall to the city.
  s.box(0, h, out + 0.12, L, 0.95, 0.5, 'wall', { bottom: true })
  s.box(0, h, -out + 0.16, L, 0.75, 0.3, 'wall')
  const teeth = k.far ? 3 : 4
  for (let i = 0; i < teeth; i++) k.merlon(((i + 0.5) / teeth - 0.5) * L, h + 0.95, out + 0.12, (L / teeth) * 0.6, 0.85, 0.46)
  if (k.far) return
  s.box(0, h * 0.2, out, L, 0.22, 0.26, 'trim', { bottom: true })
  s.box(0, h * 0.7, out, L, 0.24, 0.22, 'trim', { bottom: true })
  for (let i = 0; i < 6; i++) s.box(((i + 0.5) / 6 - 0.5) * L, h - 0.5, out + 0.16, 0.34, 0.5, 0.42, 'wall', { bottom: true, tint: 0.8 })
  for (const x of [-1.5, 1.5]) k.slit(x, h * 0.42, out + 0.02, 1.2)
  if (h > 7) {
    const b = 0.5 + t * 0.2
    s.box(0, 0, out + b / 2, 1.3, h * 0.62, b, 'wall', { taper: [0.86, 0.7] })
    s.box(0, h * 0.62, out + b / 2 - 0.12, 1.15, 0.5, b * 0.72, 'wall', { taper: [0.9, 0.05], tint: 0.85 })
  }
}

function watchtower(k: Kit, r: number, h: number): void {
  const s = k.s
  if (h > 9.4) {
    k.tower(r, h, true)
    return
  }
  // A stone foot, timber legs braced across, and a roofed platform.
  const w = r * 1.7
  s.box(0, 0, 0, w + 0.7, h * 0.4, w + 0.7, 'wall', { taper: 0.88 })
  s.box(0, h * 0.4, 0, w + 0.35, 0.22, w + 0.35, 'wood', { bottom: true })
  const y0 = h * 0.4 + 0.2
  const y1 = h * 0.82
  for (const a of [-1, 1]) for (const b of [-1, 1]) s.box((a * w) / 2.2, y0, (b * w) / 2.2, 0.3, h * 1.14 - y0 + 0.3, 0.3, 'wood')
  if (!k.far) {
    for (let q = 0; q < 4; q++) {
      s.at(0, 0, 0, (q * Math.PI) / 2, () => {
        const e = w / 2.2
        for (const m of [-1, 1]) {
          const p: V3[] = [[-m * e, y0, e + 0.05], [-m * e + 0.22 * m, y0, e + 0.05], [m * e, y1, e + 0.05], [m * e - 0.22 * m, y1, e + 0.05]]
          s.face(m > 0 ? p : [...p].reverse(), 'wood', 0.85)
          s.face(m > 0 ? [...p].reverse() : p, 'wood', 0.6)
        }
      })
    }
    k.at4(w / 2 + 0.3, (d) => k.s.box(0, y1 + 0.2, d, w + 0.9, 1.05, 0.12, 'wood', { tint: 1.08 }))
  } else s.box(0, y1 + 0.2, 0, w + 0.8, 1.05, w + 0.8, 'wood')
  s.box(0, y1, 0, w + 1, 0.22, w + 1, 'wood', { bottom: true, tint: 0.85 })
  k.top(w, w, h * 1.14 + 0.3, { finials: 0.7 })
  k.brazier(0, y1 + 0.2, 0, 1)
}

function gatePiece(k: Kit, level: GateLevel): void {
  const s = k.s
  const g = GATES[level]
  const a = g.open
  if (level === 1) {
    for (const q of [-1, 1]) {
      s.box(q * (a + 0.7), 0, 0, 1.5, 4.6, 1.8, 'wall', { taper: 0.88 })
      s.box(q * (a + 0.7), 4.6, 0, 1.6, 0.3, 1.9, 'trim', { bottom: true })
      s.box(q * (a + 0.7), 4.9, 0, 0.42, 0.8, 0.42, 'wood')
      s.box(q * (a - 0.1), 0, -1.7, 0.16, 3.7, 3.1, 'wood', { tint: 1.1 })
      if (!k.far) for (const y of [0.7, 2.8]) s.box(q * (a - 0.1), y, -1.7, 0.24, 0.18, 3, 'iron')
      k.banner(q * (a + 0.7), 4.3, 0.92, 0.8, 2.1)
    }
    s.box(0, 5.2, 0, g.half * 2 + 0.6, 0.5, 0.6, 'wood', { bottom: true })
    k.s.at(0, 5.7, 0, 0, () => k.top(g.half * 2, 1.7, 0, { finials: 0.6 }))
    return
  }
  const H = g.height
  const D = g.depth
  const inner = g.half - g.tower * 2 + 0.6
  const spring = Math.min(H * 0.38, 3 + level * 0.55)
  const rise = a * 1.02
  const n = k.far ? 6 : 9
  // The arch: its curve in straight steps, front, back and underneath.
  const arch = Array.from({ length: n + 1 }, (_, i): [number, number] => {
    const t = (i / n) * Math.PI
    return [-Math.cos(t) * a, spring + Math.sin(t) * rise]
  })
  for (const q of [-1, 1]) {
    const x0 = q < 0 ? -inner : a
    const x1 = q < 0 ? -a : inner
    s.box((x0 + x1) / 2, 0, 0, x1 - x0, H, D, 'wall', { top: 'pave' })
  }
  for (let i = 0; i < n; i++) {
    const [x0, y0] = arch[i]
    const [x1, y1] = arch[i + 1]
    s.face([[x0, y0, D / 2], [x1, y1, D / 2], [x1, H, D / 2], [x0, H, D / 2]], 'wall')
    s.face([[x1, y1, -D / 2], [x0, y0, -D / 2], [x0, H, -D / 2], [x1, H, -D / 2]], 'wall')
    s.face([[x0, y0, D / 2], [x0, y0, -D / 2], [x1, y1, -D / 2], [x1, y1, D / 2]], 'wall', 0.5)
    if (!k.far) {
      // Cut stones standing out round the arch.
      const m = 1.13
      const o0: V3 = [x0 * m, spring + (y0 - spring) * m, D / 2 + 0.16]
      const o1: V3 = [x1 * m, spring + (y1 - spring) * m, D / 2 + 0.16]
      const i0: V3 = [x0, y0, D / 2 + 0.16]
      const i1: V3 = [x1, y1, D / 2 + 0.16]
      s.face([i0, i1, o1, o0], 'trim', i % 2 ? 0.92 : 1.08)
      s.face([[x0, y0, D / 2], [x1, y1, D / 2], i1, i0], 'trim', 0.6)
      s.face([o0, o1, [o1[0], o1[1], D / 2], [o0[0], o0[1], D / 2]], 'trim')
    }
  }
  s.face([[-a, H, D / 2], [a, H, D / 2], [a, H, -D / 2], [-a, H, -D / 2]], 'pave')
  // The portcullis, drawn up into the arch, and the doors folded back against the passage.
  if (!k.far) {
    const y0 = spring + rise * 0.42
    for (let x = -a + 0.55; x < a - 0.3; x += 0.62) {
      const top = spring + Math.sqrt(Math.max(0, 1 - (x / a) ** 2)) * rise
      if (top > y0 + 0.2) s.box(x, y0 - 0.25, D * 0.24, 0.12, top - y0 + 0.3, 0.12, 'iron', { bottom: true })
    }
    s.box(0, y0 + 0.25, D * 0.24, a * 1.72, 0.12, 0.14, 'iron', { bottom: true })
    for (const q of [-1, 1]) {
      s.box(q * (a - 0.12), 0.05, -D * 0.16, 0.2, spring, D * 0.5, 'wood')
      for (const y of [0.18, 0.5, 0.82]) s.box(q * (a - 0.16), spring * y, -D * 0.16, 0.24, 0.16, D * 0.49, 'iron')
    }
  }
  // The gallery over the arch.
  const wide = inner * 2
  const gy = spring + rise + (H - spring - rise) * 0.3
  if (!k.far) {
    for (const z of [D / 2 + 0.05, -D / 2 - 0.05]) s.box(0, gy, z, wide, 0.3, 0.34, 'trim', { bottom: true })
    const bays = level >= 4 ? 5 : 3
    const wh = Math.min(2.1, (H - gy) * 0.5)
    for (const yaw of [0, Math.PI]) s.at(0, 0, 0, yaw, () => {
      for (let i = 0; i < bays; i++) k.window(((i + 0.5) / bays - 0.5) * wide * 0.72, gy + (H - gy) * 0.26, D / 2, 0.85, wh)
    })
    for (let i = 0; i < 8; i++) s.box(((i + 0.5) / 8 - 0.5) * wide, H - 0.5, D / 2 + 0.2, 0.36, 0.5, 0.4, 'wall', { bottom: true, tint: 0.8 })
  }
  s.box(0, H, D / 2 + 0.12, wide, 0.9, 0.55, 'wall', { bottom: true })
  s.box(0, H, -D / 2 + 0.1, wide, 0.9, 0.4, 'wall')
  const teeth = Math.max(4, Math.round(wide / 1.8))
  for (let i = 0; i < teeth; i++) k.merlon(((i + 0.5) / teeth - 0.5) * wide, H + 0.9, D / 2 + 0.12, (wide / teeth) * 0.6, 0.9, 0.5)
  if (level >= 3) {
    // A guard hall on the roof.
    const gw = wide * 0.72
    const gd = D * 0.5
    s.at(0, H, -D * 0.08, 0, () => {
      k.body(gw, gd, 0, 3.1 + level * 0.3, 1, [level + 1, 1], { sizes: [0.9, 1.4], lower: k.st.upper })
      k.top(gw, gd, 3.1 + level * 0.3, { finials: 0.8 })
    })
  }
  for (const q of [-1, 1]) {
    const tx = q * (g.half - g.tower * 0.95)
    s.at(tx, 0, D * 0.08, 0, () => k.tower(g.tower * 0.84, H * 1.16, level >= 3))
    if (level === 2) k.banner(q * (a + 0.9), H * 0.86, D / 2 + 0.1, 1, 2.6)
    else s.at(tx, 0, D * 0.08, 0, () => k.banner(0, H * 0.84, g.tower * 0.84 + 0.18, g.tower * 0.62, H * 0.34))
    k.brazier(q * (a + 1), 0, D / 2 + 1.1, 1.3)
  }
}

function home(k: Kit, kind: 'home' | 'artisan' | 'shop' | 'townhouse' | 'villa' | 'lodge' | 'storehouse'): void {
  const s = k.s
  if (kind === 'home' || kind === 'lodge') {
    const [w, d] = kind === 'home' ? [8.4, 6.9] : [9.4, 7.4]
    k.body(w, d, 0, 5.3, 2, [3, 2], { door: 1, shutters: true })
    const h = k.top(w, d, 5.3)
    k.chimney(w * 0.3, 4.6, -d * 0.18, h + 1.9)
    // The porch.
    s.at(0, 0, d / 2 + 0.55, 0, () => {
      if (!k.far) for (const q of [-1, 1]) s.box(q * 1.15, 0, 0.3, 0.18, 2.75, 0.18, 'wood')
      s.box(0, 2.72, 0, 3, 0.55, 1.5, 'roof', { taper: [0.8, 0.2], bottom: true })
    })
    return
  }
  if (kind === 'storehouse') {
    k.body(11, 8.4, 0, 4.6, 1, [4, 2], { sizes: [0.7, 0.7], lower: 'wall' })
    k.top(11, 8.4, 4.6)
    k.door(0, 0.1, 4.2, 2.9, 3)
    s.box(3.6, 0, 4.9, 1.1, 1.1, 1.1, 'wood', { yaw: 0.2 })
    s.drum(-3.4, 0, 4.9, 0.45, 0.45, 1.1, 8, 'wood', { smooth: true })
    s.drum(-4.3, 0, 4.8, 0.45, 0.45, 1.1, 8, 'wood', { smooth: true })
    return
  }
  if (kind === 'artisan') {
    s.at(-1.5, 0, 0, 0, () => {
      k.body(6.6, 7, 0, 5.6, 2, [2, 2], { door: 0 })
      k.top(6.6, 7, 5.6)
    })
    // The open workshop beside the house, under its own roof.
    s.at(3.3, 0, 0.2, 0, () => {
      for (const a of [-1, 1]) for (const b of [-1, 1]) if (a > 0 || !k.far) s.box(a * 1.3, 0, b * 2.9, 0.26, 3, 0.26, 'wood')
      s.box(0, 0, -2.9, 3, 3, 0.2, 'plaster')
      s.box(0, 3, 0.1, 3.7, 1.15, 7, 'roof', { taper: [0.25, 0.86], bottom: true })
      s.box(0, 0, -1.4, 2, 0.9, 0.8, 'wood')
      if (!k.far) {
        s.box(-0.4, 0.9, -1.4, 0.5, 0.35, 0.4, 'iron')
        s.drum(0.8, 0, 1.6, 0.38, 0.38, 0.9, 8, 'wood', { smooth: true })
        s.box(-0.6, 0, 2, 0.9, 0.6, 0.7, 'wood', { yaw: 0.3 })
      }
    })
    k.chimney(1.3, 3, -2, 6.8, 0.95)
    return
  }
  if (kind === 'shop') {
    k.body(7.4, 7, 0, 6.6, 2, [3, 2], { blindGround: true, sizes: [1.05, 1.6] })
    k.top(7.4, 7, 6.6)
    // An open front: counter, dark room behind it, striped awning.
    s.face([[-2.9, 0.95, 3.53], [0.9, 0.95, 3.53], [0.9, 2.7, 3.53], [-2.9, 2.7, 3.53]], 'window', 0.85)
    s.box(-1, 0, 3.85, 4.1, 0.95, 0.75, 'wood')
    k.door(2.4, 0.3, 3.5, 1.15, 2.1)
    awning(k, -1, 2.95, 3.5, 4.6, 1.7)
    if (!k.far) {
      for (let i = 0; i < 4; i++) s.box(-2.5 + i, 0.95, 3.85, 0.7, 0.22, 0.5, i % 2 ? 'leaf' : 'cloth', { tint: 1.1 })
      s.box(3.3, 3.2, 4, 0.08, 0.8, 0.9, 'trim')
    }
    return
  }
  if (kind === 'townhouse') {
    k.body(7, 7, 0, 9, 3, [3, 2], { door: 0, shutters: true, sizes: [0.85, 1.35] })
    const h = k.top(7, 7, 9)
    k.chimney(-2, 8, -1.4, h + 1.8)
    if (!k.far) {
      // A balcony on brackets.
      s.box(0.9, 3, 4, 3.4, 0.18, 1.1, 'wood', { bottom: true })
      s.box(0.9, 3.95, 4.5, 3.4, 0.1, 0.1, 'wood')
      for (let i = 0; i < 7; i++) s.box(-0.7 + i * 0.533, 3.18, 4.5, 0.08, 0.8, 0.08, 'wood')
    }
    return
  }
  // The villa: a hall between two wings.
  k.body(6.4, 6.2, 0, 6.4, 2, [3, 1], { door: 1, sizes: [1, 1.6] })
  k.top(6.4, 6.2, 6.4)
  for (const q of [-1, 1]) s.at(q * 4.4, 0, 0.2, 0, () => {
    k.body(3.6, 7.2, 0, 5, 2, [1, 3], { sizes: [1, 1.3] })
    k.top(3.6, 7.2, 5)
  })
}

function awning(k: Kit, x: number, y: number, z: number, w: number, out: number): void {
  const s = k.s
  const n = k.far ? 1 : 6
  for (let i = 0; i < n; i++) {
    const a = x - w / 2 + (w * i) / n
    const b = a + w / n
    const mid = z + out * 0.55
    const tint = i % 2 ? 1.5 : 0.95
    const surface: Surface = i % 2 ? 'plaster' : 'cloth'
    const top: V3[] = [[a, y - 0.48, mid], [b, y - 0.48, mid], [b, y, z], [a, y, z]]
    const low: V3[] = [[a, y - 0.75, z + out], [b, y - 0.75, z + out], [b, y - 0.48, mid], [a, y - 0.48, mid]]
    const hem: V3[] = [[a, y - 1.02, z + out], [b, y - 1.02, z + out], [b, y - 0.75, z + out], [a, y - 0.75, z + out]]
    for (const p of [top, low, hem]) {
      s.face(p, surface, i % 2 ? 0.95 : tint)
      s.face([...p].reverse(), surface, 0.5)
    }
  }
}

function smithy(k: Kit): void {
  const s = k.s
  s.at(0, 0, -2.4, 0, () => {
    k.body(12, 5.4, 0, 4.4, 1, [4, 2], { lower: 'wall', blindGround: true })
    k.top(12, 5.4, 4.4)
    k.door(-4.2, 0.36, 2.7, 1.3, 2.2)
    k.window(4.2, 1.3, 2.7, 1.2, 1.4)
  })
  // The forge in the open under a lean-to: hearth, hood, anvil, trough, tools.
  for (const q of [-1, 1]) s.box(q * 5.6, 0, 4.6, 0.32, 3.1, 0.32, 'wood')
  s.box(0, 3.1, 2.7, 12.2, 1, 5, 'roof', { taper: [0.96, 0.3], bottom: true })
  s.box(0.6, 0, 1.2, 2.6, 1.05, 1.8, 'wall', { top: 'glow' })
  s.box(0.6, 2, 1, 2.7, 1.4, 1.9, 'wall', { taper: 0.5, bottom: true, tint: 0.7 })
  for (const q of [-1, 1]) s.box(0.6 + q * 1.15, 1.05, 0.5, 0.35, 1, 0.4, 'wall')
  k.chimney(0.6, 3.2, 0.7, 5.4, 1.3)
  s.box(-1.9, 0, 3.6, 0.7, 0.6, 0.7, 'wood')
  s.box(-1.9, 0.6, 3.6, 0.3, 0.2, 0.4, 'iron')
  s.box(-1.9, 0.8, 3.6, 0.95, 0.24, 0.36, 'iron')
  if (k.far) return
  s.drum(-1.28, 0.86, 3.6, 0.13, 0.05, 0.12, 6, 'iron')
  s.box(3.4, 0, 3.4, 2, 0.7, 0.8, 'wood', { top: 'window', tint: 0.7 })
  s.box(-4.6, 0, 1, 1.8, 1, 0.6, 'wood')
  for (let i = 0; i < 6; i++) s.box(-5.2 + i * 0.26, 1.25, 0.42, 0.07, 1.1, 0.07, i % 2 ? 'iron' : 'wood')
  s.drum(4.6, 0, 1.4, 0.5, 0.5, 1.05, 9, 'wood', { smooth: true })
  for (let i = 0; i < 3; i++) s.box(4.4 - i * 0.12, i * 0.22, 4.7, 1.3, 0.2, 0.24, 'iron', { yaw: i * 0.2 })
}

function hall(k: Kit, level: number): void {
  const s = k.s
  const steps = (w: number, z: number, h: number): void => {
    const n = k.far ? 2 : Math.max(3, Math.round(h / 0.22))
    for (let i = 0; i < n; i++) s.box(0, 0, z + (n - i) * 0.34 - 0.2, w, (h * (i + 1)) / (n + 1), 0.4, 'pave')
  }
  const podium = 0.5 + level * 0.3
  const pw = 24
  const pd = 15
  s.at(0, 0, -1.2, 0, () => {
    s.box(0, 0, 0, pw, podium, pd, 'wall', { taper: 0.985, top: 'pave', tint: 0.92 })
    if (!k.far) s.box(0, podium - 0.3, 0, pw + 0.2, 0.24, pd + 0.2, 'trim', { bottom: true })
    steps(6, pd / 2, podium)
    s.at(0, podium, 0, 0, () => {
      if (level <= 2) {
        const w = level === 1 ? 16 : 19
        const d = level === 1 ? 9 : 11
        const h = level === 1 ? 5.6 : 8.6
        k.body(w, d, 0, h, level === 1 ? 1 : 2, [level === 1 ? 5 : 7, 3], { door: level === 1 ? 2 : 3, sizes: [1.05, level === 1 ? 2 : 1.9] })
        const r = k.top(w, d, h, { finials: 1 })
        if (level === 2) {
          s.at(0, h + r * 0.55, 0, 0, () => {
            k.body(4, 4, 0, 3.4, 1, [2, 2], {})
            k.top(4, 4, 3.4, { finials: 1.1, k: 1.5 })
          })
        }
        colonnade(k, 8, d / 2 + 1.1, 4, 3.7)
        for (const q of [-1, 1]) k.banner(q * (w / 2 - 1), h - 1, d / 2 + 0.1, 1.2, 3)
        return
      }
      // A keep: a great square body with a tower on each corner, stepping in to a tall crown.
      const w = 17.6
      const d = 11.6
      const body = level === 3 ? 12 : level === 4 ? 16 : 21
      k.body(w, d, 0, body, level === 3 ? 3 : level === 4 ? 4 : 5, [5, 3], { lower: 'wall', upper: 'wall', door: 2, sizes: [1.05, 2] })
      if (!k.far) {
        for (let i = 0; i < 6; i++) for (const q of [-1, 1]) s.box((i / 5 - 0.5) * (w - 1.6), 0, q * (d / 2 + 0.2), 0.7, body * 0.93, 0.6, 'wall', { taper: [0.85, 0.5] })
      }
      s.box(0, body, 0, w + 0.9, 1.1, d + 0.9, 'wall', { bottom: true, top: 'pave' })
      const teeth = 8
      for (const q of [-1, 1]) for (let i = 0; i < teeth; i++) k.merlon(((i + 0.5) / teeth - 0.5) * (w - 2), body + 1.1, q * (d / 2 + 0.2), 1.2, 0.9, 0.45)
      for (const a of [-1, 1]) for (const b of [-1, 1]) s.at((a * w) / 2, 0, (b * d) / 2, 0, () => k.tower(2 + level * 0.14, body * 1.22, true))
      let y = body + 1.1
      let cw = w * 0.62
      let cd = d * 0.7
      for (let i = 0; i < level - 2; i++) {
        const ch = level === 5 ? 8.4 - i * 1.1 : 7 - i
        s.at(0, y, 0, 0, () => {
          k.body(cw, cd, 0, ch, i === 0 && level > 3 ? 2 : 1, [3, 2], { sizes: [1.05, Math.min(2.2, ch * 0.3)] })
        })
        y += ch
        if (i < level - 3) {
          // A skirt of roof between the storeys.
          s.box(0, y - 0.2, 0, cw + 2, 1.5, cd + 2, 'roof', { taper: [(cw * 0.8) / (cw + 2), (cd * 0.8) / (cd + 2)], bottom: true })
          y += 1.2
          cw *= 0.76
          cd *= 0.8
        }
      }
      s.at(0, y, 0, 0, () => {
        const r = k.top(cw, cd, 0, { finials: 0, k: 1.55 })
        k.finial(0, r, 0, 1.8 + level * 0.25)
      })
      colonnade(k, 9, d / 2 + 1.4, 4, 4.6)
      for (const q of [-1, 1]) k.banner(q * (w * 0.31), body * 0.86, d / 2 + 0.5, 1.8, body * 0.4)
    })
    for (const q of [-1, 1]) s.at(q * 4.2, podium, pd / 2 - 0.9, 0, () => k.brazier(0, 0, 0, 1.6))
  })
}

/** A porch of columns under a small roof. */
function colonnade(k: Kit, w: number, z: number, n: number, h: number): void {
  const s = k.s
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1) - 0.5) * (w - 0.8)
    s.box(x, 0, z, 0.78, 0.3, 0.78, 'trim')
    s.drum(x, 0.3, z, 0.3, 0.25, h - 0.6, k.far ? 5 : 10, k.f === 'flame' || k.f === 'gale' ? 'wood' : 'wall', { smooth: true, cap: false })
    s.box(x, h - 0.3, z, 0.6, 0.3, 0.6, 'trim', { taper: 1.35 })
  }
  s.box(0, h, z - 0.4, w + 0.4, 0.4, 1.6, 'trim', { bottom: true })
  s.box(0, h + 0.4, z - 0.4, w + 1.1, 1, 2.3, 'roof', { taper: [0.88, 0.2], bottom: true })
}

function barracks(k: Kit): void {
  const s = k.s
  k.body(41, 9.6, 0, 6.4, 2, [k.far ? 8 : 11, 2], { door: 5, lower: 'wall', sizes: [0.9, 1.25] })
  const h = k.top(41, 9.6, 6.4, { finials: 1 })
  for (const x of [-13, -4.4, 4.4, 13]) {
    s.at(x, 6.4, 3.1, 0, () => {
      s.box(0, 0, 0, 2, 2.2, 2.4, 'plaster')
      k.window(0, 0.6, 1.2, 1, 1.2)
      s.box(0, 2.2, 0, 2.7, 0.95, 3, 'roof', { taper: [0.1, 0.8], bottom: true })
    })
  }
  for (const x of [-16.5, 16.5]) k.chimney(x, 6, -1.6, h + 1.6, 1)
  for (const x of [-15, 15]) k.banner(x, 5.9, 4.9, 1.2, 3)
}

function warHall(k: Kit): void {
  const s = k.s
  s.box(0, 0, 0, 40, 1.5, 24, 'wall', { taper: 0.99, top: 'pave' })
  const n = k.far ? 2 : 6
  for (let i = 0; i < n; i++) s.box(0, 0, 11.9 - i * 0.36, 16, (1.5 * (i + 1)) / n, 0.42, 'pave', { tint: 1.03 })
  s.at(0, 1.5, -1.5, 0, () => {
    k.body(32, 14, 0, 9.4, 2, [9, 4], { lower: 'wall', upper: 'wall', door: 4, sizes: [1.2, 2.5] })
    const h = k.top(32, 14, 9.4, { finials: 1.6, ends: 'wall' })
    // The council chamber's lantern over the ridge.
    s.at(0, 9.4 + h * 0.62, 0, 0, () => {
      s.drum(0, 0, 0, 3.6, 3.6, h * 0.38 + 2.6, k.st.sides, 'plaster', { cap: false })
      for (let i = 0; i < 4; i++) s.at(0, 0, 0, (i * Math.PI) / 2, () => k.window(0, h * 0.38 + 0.5, 3.4, 1.3, 1.6))
      s.cone(0, h * 0.38 + 2.6, 0, 4.5, 4.5 * k.st.spire, k.st.sides, k.st.line)
      k.finial(0, h * 0.38 + 2.6 + 4.5 * k.st.spire, 0, 1.4)
    })
    const cols = 10
    for (let i = 0; i < cols; i++) {
      const x = (i / (cols - 1) - 0.5) * 30.5
      s.box(x, 0, 9.2, 1.1, 0.4, 1.1, 'trim')
      s.drum(x, 0.4, 9.2, 0.46, 0.38, 5.6, k.far ? 5 : 10, 'wall', { smooth: true, cap: false })
      s.box(x, 6, 9.2, 0.8, 0.45, 0.8, 'trim', { taper: 1.4 })
    }
    s.box(0, 6.45, 8.2, 33, 0.6, 3.2, 'trim', { bottom: true })
    s.box(0, 7.05, 8.2, 33.8, 1.5, 4, 'roof', { taper: [0.95, 0.15], bottom: true })
    for (const x of [-12.5, -5, 5, 12.5]) k.banner(x, 5.9, 9.7, 1.4, 3)
  })
  for (const q of [-1, 1]) s.at(q * 9.6, 1.5, 10, 0, () => k.brazier(0, 0, 0, 1.9))
}

function stand(k: Kit): void {
  const s = k.s
  for (let i = 0; i < 4; i++) s.box(0, 0, 1.9 - i * 1.15, 16, 0.55 * (i + 1), 1.15, i % 2 ? 'wood' : 'wall', { top: 'wood' })
  for (const x of [-7.4, -2.5, 2.5, 7.4]) for (const z of [-2.2, 1.6]) s.box(x, 0, z, 0.24, 4.7, 0.24, 'wood')
  s.at(0, 4.7, -0.3, 0, () => k.top(15.6, 4, 0, { finials: 0.8 }))
  for (const x of [-5, 0, 5]) k.banner(x, 4.4, 1.7, 1, 1.5)
}

function monument(k: Kit): void {
  const s = k.s
  for (let i = 0; i < 3; i++) s.box(0, i * 0.4, 0, 7 - i * 1.2, 0.4, 7 - i * 1.2, 'pave')
  s.box(0, 1.2, 0, 3.4, 3, 3.4, 'wall', { taper: 0.94 })
  s.box(0, 4.2, 0, 3.7, 0.5, 3.7, 'trim', { bottom: true })
  s.drum(0, 4.7, 0, 1.2, 0.95, 10.5, k.far ? 6 : 14, 'wall', { smooth: !k.far, cap: false })
  if (!k.far) for (const y of [6.4, 9.6, 12.8]) s.drum(0, y, 0, 1.28, 1.28, 0.6, 14, 'trim', { smooth: true })
  s.box(0, 15.2, 0, 2.2, 0.9, 2.2, 'trim', { taper: 1.35, bottom: true })
  s.at(0, 16.1, 0, 0, () => crest(k, 1))
}

/** What stands on a faction's columns and at the head of its fountain. */
function crest(k: Kit, q: number): void {
  const s = k.s
  if (k.f === 'stone') {
    s.box(0, 0, 0, 1.5 * q, 1.3 * q, 1.5 * q, 'wall', { taper: 1.2 })
    s.box(0, 1.3 * q, 0, 1.2 * q, 2.2 * q, 1.2 * q, 'wall', { taper: 0.3, yaw: 0.78 })
  } else if (k.f === 'flame') {
    s.drum(0, 0, 0, 0.5 * q, 1.6 * q, 1.1 * q, 8, 'iron', { cap: 'glow' })
    for (let i = 0; i < 5; i++) s.drum(Math.sin(i * 2.4) * 0.6 * q, 1 * q, Math.cos(i * 2.4) * 0.6 * q, 0.42 * q, 0, (1.5 + (i % 3) * 0.6) * q, 5, 'glow')
  } else if (k.f === 'gale') {
    for (let i = 0; i < 3; i++) s.at(0, 1.6 * q, 0, i * 1.05, () => hoop(k, 1.5 * q, 0.13 * q))
    s.drum(0, 0, 0, 0.16 * q, 0.06 * q, 4 * q, 6, 'trim')
  } else {
    s.drum(0, 0, 0, 0.7 * q, 1.3 * q, 1 * q, 8, 'trim')
    for (let i = 0; i < 6; i++) {
      const r = i === 0 ? 0 : 0.62 * q
      s.drum(Math.sin(i * 1.26) * r, 0.9 * q, Math.cos(i * 1.26) * r, (i === 0 ? 0.55 : 0.3) * q, 0, (i === 0 ? 3.2 : 1.4 + (i % 2) * 0.6) * q, 6, 'trim', { tint: 1.3 })
    }
  }
}

/** An upright ring, seen from +z. */
function hoop(k: Kit, r: number, t: number): void {
  const n = k.far ? 8 : 16
  const p = (i: number, q: number, z: number): V3 => {
    const a = (i / n) * Math.PI * 2
    return [Math.cos(a) * q, Math.sin(a) * q, z]
  }
  for (let i = 0; i < n; i++) {
    const [a, b] = [r - t, r + t]
    k.s.face([p(i, a, t), p(i, b, t), p(i + 1, b, t), p(i + 1, a, t)], 'trim')
    k.s.face([p(i + 1, a, -t), p(i + 1, b, -t), p(i, b, -t), p(i, a, -t)], 'trim')
    k.s.face([p(i, b, t), p(i, b, -t), p(i + 1, b, -t), p(i + 1, b, t)], 'trim', 0.9)
    k.s.face([p(i + 1, a, t), p(i + 1, a, -t), p(i, a, -t), p(i, a, t)], 'trim', 0.7)
  }
}

function centrepiece(k: Kit): void {
  const s = k.s
  const n = k.far ? 8 : 16
  s.drum(0, 0, 0, 4.5, 4.4, 0.3, n, 'pave')
  s.drum(0, 0.3, 0, 3.9, 3.9, 0.75, n, 'wall', { cap: 'trim' })
  s.drum(0, 1.052, 0, 3.4, 3.4, 0.01, n, k.f === 'flame' ? 'glow' : 'iron', { tint: 0.8 })
  s.drum(0, 0.3, 0, 1, 0.7, 2.2, 8, 'wall')
  s.drum(0, 2.4, 0, 0.8, 1.9, 0.7, n, 'wall', { cap: 'trim' })
  s.drum(0, 3.1, 0, 0.5, 0.36, 1.6, 8, 'wall')
  s.at(0, 4.6, 0, 0, () => crest(k, 0.85))
}

function landmark(k: Kit): void {
  const s = k.s
  const f = k.f
  for (let i = 0; i < 4; i++) s.box(0, i * 0.55, 0, 26 - i * 1.3, 0.55, 26 - i * 1.3, 'pave')
  s.at(0, 2.2, 0, 0, () => {
    if (f === 'stone') {
      // A stepped mountain, a stair up its face, and the standing stone on its head.
      let y = 0
      let w = 20
      for (let i = 0; i < 5; i++) {
        const h = 5.4 - i * 0.5
        s.box(0, y, 0, w, h, w, 'wall', { taper: 0.9, top: 'pave' })
        s.box(0, y + h - 0.3, 0, w * 0.9 + 0.7, 0.5, w * 0.9 + 0.7, 'trim', { bottom: true, top: 'pave' })
        if (!k.far) for (const q of [0, 1, 2, 3]) s.at(0, 0, 0, (q * Math.PI) / 2, () => {
          for (const x of [-0.36, -0.2, 0.2, 0.36]) k.window(x * w, y + h * 0.3, w * 0.475, 1, h * 0.4)
        })
        y += h
        w *= 0.76
      }
      s.box(0, y, 0, 4.4, 15, 4.4, 'wall', { taper: 0.62, yaw: 0.78 })
      for (const q of [0.2, 0.45, 0.7]) s.box(0, y + 15 * q, 0, 4.6 - q * 1.9, 0.55, 4.6 - q * 1.9, 'glow', { yaw: 0.78, bottom: true })
      s.drum(0, y + 15, 0, 2, 0, 3.4, 4, 'trim')
    } else if (f === 'flame') {
      s.drum(0, 0, 0, 9.6, 7, 9, 8, 'wall')
      s.drum(0, 9, 0, 7.4, 7.4, 0.8, 8, 'trim')
      s.drum(0, 9.8, 0, 5.8, 4.2, 14, 8, 'wall')
      s.drum(0, 23.8, 0, 4.7, 4.7, 0.7, 8, 'trim')
      s.drum(0, 24.5, 0, 3.6, 2.9, 8, 8, 'wall')
      for (let i = 0; i < 8; i++) s.at(0, 0, 0, (i * Math.PI) / 4, () => {
        // Ribs of iron, and long slots with the fire behind them.
        s.box(0, 11, 5, 1, 10.5, 0.5, 'glow', { taper: [0.7, 1] })
        s.box(0, 1.2, 8.3, 1.5, 6, 0.8, 'glow', { taper: [0.6, 1] })
        s.at(0, 0, 0, Math.PI / 8, () => {
          s.box(0, 0, 8.9, 1.1, 24, 1.4, 'wall', { taper: [0.5, 0.4] })
          s.box(0, 32, 4.4, 0.5, 6.5, 0.7, 'iron', { taper: [0.3, 0.3] })
        })
      })
      s.drum(0, 32.5, 0, 3, 7, 4, 12, 'iron', { cap: 'glow' })
      for (let i = 0; i < 13; i++) {
        const r = i === 0 ? 0 : 1.6 + (i % 3) * 1.1
        s.drum(Math.sin(i * 2.4) * r, 36.2, Math.cos(i * 2.4) * r, 1.5 - r * 0.12, 0, 10.5 - r * 1.7 + (i % 2), 6, 'glow')
      }
    } else if (f === 'gale') {
      s.drum(0, 0, 0, 9, 7.6, 6, 10, 'wall')
      s.cone(0, 6, 0, 9.6, 5, 10, k.st.line)
      s.drum(0, 8, 0, 4, 2.6, 24, 10, 'plaster', { cap: false })
      for (let i = 0; i < 3; i++) {
        const y = 17 + i * 6
        s.drum(0, y, 0, 3.2, 4.9 - i * 0.6, 0.8, 10, 'wood')
        s.cone(0, y + 0.8, 0, 5.6 - i * 0.7, 2.6, 10, k.st.line)
      }
      s.drum(0, 31.5, 0, 0.7, 0.3, 18, 8, 'trim')
      for (let i = 0; i < 3; i++) s.at(0, 40, 0, i * 1.047, () => hoop(k, 6.4 - i * 0.9, 0.3))
      for (let i = 0; i < 8; i++) s.at(0, 0, 0, (i * Math.PI) / 4, () => {
        const a: V3 = [-0.3, 31, 1.4], b: V3 = [0.3, 31, 1.4], c: V3 = [0.9, 8.5, 11], d: V3 = [-0.9, 8.5, 11]
        s.face([d, c, b, a], 'cloth', i % 2 ? 1.2 : 0.95)
        s.face([a, b, c, d], 'cloth', 0.6)
      })
    } else {
      s.drum(0, 0, 0, 11, 10.6, 1.6, 20, 'wall', { cap: 'trim' })
      s.drum(0, 1.61, 0, 9.8, 9.8, 0.02, 20, 'iron', { tint: 1.2 })
      s.drum(0, 0, 0, 5, 3.6, 7, 10, 'wall')
      s.drum(0, 7, 0, 3.6, 5.4, 1.4, 14, 'wall', { cap: 'trim' })
      s.drum(0, 8.4, 0, 3, 2.1, 16, 10, 'wall')
      s.drum(0, 24.4, 0, 2.1, 3.8, 1.2, 14, 'wall', { cap: 'trim' })
      s.drum(0, 25.6, 0, 1.7, 2.1, 6, 6, 'trim', { tint: 1.25 })
      s.drum(0, 31.6, 0, 2.1, 0, 17, 6, 'trim', { tint: 1.35 })
      for (let i = 0; i < 9; i++) {
        const a = i * 0.698
        const r = 2.4 + (i % 2) * 0.5
        s.drum(Math.sin(a) * r, 25.4, Math.cos(a) * r, 0.75, 0, 7 + (i % 3) * 2.6, 6, 'trim', { tint: 1.2 })
        s.drum(Math.sin(a) * 7.6, 0.4, Math.cos(a) * 7.6, 0.9, 0, 4 + (i % 3) * 1.6, 6, 'trim', { tint: 1.15 })
      }
      for (let i = 0; i < 4; i++) s.at(0, 0, 0, (i * Math.PI) / 2, () => {
        for (const y of [11, 15, 19]) k.window(0, y, 2.55 - (y - 11) * 0.05, 1, 2.2)
      })
    }
  })
  for (const a of [-1, 1]) for (const b of [-1, 1]) s.at(a * 11, 1.1, b * 11, 0, () => k.brazier(0, 0, 0, 2.6))
}

function stall(k: Kit): void {
  const s = k.s
  for (const a of [-1, 1]) for (const b of [-1, 1]) s.box(a * 1.75, 0, b * 0.9, 0.13, b < 0 ? 2.85 : 2.3, 0.13, 'wood')
  s.box(0, 0.8, 0.35, 3.6, 0.12, 1.2, 'wood', { bottom: true })
  s.box(0, 0.1, 0.35, 3.4, 0.7, 1, 'cloth', { tint: 0.8 })
  s.at(0, 0, -1, 0, () => awning(k, 0, 2.95, 0, 4.1, 2.4))
  if (k.far) return
  for (let i = 0; i < 5; i++) {
    const x = -1.4 + i * 0.7
    s.box(x, 0.92, 0.4, 0.58, 0.2, 0.8, 'wood')
    if (i % 2) for (let q = 0; q < 6; q++) s.drum(x - 0.15 + (q % 2) * 0.3, 1.05, 0.15 + Math.floor(q / 2) * 0.24, 0.12, 0.05, 0.16, 6, q % 2 ? 'cloth' : 'leaf', { smooth: true, tint: 1.3 })
    else s.box(x, 1.1, 0.4, 0.5, 0.12, 0.7, i === 2 ? 'cloth' : 'plaster', { taper: 0.8 })
  }
  s.drum(1.4, 0, -0.8, 0.36, 0.36, 0.95, 8, 'wood', { smooth: true })
  s.box(-1.3, 0, -0.8, 0.8, 0.6, 0.6, 'wood', { yaw: 0.2 })
  s.drum(-1.75, 2, 0.95, 0.12, 0.12, 0.24, 6, 'glow')
}

function bridge(k: Kit): void {
  const s = k.s
  const half = 5.6
  // The deck lies flush with the road; the arch shows from the water.
  s.box(0, -0.42, 0, half * 2, 0.46, 9.4, 'pave', { bottom: true })
  for (const q of [-1, 1]) {
    s.box(q * (half - 0.2), 0, 0, 0.42, 0.95, 9.8, 'wall')
    s.box(q * (half - 0.2), 0.95, 0, 0.58, 0.16, 10, 'trim', { bottom: true })
    for (const z of [-4.9, 0, 4.9]) {
      s.box(q * (half - 0.2), 0, z, 0.8, 1.3, 0.8, 'wall')
      s.box(q * (half - 0.2), 1.3, z, 0.95, 0.2, 0.95, 'trim', { taper: 0.6, bottom: true })
    }
    const n = 7
    for (let i = 0; i < n; i++) {
      const p = (j: number): [number, number] => [-Math.cos((j / n) * Math.PI) * 3.9, -1.5 + Math.sin((j / n) * Math.PI) * 1.05]
      const [z0, y0] = p(i)
      const [z1, y1] = p(i + 1)
      const x = q * half
      const f: V3[] = [[x, y0, z0], [x, y1, z1], [x, -0.2, z1], [x, -0.2, z0]]
      s.face(q > 0 ? f.reverse() : f, 'wall', 0.85)
    }
  }
}

function prop(k: Kit, kind: string): void {
  const s = k.s
  if (kind === 'lamp') {
    s.box(0, 0, 0, 0.5, 0.3, 0.5, 'wall')
    s.drum(0, 0.3, 0, 0.1, 0.07, 2.9, 6, k.f === 'gale' || k.f === 'stone' ? 'wood' : 'iron', { smooth: true, cap: false })
    s.box(0, 3.15, 0.22, 0.09, 0.09, 0.7, 'iron')
    s.box(0, 2.5, 0.5, 0.3, 0.5, 0.3, 'glow', { taper: 1.15 })
    s.box(0, 3, 0.5, 0.52, 0.22, 0.52, 'iron', { taper: 0.2, bottom: true })
  } else if (kind === 'banner') {
    s.box(0, 0, 0, 0.9, 0.5, 0.9, 'wall', { taper: 0.8 })
    s.drum(0, 0.5, 0, 0.12, 0.07, 8.3, 6, 'wood', { smooth: true, cap: false })
    s.at(0, 8.4, 0, 0, () => k.banner(0, 0, 0, 1.7, 3.9))
    k.finial(0, 8.8, 0, 0.5)
  } else if (kind === 'well') {
    s.drum(0, 0, 0, 1.25, 1.2, 0.9, 10, 'wall', { cap: 'trim' })
    s.drum(0, 0.91, 0, 0.9, 0.9, 0.01, 10, 'iron', { tint: 0.15 })
    for (const q of [-1, 1]) s.box(q * 1.05, 0.8, 0, 0.18, 2, 0.18, 'wood')
    s.box(0, 2.1, 0, 2.2, 0.16, 0.16, 'wood', { bottom: true })
    s.drum(0, 1.35, 0, 0.17, 0.2, 0.34, 7, 'wood', { smooth: true })
    s.at(0, 2.8, 0, 0, () => k.top(2.2, 1.4, 0, { finials: 0 }))
  } else if (kind === 'dummy') {
    s.box(0, 0, 0, 0.8, 0.12, 0.8, 'wood')
    s.box(0, 0.1, 0, 0.12, 1, 0.12, 'wood')
    s.drum(0, 0.85, 0, 0.2, 0.27, 0.62, 8, 'cloth', { smooth: true })
    s.box(0, 1.28, 0, 1.3, 0.11, 0.11, 'wood', { bottom: true })
    s.drum(0, 1.5, 0, 0.13, 0.15, 0.28, 8, 'plaster', { smooth: true, tint: 0.85 })
  } else if (kind === 'target') {
    for (const q of [-1, 1]) s.box(q * 0.5, 0, -0.12, 0.1, 1.9, 0.1, 'wood')
    for (const [r, z, m] of [[0.75, 0, 'plaster'], [0.5, 0.02, 'cloth'], [0.24, 0.04, 'trim']] as const) {
      s.face(Array.from({ length: 14 }, (_, i): V3 => [Math.cos((i / 14) * 6.2832) * r, 1.2 + Math.sin((i / 14) * 6.2832) * r, z]), m)
    }
    s.box(0, 0.5, -0.08, 1.3, 1.4, 0.14, 'wood')
  } else if (kind === 'rack') {
    for (const q of [-1, 1]) s.box(q * 1.2, 0, 0, 0.12, 1.5, 0.5, 'wood', { taper: [1, 0.4] })
    for (const y of [0.45, 1.3]) s.box(0, y, 0, 2.4, 0.1, 0.12, 'wood', { bottom: true })
    for (let i = 0; i < 7; i++) {
      s.box(-0.95 + i * 0.32, 0.1, 0.13, 0.05, 1.9, 0.05, 'wood')
      s.box(-0.95 + i * 0.32, 2, 0.13, 0.13, 0.36, 0.03, 'iron', { taper: [0.1, 1] })
    }
  } else if (kind === 'crates') {
    s.box(-0.4, 0, 0, 1, 0.9, 0.9, 'wood')
    s.box(0.62, 0, 0.15, 0.8, 0.7, 0.75, 'wood', { yaw: 0.4, tint: 1.15 })
    s.box(-0.3, 0.9, 0, 0.7, 0.6, 0.65, 'wood', { yaw: -0.25, tint: 0.92 })
    s.drum(0.3, 0, -0.8, 0.36, 0.36, 0.95, 9, 'wood', { smooth: true })
    s.drum(-0.7, 0, 0.8, 0.34, 0.26, 0.5, 7, 'plaster', { smooth: true, tint: 0.8 })
  } else if (kind === 'fence') {
    for (const q of [-1.4, 0, 1.4]) s.box(q, 0, 0, 0.16, 1.15, 0.16, 'wood')
    for (const y of [0.45, 0.9]) s.box(0, y, 0, 3, 0.1, 0.08, 'wood', { bottom: true })
  }
}

/** Raised ground: retaining walls with piers and a parapet, and the flight of stairs up to it (its own frame's +z). */
function terrace(k: Kit, w: number, d: number, h: number): void {
  const s = k.s
  s.box(0, 0, 0, w, h, d, 'wall', { top: 'ground' })
  if (k.far) return
  for (const [len, dist, yaw] of [[w, d / 2, 0], [w, d / 2, Math.PI], [d, w / 2, Math.PI / 2], [d, w / 2, -Math.PI / 2]] as const) {
    s.at(0, 0, 0, yaw, () => {
      const n = Math.round(len / 5.5)
      for (let i = 0; i <= n; i++) s.box((i / n - 0.5) * (len - 0.8), 0, dist, 0.8, h + 0.1, 0.5, 'wall', { taper: [0.9, 0.6] })
      s.box(0, h - 0.08, dist - 0.1, len + 0.2, 0.2, 0.55, 'trim', { bottom: true })
    })
  }
}

function stairs(k: Kit, w: number, run: number, h: number): void {
  const n = k.far ? 4 : 12
  for (let i = 0; i < n; i++) k.s.box(0, 0, ((i + 0.5) / n) * run, w, (h * (i + 1)) / n, run / n, 'pave')
  for (const q of [-1, 1]) k.s.box(q * (w / 2 + 0.2), 0, run / 2, 0.4, h * 0.6, run, 'wall')
}

/** A quay's parapet, with a post every few metres. */
function rail(k: Kit, len: number): void {
  k.s.box(0, 0, 0, len, 0.7, 0.32, 'wall')
  k.s.box(0, 0.7, 0, len, 0.14, 0.46, 'pave', { bottom: true })
  if (k.far) return
  const n = Math.round(len / 7)
  for (let i = 0; i <= n; i++) k.s.box((i / n - 0.5) * (len - 0.6), 0, 0, 0.6, 1.1, 0.6, 'wall', { taper: 0.88 })
}

/** Draw a piece by its name; names with sizes in them (`wall:12:3.2`) are drawn to that size. */
export function drawPiece(name: string, faction: FactionId, far: boolean): Shape {
  const k = new Kit(faction, far)
  const [kind, ...rest] = name.split(':')
  const n = rest.map(Number)
  switch (kind) {
    case 'wall': wallPiece(k, n[0], n[1]); break
    case 'watchtower': watchtower(k, n[0], n[1]); break
    case 'bastion': k.tower(n[0], n[1], n[1] > 12); break
    case 'turret': k.tower(n[0], n[1], true); break
    case 'wall-tower': k.tower(n[0], n[1], false); break
    case 'gate': gatePiece(k, n[0] as GateLevel); break
    case 'hall': hall(k, n[0]); break
    case 'home': case 'artisan': case 'shop': case 'townhouse': case 'villa': case 'lodge': case 'storehouse': home(k, kind); break
    case 'smithy': smithy(k); break
    case 'barracks': barracks(k); break
    case 'war-hall': warHall(k); break
    case 'stand': stand(k); break
    case 'monument': monument(k); break
    case 'centrepiece': centrepiece(k); break
    case 'landmark': landmark(k); break
    case 'stall': stall(k); break
    case 'bridge': bridge(k); break
    case 'tree': k.tree(); break
    case 'terrace': terrace(k, n[0], n[1], n[2]); break
    case 'stairs': stairs(k, n[0], n[1], n[2]); break
    case 'rail': rail(k, n[0]); break
    default: prop(k, kind)
  }
  if (k.s.triangles === 0) throw new Error(`No such piece: ${name}`)
  return k.s
}
