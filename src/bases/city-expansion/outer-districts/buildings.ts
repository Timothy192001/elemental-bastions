// Houses, shops, halls and the other big pieces, drawn from a faction's theme. Every one has its front at +z and stands
// on y = 0, inside the size `models.ts` gives it. `fine` is the close-up; the plain one is for across the city.
import type { FactionId, Rng } from '../../core/index.ts'
import { Shape, type Opening, type V3 } from './shape.ts'
import type { SurfaceName } from './surfaces.ts'
import { DISTRICT_THEMES, type DistrictTheme } from './theme.ts'

export interface Hand {
  s: Shape
  t: Readonly<DistrictTheme>
  faction: FactionId
  fine: boolean
  rnd: Rng
}

export function takeUp(faction: FactionId, fine: boolean, rnd: Rng): Hand {
  return { s: new Shape(), t: DISTRICT_THEMES[faction], faction, fine, rnd }
}

const QUARTER = Math.PI / 2

interface House {
  w: number
  d: number
  floors: number
  floor?: number
  /** Upper floors reach out over the street. */
  jetty?: number
  door?: 'plain' | 'porch' | 'none'
  /** The whole ground floor open to the street. */
  shop?: boolean
  balcony?: boolean
  chimney?: boolean
  dormer?: boolean
  shutters?: boolean
  vine?: boolean
  over?: number
  windows?: number
}

/** Openings spread along a wall. */
function windows(len: number, count: number, y0: number, w: number, h: number, skip = -1): Opening[] {
  const out: Opening[] = []
  for (let i = 0; i < count; i++) {
    if (i === skip) continue
    const x = -len / 2 + (len * (i + 0.5)) / count
    out.push({ x0: x - w / 2, x1: x + w / 2, y0, y1: y0 + h })
  }
  return out
}

/** Surround, sill and head of an opening, standing proud of the wall. */
function dress({ s, t, faction }: Hand, o: Opening, shutters: boolean): void {
  const w = o.x1 - o.x0
  const cx = (o.x0 + o.x1) / 2
  const h = o.y1 - o.y0
  const stuff: SurfaceName = t.corner === 'timber' ? 'timber' : 'trim'
  for (const e of [-1, 1]) s.box(cx + e * (w / 2 + 0.08), o.y0 - 0.04, 0.04, 0.16, h + 0.08, 0.12, stuff)
  if (t.arched) {
    // A head of wedge stones over a flat opening, the keystone standing out.
    const n = 5
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n - 0.5) * 1.5
      const r = w * 0.72
      s.at(cx + Math.sin(a) * r, o.y1 + 0.06 + (Math.cos(a) - Math.cos(0.75)) * r, 0.05, 0, () => {
        s.box(0, 0, 0, w * 0.27, 0.26, i === 2 ? 0.24 : 0.16, 'trim', { taper: [1.12, 1], shade: i === 2 ? 1.05 : 0.96, bottom: true })
      }, 0, -a)
    }
  } else s.box(cx, o.y1, 0.05, w + 0.5, 0.2, 0.18, stuff, { bottom: true })
  if (o.door) {
    s.box(cx, 0, 0.18, w + 0.5, 0.14, 0.6, 'trim')
    // Boards, straps and a ring.
    for (const y of [0.5, h - 0.55]) s.box(cx, o.y0 + y, -0.2, w - 0.12, 0.1, 0.05, 'metal')
    s.box(cx, o.y0, -0.2, 0.05, h, 0.04, 'timber', { shade: 0.6 })
    s.lathe(cx + w * 0.12, o.y0 + h * 0.46, -0.16, [[0.07, 0], [0.07, 0.06]], 6, 'metal')
    return
  }
  s.box(cx, o.y0 - 0.16, 0.1, w + 0.44, 0.14, 0.26, 'trim', { bottom: true })
  if (shutters) {
    for (const e of [-1, 1]) {
      s.at(cx + e * (w / 2 + 0.16 + w / 4), o.y0, 0.09, e * -0.22, () => {
        s.box(0, 0, 0, w / 2, h, 0.05, 'cloth', { shade: 0.62, bottom: true })
        for (const y of [0.18, h - 0.26]) s.box(0, y, 0.04, w / 2 - 0.04, 0.09, 0.04, 'timber')
      })
    }
  } else if (faction !== 'flame' && h > 1.1) {
    s.box(cx, o.y0 - 0.02, 0.22, w + 0.1, 0.2, 0.22, 'timber', { bottom: true })
  }
}

function corners({ s, t }: Hand, w: number, d: number, y: number, h: number, stone: boolean): void {
  const kind = stone ? 'quoin' : t.corner
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (w / 2)
      const z = sz * (d / 2)
      if (kind === 'timber') s.box(x - sx * 0.1, y, z - sz * 0.1, 0.32, h, 0.32, 'timber')
      else if (kind === 'pilaster') s.lathe(x - sx * 0.12, y, z - sz * 0.12, [[0.34, 0], [0.34, 0.3], [0.26, 0.42], [0.24, h - 0.45], [0.34, h - 0.2], [0.34, h]], 8, 'trim', { round: true, cap: false })
      else {
        const n = Math.max(2, Math.round(h / 0.62))
        for (let i = 0; i < n; i++) {
          const long = i % 2 === 0
          const a = long ? 0.62 : 0.42
          const b = long ? 0.42 : 0.62
          s.box(x - sx * (a / 2 - 0.05), y + (i * h) / n + 0.015, z - sz * (b / 2 - 0.05), a, h / n - 0.03, b, 'trim', { shade: 0.92 + (i % 3) * 0.05 })
        }
      }
    }
  }
}

/** The faction's own way of filling an upper wall: beams between the posts, or a moulded band. */
function framing({ s, t }: Hand, len: number, h: number, holes: readonly Opening[]): void {
  s.box(0, 0, 0.03, len, 0.24, 0.14, t.corner === 'timber' ? 'timber' : 'trim', { bottom: true })
  if (t.corner !== 'timber') return
  s.box(0, h - 0.24, 0.03, len, 0.24, 0.14, 'timber', { bottom: true })
  const free = (x: number): boolean => holes.every((o) => x < o.x0 - 0.28 || x > o.x1 + 0.28)
  const n = Math.round(len / 1.25)
  for (let i = 1; i < n; i++) {
    const x = -len / 2 + (i * len) / n
    if (free(x)) s.box(x, 0.2, 0.02, 0.18, h - 0.4, 0.1, 'timber')
  }
  // Braces at the ends, bent the way a tree grows.
  for (const e of [-1, 1]) {
    const x0 = e * (len / 2 - 0.3)
    const x1 = e * (len / 2 - 1.05)
    if (free((x0 + x1) / 2)) s.tube([[x0, 0.25, 0.03], [(x0 + x1) / 2 + e * 0.12, h * 0.42, 0.03], [x1, h - 0.3, 0.03]], () => 0.1, 4, 'timber')
  }
}

export function chimney({ s, t, faction, fine }: Hand, x: number, y: number, z: number, h: number): void {
  if (faction === 'gale') {
    s.lathe(x, y, z, [[0.36, 0], [0.3, h - 0.5], [0.42, h - 0.4], [0.42, h - 0.2], [0.2, h]], fine ? 10 : 5, 'render', { round: true })
    return
  }
  s.box(x, y, z, 0.86, h, 0.7, 'masonry', { taper: 0.86 })
  s.box(x, y + h, z, 0.98, 0.18, 0.84, 'trim', { bottom: true })
  if (!fine) return
  for (const e of [-1, 1]) s.lathe(x + e * 0.2, y + h + 0.18, z, [[0.13, 0], [0.11, 0.4], [0.15, 0.44]], 7, t.corner === 'quoin' ? 'polish' : 'metal', { cap: faction === 'flame' ? 'ember' : 'metal' })
}

/** A stem and leaves running up a wall that looks along +z. */
function vine({ s, rnd }: Hand, x: number, h: number): void {
  s.tube([[x, 0, 0.08], [x + 0.2, h * 0.3, 0.1], [x - 0.15, h * 0.65, 0.1], [x + 0.35, h, 0.1]], (k) => 0.055 - k * 0.03, 4, 'timber', { shade: 0.7 })
  for (let i = 0; i < 9; i++) {
    const k = i / 8
    s.leaves(x + Math.sin(k * 7) * 0.45 + (rnd() - 0.5) * 0.4, 0.5 + k * (h - 0.4), 0.2, 0.62, 0.6, 0.24, 3, 1.1, rnd, 0.012)
  }
}

/** A lamp on an iron arm, hung from a wall that looks along +z. */
function wallLamp({ s }: Hand, x: number, y: number): void {
  s.tube([[x, y, 0], [x, y + 0.24, 0.3], [x, y + 0.16, 0.5]], () => 0.025, 4, 'metal')
  s.box(x, y - 0.24, 0.5, 0.2, 0.3, 0.2, 'lamp', { taper: 1.2 })
  s.lathe(x, y + 0.06, 0.5, [[0.22, 0], [0.03, 0.16]], 4, 'metal')
}

/** Walls, floors, windows and roof; returns the height of the eaves. */
export function house(hand: Hand, h: House): number {
  const { s, t, faction, fine, rnd } = hand
  const tall = h.floor ?? 2.9
  const over = h.over ?? 0.75
  const foot = 0.42
  s.box(0, 0, 0, h.w + 0.24, foot, h.d + 0.24, 'masonry', { shade: 0.9 })
  let y = foot
  let w = h.w
  let d = h.d
  for (let f = 0; f < h.floors; f++) {
    const ground = f === 0
    const wallOf: SurfaceName = ground ? t.base : 'render'
    if (f === 1 && h.jetty) {
      w += h.jetty * 2
      d += h.jetty * 2
      s.box(0, y - 0.2, 0, w, 0.26, d, 'timber', { bottom: true, shade: 0.9 })
      if (fine) {
        // Beam ends carrying the floor above.
        for (const e of [-1, 1]) for (let x = -w / 2 + 0.5; x < w / 2; x += 0.95) s.box(x, y - 0.42, e * (d / 2 - 0.14), 0.18, 0.24, 0.5, 'timber', { bottom: true })
      }
    }
    const stone = ground && t.base === 'masonry'
    const winH = ground ? 1.25 : t.arched ? 1.75 : 1.4
    const winW = t.arched ? 0.95 : faction === 'flame' ? 1.35 : 1.05
    const sides: [number, number, number, number, number][] = [
      [0, d / 2, 0, w, 0], [w / 2, 0, QUARTER, d, 1], [0, -d / 2, Math.PI, w, 2], [-w / 2, 0, -QUARTER, d, 3],
    ]
    for (const [x, z, yaw, len, side] of sides) {
      // Never so many that a frame or a shutter would run into a corner's stones.
      const room = h.shutters && !ground ? winW * 2 + 0.5 : winW + 1.4
      const count = Math.max(1, Math.min(Math.round(len / (h.windows ?? 2.5)), Math.floor(len / room)))
      let holes = windows(len, count, 0.95, winW, winH)
      if (side === 0 && ground) {
        if (h.shop) {
          holes = [
            { x0: -len / 2 + 0.8, x1: len / 2 - 2.35, y0: 0.85, y1: 2.35 },
            { x0: len / 2 - 1.9, x1: len / 2 - 0.8, y0: 0.05, y1: 2.35, door: true },
          ]
        } else if (h.door !== 'none') {
          const mid = Math.floor(count / 2)
          const cx = -len / 2 + (len * (mid + 0.5)) / count
          holes = windows(len, count, 0.95, winW, winH, mid)
          holes.push({ x0: cx - 0.62, x1: cx + 0.62, y0: 0.05, y1: 2.3, door: true })
        }
      }
      if (side % 2 === 1 && ground) holes = holes.slice(0, 1)
      s.at(x, y, z, yaw, () => {
        if (!fine) {
          s.face([[-len / 2, 0, 0], [len / 2, 0, 0], [len / 2, tall, 0], [-len / 2, tall, 0]], wallOf)
          for (const o of holes) s.face([[o.x0, o.y0, 0.03], [o.x1, o.y0, 0.03], [o.x1, o.y1, 0.03], [o.x0, o.y1, 0.03]], o.door ? 'timber' : 'window', { fit: !o.door })
          if (!ground && t.corner === 'timber') {
            for (const b of [0, tall - 0.24]) s.face([[-len / 2, b, 0.04], [len / 2, b, 0.04], [len / 2, b + 0.24, 0.04], [-len / 2, b + 0.24, 0.04]], 'timber')
          }
          return
        }
        s.wall(len, tall, holes, wallOf)
        for (const o of holes) dress(hand, o, h.shutters === true && !ground && side === 0)
        if (!ground) framing(hand, len, tall, holes)
        else if (h.vine && side === 1) vine(hand, len / 2 - 1.1, tall * Math.min(2, h.floors) - 0.4)
        if (ground && side === 0 && h.shop) shopFront(hand, len)
        else if (ground && side === 0) {
          const door = holes.find((o) => o.door)
          if (door) {
            wallLamp(hand, door.x1 + 0.5, 2.1)
            if (h.door === 'porch') porch(hand, (door.x0 + door.x1) / 2)
          }
        }
        if (h.balcony && f === h.floors - 1 && side === 0) balcony(hand, Math.min(3.4, len - 1.6))
      })
    }
    if (fine) corners(hand, w, d, y, tall, stone && t.corner !== 'pilaster')
    y += tall
    if (fine && !(f === 0 && h.jetty) && f < h.floors - 1) s.box(0, y - 0.1, 0, w + 0.22, 0.2, d + 0.22, t.corner === 'timber' ? 'timber' : 'trim', { bottom: true })
  }
  const rise = (Math.min(w, d) / 2 + over) * t.pitch
  const roofW = t.gable ? w : w
  s.roof(y, roofW, d, rise, { line: t.roofLine, over, gable: t.gable ? 'render' : undefined, lift: t.lift, fine })
  if (fine) {
    // Rafter ends under the eaves, and what tops the ridge.
    for (const e of [-1, 1]) for (let x = -w / 2 + 0.3; x < w / 2; x += 0.9) s.box(x, y - 0.12, e * (d / 2 + over * 0.42), 0.12, 0.16, over * 0.8, 'timber', { bottom: true, shade: 0.75 })
    const ridge = t.gable ? w / 2 + over : Math.max(0, (w - d) / 2)
    for (const e of ridge > 0.3 ? [-1, 1] : [1]) finial(hand, e * ridge, y + rise, 0)
  }
  if (h.dormer) {
    const out = d / 2 - 1.1
    s.at(0, y + rise * 0.12, out, 0, () => {
      s.box(0, 0, -0.9, 1.7, 1.5, 1.9, 'render')
      if (fine) dress(hand, { x0: -0.45, x1: 0.45, y0: 0.35, y1: 1.3 }, false)
      s.face([[-0.45, 0.35, 0.07], [0.45, 0.35, 0.07], [0.45, 1.3, 0.07], [-0.45, 1.3, 0.07]], 'window', { fit: true })
      s.at(0, 1.5, -0.95, QUARTER, () => s.roof(0, 2.2, 1.7, 0.85, { line: [[0, 0], [1, 1]], over: 0.24, gable: 'render', fine }))
    })
  }
  if (h.chimney) chimney(hand, w * 0.28 * (rnd() < 0.5 ? 1 : -1), y + rise * 0.18, -d * 0.2, rise * 0.75 + 0.5)
  return y
}

export function finial({ s, faction }: Hand, x: number, y: number, z: number): void {
  if (faction === 'stone') s.box(x, y - 0.1, z, 0.34, 0.62, 0.34, 'trim', { taper: 0.55 })
  else if (faction === 'flame') s.lathe(x, y, z, [[0.12, 0], [0.24, 0.16], [0.1, 0.34], [0.16, 0.5], [0, 0.85]], 6, 'metal')
  else if (faction === 'tide') s.lathe(x, y, z, [[0.16, 0], [0.09, 0.16], [0.24, 0.4], [0.18, 0.58], [0, 0.85]], 8, 'polish', { round: true })
  else {
    s.lathe(x, y, z, [[0.1, 0], [0.04, 0.1], [0.03, 0.85]], 5, 'metal')
    s.box(x + 0.16, y + 0.55, z, 0.42, 0.24, 0.03, 'metal', { taper: [0.5, 1], bottom: true })
  }
}

function porch({ s, t }: Hand, x: number): void {
  for (const e of [-1, 1]) {
    if (t.corner === 'timber') s.box(x + e * 0.95, 0, 0.62, 0.18, 2.5, 0.18, 'timber')
    else s.lathe(x + e * 0.95, 0, 0.62, [[0.17, 0], [0.17, 0.16], [0.11, 0.24], [0.1, 2.3], [0.17, 2.5]], 8, 'trim', { round: true })
  }
  s.at(x, 2.5, 0.36, 0, () => {
    s.box(0, 0, 0, 2.3, 0.14, 0.94, 'timber', { bottom: true })
    s.face([[-1.2, 0.12, 0.52], [1.2, 0.12, 0.52], [1.1, 0.62, -0.36], [-1.1, 0.62, -0.36]], 'roof')
    for (const e of [-1, 1]) {
      const tri: V3[] = [[e * 1.18, 0.12, 0.5], [e * 1.18, 0.12, -0.36], [e * 1.1, 0.6, -0.36]]
      s.face(e > 0 ? tri : tri.reverse(), 'timber')
    }
  })
}

function balcony({ s, t }: Hand, len: number): void {
  s.box(0, -0.02, 0.45, len, 0.16, 0.9, t.corner === 'timber' ? 'timber' : 'trim', { bottom: true })
  for (const x of [-len / 2 + 0.3, 0, len / 2 - 0.3]) s.tube([[x, -0.75, 0.02], [x, -0.4, 0.2], [x, -0.05, 0.66]], () => 0.08, 4, t.corner === 'timber' ? 'timber' : 'trim')
  const post = (x: number, z: number): void => {
    if (t.corner === 'timber') s.box(x, 0.14, z, 0.08, 0.84, 0.08, 'timber')
    else s.lathe(x, 0.14, z, [[0.07, 0], [0.04, 0.12], [0.08, 0.36], [0.04, 0.66], [0.07, 0.84]], 6, 'trim', { round: true })
  }
  const n = Math.round(len / 0.36)
  for (let i = 0; i <= n; i++) post(-len / 2 + 0.06 + ((len - 0.12) * i) / n, 0.84)
  for (const e of [-1, 1]) {
    post(e * (len / 2 - 0.06), 0.45)
    s.box(e * (len / 2 - 0.06), 0.98, 0.42, 0.14, 0.09, 0.88, 'timber')
  }
  s.box(0, 0.98, 0.84, len, 0.09, 0.14, 'timber', { bottom: true })
}

/** Counter, wares, awning and hanging sign across a shop's open front. */
function shopFront({ s, rnd }: Hand, len: number): void {
  const x0 = -len / 2 + 0.7
  const x1 = len / 2 - 2.25
  const cx = (x0 + x1) / 2
  const w = x1 - x0
  s.box(cx, 0.78, 0.2, w, 0.1, 0.66, 'timber', { bottom: true })
  for (const x of [x0 + 0.15, x1 - 0.15]) s.tube([[x, 0.35, 0.02], [x, 0.78, 0.42]], () => 0.045, 4, 'timber')
  for (let x = x0 + 0.3; x < x1 - 0.2; x += 0.36) {
    const r = 0.09 + rnd() * 0.07
    const h = 0.18 + rnd() * 0.24
    s.lathe(x, 0.88, 0.28 + (rnd() - 0.5) * 0.2, [[r * 0.6, 0], [r, h * 0.45], [r * 0.5, h * 0.85], [r * 0.7, h]], 7, rnd() < 0.5 ? 'polish' : rnd() < 0.5 ? 'metal' : 'timber', { round: true })
  }
  // Sagging cloth on two poles, its edge cut in tongues.
  const n = 8
  const out = 1.02
  const top = 2.72
  for (let i = 0; i < n; i++) {
    const a = x0 - 0.1 + ((w + 0.2) * i) / n
    const b = a + (w + 0.2) / n
    const sag = (z: number, k: number): number => top - z * 0.52 - Math.sin((z / out) * Math.PI) * 0.09 - k
    const mid = out * 0.5
    const dark = i % 2 === 0 ? 1 : 0.68
    s.face([[a, sag(mid, 0), mid], [b, sag(mid, 0), mid], [b, top, 0], [a, top, 0]], 'cloth', { shade: dark })
    s.face([[a, sag(out, 0), out], [b, sag(out, 0), out], [b, sag(mid, 0), mid], [a, sag(mid, 0), mid]], 'cloth', { shade: dark, sway: [0.03, 0.03, 0, 0] })
    s.face([[a, sag(mid, 0.02), mid], [a, top - 0.02, 0], [b, top - 0.02, 0], [b, sag(mid, 0.02), mid]], 'cloth', { shade: dark * 0.5 })
    s.face([[a, sag(out, 0.02), out], [a, sag(mid, 0.02), mid], [b, sag(mid, 0.02), mid], [b, sag(out, 0.02), out]], 'cloth', { shade: dark * 0.5, sway: [0.03, 0, 0, 0.03] })
    const lip = sag(out, 0)
    s.face([[a, lip - 0.2, out + 0.01], [(a + b) / 2, lip - 0.3, out + 0.01], [b, lip - 0.2, out + 0.01], [b, lip, out], [a, lip, out]], 'cloth', { shade: dark * 0.95, sway: [0.05, 0.06, 0.05, 0.03, 0.03] })
  }
  for (const x of [x0, x1]) s.tube([[x, 1.55, 0.02], [x, top - out * 0.52 - 0.04, out - 0.03]], () => 0.03, 4, 'metal')
  // Sign, over the door.
  const sx = len / 2 - 0.36
  s.tube([[sx, 2.72, 0], [sx, 2.76, 0.86]], () => 0.03, 4, 'metal')
  s.box(sx, 1.98, 0.5, 0.07, 0.66, 0.62, 'timber', { bottom: true })
  s.at(sx, 2.3, 0.5, QUARTER, () => s.lathe(0, 0, 0.03, [[0.2, 0], [0.2, 0.03]], 10, 'metal'), 0, 0)
  for (const z of [0.28, 0.72]) s.tube([[sx, 2.62, z], [sx, 2.76, z]], () => 0.014, 3, 'metal')
}

// ---------- the bigger public pieces ----------

export function column({ s, t, faction, fine }: Hand, x: number, y: number, z: number, h: number, r: number): void {
  if (t.corner === 'timber' && faction === 'flame') {
    s.lathe(x, y, z, [[r * 1.5, 0], [r * 1.5, 0.3], [r, 0.42], [r * 0.92, h - 0.4], [r * 1.5, h - 0.12], [r * 1.5, h]], 6, 'masonry')
    if (fine) for (const k of [0.3, 0.72]) s.lathe(x, y + h * k, z, [[r * 1.1, 0], [r * 1.1, 0.16]], 6, 'metal', { cap: false })
    return
  }
  s.lathe(x, y, z, [[r * 1.45, 0], [r * 1.45, 0.2], [r * 1.2, 0.3], [r, 0.42], [r * 0.86, h - 0.5], [r * 1.1, h - 0.4], [r * 1.45, h - 0.18], [r * 1.45, h]], fine ? 12 : 6, faction === 'tide' ? 'polish' : 'trim', { round: true })
}

/** A long hall with a columned front: barracks, a guild's house, a council's. */
export function hall(hand: Hand): void {
  const { s, t, fine, faction } = hand
  const w = 14.6
  const d = 6.4
  s.at(0, 0, -0.9, 0, () => {
    const y = house(hand, { w, d, floors: 2, floor: 3.3, door: 'plain', chimney: true, over: 0.8, windows: 2.9 })
    if (fine) for (const x of [-4.4, 4.4]) s.at(x, y - 3.1, d / 2 + 0.04, 0, () => hanging(hand, 1.2, 2.6))
  })
  // Portico.
  s.box(0, 0, 3.4, 9, 0.42, 2.6, 'trim')
  s.box(0, 0, 4.75, 5, 0.21, 0.5, 'trim')
  for (const x of [-3.9, -1.9, 1.9, 3.9]) column(hand, x, 0.42, 4.1, 3.2, 0.26)
  s.box(0, 3.62, 3.3, 9, 0.42, 2.4, 'trim', { bottom: true })
  s.at(0, 4.04, 3.2, 0, () => {
    s.roof(0, 8.8, 2.4, 1, { line: t.roofLine, over: 0.35, gable: t.gable ? 'render' : undefined, lift: t.lift * 0.5, fine })
  })
  if (fine) {
    s.lathe(0, 3.62, 4.52, [[0.36, 0], [0.36, 0.06]], 12, 'metal')
    if (faction === 'flame' || faction === 'stone') for (const x of [-2.9, 2.9]) s.box(x, 0.42, 4.2, 0.4, 0.7, 0.4, 'metal', { top: 'ember', taper: 1.3 })
  }
}

/** A cloth hanging from a rod on a wall that looks along +z. */
export function hanging({ s, faction }: Hand, w: number, h: number): void {
  s.tube([[-w / 2 - 0.12, h, 0.14], [w / 2 + 0.12, h, 0.14]], () => 0.035, 5, 'metal')
  banner(s, w, h, 0.14, 0.02, faction)
}

/** A long cloth from its top edge down, cut to a point, both sides. */
export function banner(s: Shape, w: number, h: number, z: number, sway: number, faction: FactionId): void {
  const rows = 5
  const a = w / 2
  for (let i = 0; i < rows; i++) {
    const k0 = i / rows
    const k1 = (i + 1) / rows
    const y0 = h * (1 - k0)
    const y1 = h * (1 - k1)
    const f0 = Math.sin(k0 * 5) * 0.05
    const f1 = Math.sin(k1 * 5) * 0.05
    const sw = [sway * k1 * k1, sway * k1 * k1, sway * k0 * k0, sway * k0 * k0]
    const low: V3[] = [[-a, y1 + (i === rows - 1 ? 0.3 : 0), z + f1], [a, y1 + (i === rows - 1 ? 0.3 : 0), z + f1]]
    const quad: V3[] = [low[0], low[1], [a, y0, z + f0], [-a, y0, z + f0]]
    s.face(quad, 'cloth', { sway: sw })
    s.face([quad[1], quad[0], quad[3], quad[2]], 'cloth', { sway: sw, shade: 0.8 })
    if (i === rows - 1) {
      const tip: V3 = [0, 0, z + f1]
      s.face([low[0], tip, low[1]], 'cloth', { sway: [sw[0], sway, sw[0]] })
      s.face([low[1], tip, low[0]], 'cloth', { sway: [sw[0], sway, sw[0]], shade: 0.8 })
    }
  }
  // The faction's mark, sewn on in a ring: a cut stone, a flame, three gusts, a drop.
  const r = w * 0.3
  const mark: readonly (readonly (readonly [number, number])[])[] =
    faction === 'stone' ? [[[-0.32, -0.5], [0.32, -0.5], [0.58, 0], [0.32, 0.5], [-0.32, 0.5], [-0.58, 0]]]
      : faction === 'flame' ? [[[0, -0.62], [0.42, -0.3], [0.4, 0.06], [0, 0.72], [-0.12, 0.3], [-0.42, 0.02], [-0.4, -0.34]]]
        : faction === 'gale' ? [0.34, 0, -0.34].map((y) => [[-0.55, y - 0.09], [0.35, y - 0.09], [0.6, y + 0.1], [-0.3, y + 0.1]] as const)
          : [[[0, -0.6], [0.36, -0.44], [0.46, -0.12], [0, 0.68], [-0.46, -0.12], [-0.36, -0.44]]]
  for (const yaw of [0, Math.PI]) {
    s.at(0, h * 0.6, z, yaw, () => {
      const n = 14
      const on = (i: number, q: number): V3 => [Math.sin((i / n) * Math.PI * 2) * q, Math.cos((i / n) * Math.PI * 2) * q, 0.07]
      const o = { sway: Array.from({ length: 7 }, () => sway * 0.16) }
      for (let i = 0; i < n; i++) s.face([on(i + 1, r), on(i, r), on(i, r * 1.22), on(i + 1, r * 1.22)].reverse(), 'polish', o)
      for (const m of mark) s.face(m.map(([x, y]): V3 => [x * r, y * r, 0.07]), 'polish', o)
    })
  }
}

export function stand(hand: Hand): void {
  const { s, t, fine } = hand
  s.box(0, 0, 0, 17, 0.5, 7, 'masonry')
  // Tiers of seats rising to the back.
  for (let i = 0; i < 4; i++) {
    const z = 2.6 - i * 1.15
    for (const e of [-1, 1]) {
      s.box(e * 5.2, 0.5, (z - 3.4) / 2 - 0.02, 6.4, 0.46 * (i + 1), z + 3.4, i % 2 ? 'masonry' : 'trim', { shade: 0.86 + i * 0.05 })
      if (fine) s.box(e * 5.2, 0.5 + 0.46 * (i + 1), z - 0.3, 6.1, 0.07, 0.5, 'timber')
    }
    s.box(0, 0.5, (z - 3.4) / 2, 3.6, 0.52 * (i + 1), z + 3.4, 'trim')
  }
  // The seat of honour.
  s.box(0, 2.5, -1.9, 1.5, 0.55, 1, 'polish')
  s.box(0, 3.05, -2.3, 1.7, 1.7, 0.3, 'polish', { taper: [0.72, 0.8] })
  for (const x of [-8, -2.6, 2.6, 8]) {
    column(hand, x, 0.5, -3, 5.6, 0.24)
    if (Math.abs(x) < 5) column(hand, x, 0.5, 2.9, 5.6, 0.2)
  }
  s.box(0, 6.05, 0, 5.8, 0.3, 6.6, 'timber', { bottom: true })
  s.at(0, 6.3, 0, 0, () => s.roof(0, 5.6, 5.8, 2.1, { line: t.roofLine, over: 0.55, gable: t.gable ? 'render' : undefined, lift: t.lift, fine }))
  // Cloth stretched over the wings.
  for (const e of [-1, 1]) {
    s.box(e * 5.6, 6.05, -3, 5, 0.2, 0.24, 'timber', { bottom: true })
    const n = 4
    for (let i = 0; i < n; i++) {
      const x0 = e * 5.6 - 2.6 + (5.2 * i) / n
      const x1 = x0 + 5.2 / n
      const quad: V3[] = [[x0, 5.0, 1.6], [x1, 5.0, 1.6], [x1, 6.1, -3], [x0, 6.1, -3]]
      s.face(quad, 'cloth', { shade: i % 2 ? 0.7 : 1, sway: [0.08, 0.08, 0, 0] })
      s.face([quad[1], quad[0], quad[3], quad[2]], 'cloth', { shade: 0.5, sway: [0.08, 0.08, 0, 0] })
    }
    for (const x of [3.1, 8.1]) s.tube([[e * x, 0.5, 1.7], [e * x, 5.05, 1.6]], () => 0.06, 5, 'timber')
    if (fine) s.at(e * 1.95, 3.5, 3.12, 0, () => hanging(hand, 0.9, 2.3))
  }
}

export function pavilion(hand: Hand): void {
  const { s, t, fine } = hand
  s.box(0, 0, 0, 6.6, 0.2, 6.6, 'trim')
  for (const x of [-2.8, 2.8]) for (const z of [-2.8, 2.8]) column(hand, x, 0.2, z, 3.4, 0.19)
  for (const e of [-1, 1]) {
    s.box(0, 3.6, e * 2.8, 6.2, 0.32, 0.3, 'timber', { bottom: true })
    s.box(e * 2.8, 3.6, 0, 0.3, 0.32, 5.3, 'timber', { bottom: true })
    if (fine) for (const q of [-1, 1]) {
      s.tube([[e * 2.8, 2.75, q * 2.7], [e * 2.4, 3.2, q * 2.8], [e * 1.8, 3.62, q * 2.8]], () => 0.07, 4, 'timber')
      s.tube([[e * 2.7, 2.75, q * 2.8], [e * 2.8, 3.2, q * 2.4], [e * 2.8, 3.62, q * 1.8]], () => 0.07, 4, 'timber')
    }
  }
  s.roof(3.92, 5.9, 5.9, 2.6, { line: t.roofLine, over: 0.95, lift: t.lift, fine })
  if (fine) {
    finial(hand, 0, 6.5, 0)
    s.lathe(0, 2.7, 0, [[0.02, 0], [0.24, 0.08], [0.2, 0.5], [0.06, 0.62]], 6, 'lamp')
    s.tube([[0, 3.3, 0], [0, 3.95, 0]], () => 0.02, 4, 'metal')
  }
}

/** The way into a quarter: 7.6 m between the piers. */
export function arch(hand: Hand): void {
  const { s, t, fine, faction } = hand
  const h = 5
  for (const e of [-1, 1]) {
    s.box(e * 4.8, 0, 0, 2, 0.7, 2.4, 'masonry', { taper: 0.94 })
    s.box(e * 4.8, 0.7, 0, 1.7, h - 0.7, 2, 'masonry', { taper: 0.94 })
    s.box(e * 4.8, h, 0, 1.9, 0.3, 2.2, 'trim', { bottom: true })
    if (fine) {
      for (const q of [-1, 1]) s.at(e * 4.8, 2, q * 1.02, q > 0 ? 0 : Math.PI, () => hanging(hand, 0.95, 2.5))
      s.lathe(e * 4.8, h + 0.3, 0.72, [[0.2, 0], [0.32, 0.3], [0.3, 0.42]], 8, 'metal', { cap: 'ember' })
    }
  }
  // Wedge stones over the opening.
  const n = fine ? 13 : 7
  const R = 4.3
  const flat = 0.62
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI * (1 - i / n)
    const a1 = Math.PI * (1 - (i + 1) / n)
    const at = (a: number, r: number): [number, number] => [Math.cos(a) * r, h + 0.2 + Math.sin(a) * r * flat]
    const ri = R - 0.45
    const ro = R + 0.35 + (fine && i === (n - 1) / 2 ? 0.25 : 0)
    const [ax, ay] = at(a0, ri), [bx, by] = at(a1, ri), [cx, cy] = at(a1, ro), [dx, dy] = at(a0, ro)
    const z = 0.85 + (i % 2 ? 0.04 : 0)
    const k = { shade: i % 2 ? 0.94 : 1.04 }
    s.face([[ax, ay, z], [bx, by, z], [cx, cy, z], [dx, dy, z]], 'trim', k)
    s.face([[bx, by, -z], [ax, ay, -z], [dx, dy, -z], [cx, cy, -z]], 'trim', k)
    s.face([[ax, ay, -z], [bx, by, -z], [bx, by, z], [ax, ay, z]], 'trim', { shade: 0.6 })
    s.face([[dx, dy, z], [cx, cy, z], [cx, cy, -z], [dx, dy, -z]], 'trim', k)
  }
  const top = h + 0.2 + (R + 0.35) * flat
  s.box(0, top - 0.12, 0, 6.4, 0.5, 1.5, 'trim', { bottom: true })
  s.at(0, top + 0.38, 0, 0, () => s.roof(0, 6.2, 1.4, 1.3, { line: t.roofLine, over: 0.5, gable: t.gable ? 'render' : undefined, lift: t.lift * 0.8, fine }))
  if (fine && faction !== 'gale') s.at(0, h + 1.45, 0.86, 0, () => s.lathe(0, 0, 0, [[0.5, 0], [0.42, 0.1]], 12, 'metal'), QUARTER)
}

export function colonnade(hand: Hand): void {
  const { s, t, fine } = hand
  s.box(0, 0, 0, 11.6, 0.36, 2.8, 'trim')
  for (const x of [-5, -3, -1, 1, 3, 5]) column(hand, x, 0.36, 0.7, 3.5, 0.2)
  for (let i = -2; i <= 2; i++) {
    // The back wall, a niche between every two piers.
    s.box(i * 2.1, 0.36, -0.85, 1.6, 3.5, 0.36, 'render', { shade: 0.8 })
    s.box(i * 2.1 + 1.05, 0.36, -0.85, 0.5, 3.5, 0.5, 'masonry')
    if (fine) {
      s.lathe(i * 2.1, 0.36, -0.4, [[0.3, 0], [0.3, 0.12], [0.18, 0.2], [0.2, 0.7], [0.36, 1.0], [0.3, 1.06]], 9, 'polish', { round: true, cap: 'soil' })
      s.leaves(i * 2.1, 1.65, -0.35, 0.5, 0.5, 0.4, 10, 0.62, hand.rnd, 0.02)
    }
  }
  s.box(0, 3.86, 0, 11.3, 0.36, 2.2, 'trim', { bottom: true })
  s.at(0, 4.22, 0, 0, () => s.roof(0, 11, 2.2, 1.25, { line: t.roofLine, over: 0.36, gable: t.gable ? 'render' : undefined, lift: t.lift * 0.5, fine }))
}

/** What stands in the middle of the square: no figure, but the faction's own power set in stone. */
export function monument(hand: Hand): void {
  const { s, faction, fine } = hand
  const sides = fine ? 32 : 14
  s.lathe(0, 0, 0, [[7.2, 0], [7.2, 0.22], [6.6, 0.22], [6.6, 0.44], [6, 0.44], [6, 0.66], [3.9, 0.66]], sides, 'trim')
  s.lathe(0, 0.66, 0, [[3.6, 0], [3.6, 0.3], [3.2, 0.5], [3, 1.9], [3.3, 2.1], [3.3, 2.4]], 8, 'masonry', { cap: 'trim' })
  if (fine) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      s.at(Math.sin(a) * 2.88, 1.3, Math.cos(a) * 2.88, a, () => {
        s.box(0, 0, 0.06, 1.5, 1.1, 0.1, 'metal', { bottom: true })
        s.box(0, 0.12, 0.12, 1.1, 0.86, 0.06, 'polish', { taper: 0.9 })
      })
      s.lathe(Math.sin(a + 0.39) * 6.3, 0.44, Math.cos(a + 0.39) * 6.3, [[0.26, 0], [0.26, 0.1], [0.16, 0.18], [0.14, 0.62], [0.3, 0.86]], 8, 'trim', { round: true, cap: 'ember' })
    }
  }
  const y = 3.06
  if (faction === 'stone') {
    // Three leaning monoliths holding a fourth, light in the seams.
    for (let i = 0; i < 3; i++) {
      s.at(0, y, 0, (i / 3) * Math.PI * 2, () => {
        s.at(0, 0, 2.05, 0, () => {
          s.box(0, 0, 0, 1.9, 9.6, 1.1, 'rock', { taper: [0.55, 0.6] })
          if (fine) for (let k = 0; k < 4; k++) s.box(0, 1.5 + k * 1.8, 0.47 - k * 0.045, 0.34 - k * 0.04, 1.2, 0.14, 'lamp', { taper: 0.7 })
        }, -0.13)
      })
    }
    s.lathe(0, y, 0, [[1.1, 0], [0.8, 5], [1.05, 8.4], [1.5, 9.2], [1.5, 10], [0.5, 13.4], [0, 14]], 5, 'polish')
    s.lathe(0, y + 6.4, 0, [[1.16, 0], [1.16, 0.4]], 5, 'metal')
  } else if (faction === 'flame') {
    // Basalt columns climbing round a fire that is never let go out.
    const rnd = hand.rnd
    for (let i = 0; i < 19; i++) {
      const ring = i < 6 ? 1.15 : 2.15
      const a = i < 6 ? (i / 6) * Math.PI * 2 : ((i - 6) / 13) * Math.PI * 2
      const h = i < 6 ? 8.6 + (i % 3) * 0.8 : 1.6 + ((i - 6) / 12) * 6.2 + rnd() * 0.5
      s.lathe(Math.sin(a) * ring, y, Math.cos(a) * ring, [[0.62, 0], [0.56, h - 0.12], [0.46, h]], 6, 'polish', { turn: a })
    }
    s.lathe(0, y, 0, [[0.7, 0], [0.6, 9.8], [1.5, 10.8], [1.9, 11.8], [1.7, 11.9]], fine ? 12 : 8, 'metal', { cap: 'ember' })
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      s.tube([0, 0.3, 0.6, 0.85, 1].map((k): V3 => {
        const r = 1.75 - k * 1.3 + Math.sin(k * 3.1) * 0.5
        return [Math.sin(a + k * 1.7) * r, y + 11.7 + k * 3.9, Math.cos(a + k * 1.7) * r]
      }), (k) => 0.24 * (1 - k * 0.9), fine ? 7 : 4, 'metal')
    }
    s.lathe(0, y + 11.8, 0, [[1.05, 0], [1.15, 0.5], [0.6, 1.5], [0, 2.7]], 7, 'ember')
  } else if (faction === 'tide') {
    // Three waves winding up into one crest, a clear globe held in it.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      const n = fine ? 30 : 12
      s.tube(Array.from({ length: n + 1 }, (_, k): V3 => {
        const q = k / n
        const r = 2.1 - 1.35 * Math.sin(q * Math.PI * 0.62) + Math.max(0, q - 0.72) * 5.6
        return [Math.sin(a + q * 5.2) * r, y + q * 12.2, Math.cos(a + q * 5.2) * r]
      }), (q) => 0.72 * (1 - q * 0.86) + 0.05, fine ? 9 : 5, 'polish', { flat: 0.6 })
    }
    s.lathe(0, y, 0, [[1.2, 0], [0.55, 1.4], [0.4, 9]], 10, 'trim', { round: true })
    const R = 1.25
    s.lathe(0, y + 10, 0, Array.from({ length: 9 }, (_, k): [number, number] => [Math.sin((k / 8) * Math.PI) * R, R - Math.cos((k / 8) * Math.PI) * R]), fine ? 18 : 9, 'polish', { round: true })
    s.lathe(0, y + 11.1, 0, [[1.34, 0], [1.34, 0.18]], fine ? 18 : 9, 'metal', { cap: false })
  } else {
    // Four sails of pale stone turning about nothing.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2
      const n = fine ? 22 : 9
      s.tube(Array.from({ length: n + 1 }, (_, k): V3 => {
        const q = k / n
        const r = 2.1 * Math.cos(q * 1.35) + 0.15
        return [Math.sin(a + q * 2.4) * r, y + q * 13.6, Math.cos(a + q * 2.4) * r]
      }), (q) => 0.95 * Math.sin(Math.min(1, 0.35 + q * 1.1) * Math.PI * 0.94) + 0.05, fine ? 10 : 5, 'polish', { flat: 0.24 })
    }
    for (const [h, r] of [[4.4, 2.35], [8, 2], [11, 1.4]]) {
      s.tube(Array.from({ length: 25 }, (_, k): V3 => [Math.sin((k / 24) * Math.PI * 2) * r, y + h + Math.sin((k / 24) * Math.PI * 2 + h) * 0.3, Math.cos((k / 24) * Math.PI * 2) * r]), () => 0.07, 5, 'metal')
    }
  }
}

// ---------- which house is which ----------

export const HOUSES: Readonly<Record<'cottage' | 'townhouse' | 'towerhouse' | 'longhouse' | 'workshop' | 'atelier', (h: Hand) => void>> = {
  cottage: (h) => void house(h, { w: 7.7, d: 7.1, floors: 1, floor: 3, door: 'porch', chimney: true, dormer: true, vine: h.faction !== 'flame', shutters: true }),
  townhouse: (h) => void house(h, { w: h.t.corner === 'timber' ? 7.1 : 7.7, d: h.t.corner === 'timber' ? 6.7 : 7.3, floors: 2, jetty: h.t.corner === 'timber' ? 0.32 : 0, door: 'plain', balcony: true, chimney: true, vine: true }),
  towerhouse: (h) => void house(h, { w: 6.5, d: 6.7, floors: 3, floor: 2.85, door: 'porch', shutters: true, chimney: h.faction !== 'gale' }),
  longhouse: (h) => {
    // Two houses grown together: the long one, and a wing with its own roof.
    house(h, { w: 10.5, d: 6.1, floors: 2, door: 'plain', chimney: true, shutters: true, vine: true, windows: 2.2 })
    h.s.at(-3.2, 0, 1.2, 0, () => house(h, { w: 3.6, d: 5.9, floors: 2, floor: 2.6, door: 'none', over: 0.42, windows: 2 }))
  },
  workshop: (h) => void house(h, { w: 6.5, d: 6.8, floors: 1, floor: 3.2, shop: true, chimney: true, dormer: true, over: 0.65 }),
  atelier: (h) => void house(h, { w: 6.5, d: 6.8, floors: 2, floor: 3.1, shop: true, chimney: true, shutters: true, over: 0.65 }),
}
