// The Front War Gate: its house, its two leaves and, from tier 4, the portcullis. The frame is the front wall's:
// x along it, z = 0 its inner face, the road arriving from +z.
import { getFortificationSpecs } from './specs.ts'
import { gateTowerOffset } from './plan.ts'
import { archLine, battlement, corbel, door, flankOrnament, roofOver, slit, type Make } from './masonry.ts'
import { Shape, type P2 } from './shape.ts'
import { stoneTower } from './towers.ts'
import { stake } from './walls.ts'

/** Where the portcullis runs, as a share of the passage's depth. */
export const PORTCULLIS_AT = 0.66
/** Its teeth stay in sight under the crown when it is up. */
export const PORTCULLIS_REST = 0.35

function cresset(s: Shape, x: number, y: number, z: number, k: number): void {
  s.use('iron')
  s.pole([x, y - 0.7 * k, z - 0.1], [x, y, z + 0.6 * k], 0.05 * k, 0.05 * k, 5)
  s.pole([x, y + 0.02, z - 0.1], [x, y + 0.02, z + 0.6 * k], 0.04 * k, 0.04 * k, 5)
  s.turned([[0.1 * k, y], [0.34 * k, y + 0.26 * k], [0.4 * k, y + 0.44 * k], [0.34 * k, y + 0.44 * k], [0.3 * k, y + 0.36 * k]], 8, x, z + 0.6 * k)
  s.use('core', 2.4)
  s.turned([[0.33 * k, y + 0.34 * k], [0.24 * k, y + 0.5 * k], [0.08 * k, y + 0.62 * k], [0, y + 0.64 * k]], 7, x, z + 0.6 * k, { round: false })
}

function timberGate(m: Make): Shape {
  const s = new Shape()
  const { gate, style } = getFortificationSpecs(1, m.faction)
  const px = gate.half - gate.towerHalf
  const n = m.fine ? 9 : 7
  for (const side of [-1, 1]) {
    s.use('fieldstone')
    s.turned([[1.02, -0.1], [0.92, 0.7], [0.72, 0.95]], 9, side * px, gate.depth / 2, { capTop: true, round: false })
    // A cluster of four trunks a side.
    for (const [dx, dz, h] of [[-0.36, -0.42, 0.2], [0.36, -0.42, 0.5], [-0.36, 0.42, 0.35], [0.36, 0.42, 0.9]] as const) {
      s.at(side * (px + dx), 0, gate.depth / 2 + dz, 0, () => stake(s, 0, 0, 0.31, gate.height + 1.2 + h, 0, 0, 0.8 + h * 0.3, n))
    }
    s.use('iron')
    for (const y of [1.5, 3.9, gate.height - 0.1]) s.box(side * px, y, gate.depth / 2, 1.5, 0.16, 1.62, 0.03)
    // Close the gap to the palisade.
    for (let i = 0; i < 2; i++) stake(s, side * (gate.half + 0.05 - i * 0.3), 1.15, 0.18, 3.5 + i * 0.2, 0, 0, 0.9, 6)
    cresset(s, side * px, 3.1, gate.depth / 2 + 0.85, 0.9)
  }
  const z = gate.depth / 2
  s.use('log', 0.9)
  for (const [y, dz] of [[gate.spring + 0.22, -0.3], [gate.spring + 0.22, 0.3], [gate.spring + 0.62, 0]] as const) s.pole([-px - 0.9, y, z + dz], [px + 0.9, y, z + dz], 0.22, 0.2, n)
  // A boarded walk over the gate, breast boards, and a small roof.
  const deck = gate.spring + 0.86
  s.use('plank')
  s.box(0, deck, z, px * 2 - 0.4, 0.1, 1.9)
  for (const k of [-1, 1]) {
    s.box(0, deck + 0.1, z + k * 0.92, px * 2 - 1, 0.85, 0.07)
    s.use('log', 0.9)
    s.pole([-px + 0.3, deck + 1, z + k * 0.92], [px - 0.3, deck + 1, z + k * 0.92], 0.08, 0.08, 6)
    s.use('plank')
  }
  s.use('log')
  for (const x of [-1.5, 1.5]) for (const k of [-1, 1]) s.pole([x, deck, z + k * 0.85], [x, deck + 2.6, z + k * 0.85], 0.1, 0.09, 6)
  s.at(0, 0, z, 0, () => roofOver(s, style.roof, 2.1, deck + 2.6, 1.9, 4))
  s.use('deck')
  s.box(0, -0.06, z, gate.open * 2 + 0.2, 0.09, gate.depth + 2)
  return s
}

/** A wall face with the arch left open; `z` is its plane and `sign` the way it looks. */
function archFace(s: Shape, line: readonly P2[], half: number, open: number, height: number, z: number, sign: 1 | -1): void {
  const quad = (a: P2, b: P2, c: P2, d: P2): void => {
    const pts = [a, b, c, d].map(([x, y]) => [x, y, z] as const)
    s.face(sign > 0 ? pts : pts.reverse())
  }
  const foot = 1.6
  for (const k of [-1, 1]) {
    const [x0, x1] = k < 0 ? [-half, -open] : [open, half]
    quad([x0, 0], [x1, 0], [x1, foot], [x0, foot])
    quad([x0, foot], [x1, foot], [x1, height], [x0, height])
  }
  for (let i = 0; i < line.length - 1; i++) quad(line[i], line[i + 1], [line[i + 1][0], height], [line[i][0], height])
}

/** Dressed stones round the arch, standing proud of the face at `z`. */
function voussoirs(s: Shape, m: Make, line: readonly P2[], open: number, spring: number, z: number, sign: 1 | -1): void {
  const b = m.fine ? 0.05 : 0
  const w = 0.34 + m.tier * 0.07
  s.use('ashlar')
  const blocks = Math.max(3, Math.round(spring / 0.75))
  for (let i = 0; i < blocks; i++) for (const k of [-1, 1]) {
    const wide = i % 2 ? w : w * 1.45
    s.box(k * (open + wide / 2 - 0.04), (i * spring) / blocks, z, wide, spring / blocks - 0.03, 0.4, b)
  }
  // Even steps along the curve.
  const lens = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]))
  const total = lens.reduce((a, v) => a + v, 0)
  const point = (d: number): { p: P2; n: P2 } => {
    let i = 0
    let left = d
    while (i < lens.length - 1 && left > lens[i]) left -= lens[i++]
    const [a, c] = [line[i], line[i + 1]]
    const t = Math.min(1, left / lens[i])
    return { p: [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t], n: [-(c[1] - a[1]) / lens[i], (c[0] - a[0]) / lens[i]] }
  }
  let n = Math.max(5, Math.round(total / 0.72))
  if (n % 2 === 0) n++
  for (let i = 0; i < n; i++) {
    const a = point((i / n) * total + 0.015)
    const c = point(((i + 1) / n) * total - 0.015)
    const key = i === (n - 1) / 2
    const r = key ? w * 1.7 : w * 1.15
    const up = (q: { p: P2; n: P2 }): P2 => [q.p[0] + q.n[0] * r, q.p[1] + q.n[1] * r]
    const deep = key ? 0.62 : 0.4
    s.slab([a.p, c.p, up(c), up(a)], z + (sign > 0 ? deep / 2 : 0.2), deep / 2 + 0.2)
  }
}

/** The whole gatehouse but for what moves. */
export function gatehouseShape(m: Make): Shape {
  if (m.tier === 1) return timberGate(m)
  const s = new Shape()
  const specs = getFortificationSpecs(m.tier, m.faction)
  const { gate: g, style, wall } = specs
  const gx = g.half - g.towerHalf
  const gz = gateTowerOffset(specs)
  const line = archLine(style.arch, g.open, g.spring, g.crown, m.fine)
  const H = g.height
  const reach = m.tier >= 3 ? 0.7 : 0.4

  s.use('masonry')
  archFace(s, line, gx, g.open, H - 0.24, g.depth, 1)
  archFace(s, line, g.half, g.open, H, 0, -1)
  // Outside of the shoulders, seen over the walls beside them.
  for (const k of [-1, 1]) {
    const x = k * g.half
    const pts = [[x, 0, gz], [x, 0, 0], [x, H, 0], [x, H, gz]] as const
    s.face(k > 0 ? pts : [...pts].reverse())
    const f = [[Math.min(x, k * gx), 0, gz], [Math.max(x, k * gx), 0, gz], [Math.max(x, k * gx), H, gz], [Math.min(x, k * gx), H, gz]] as const
    s.face(f)
  }
  // The passage: side walls, vault, ribs and paving.
  s.use('masonry', 0.82)
  for (const k of [-1, 1]) {
    const x = k * g.open
    const pts = [[x, 0, 0], [x, 0, g.depth], [x, g.spring, g.depth], [x, g.spring, 0]] as const
    s.face(k < 0 ? [...pts].reverse() : pts)
  }
  s.use('ashlar', 0.62)
  let run = 0
  for (let i = 0; i < line.length - 1; i++) {
    const [a, b] = [line[i], line[i + 1]]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    s.face([[a[0], a[1], g.depth], [a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], g.depth]], [[g.depth, run], [0, run], [0, run + len], [g.depth, run + len]])
    run += len
  }
  s.use('deck')
  s.box(0, -0.06, g.depth / 2 + 0.6, g.open * 2, 0.09, g.depth + 3.4)
  voussoirs(s, m, line, g.open, g.spring, g.depth, 1)
  voussoirs(s, m, line, g.open, g.spring, 0, -1)
  s.use('ashlar', 0.9)
  for (const k of [-1, 1]) {
    s.box(k * ((g.open + g.half) / 2 + 0.55), 0, 0, g.half - g.open - 1.1, 0.75, 0.34, m.fine ? 0.05 : 0)
    const n = Math.floor(g.depth / 2.6)
    for (let i = 1; i <= n; i++) {
      // Guard slits in the passage walls.
      s.at(k * g.open, 0, (i * g.depth) / (n + 1), -k * Math.PI / 2, () => slit(s, 0, 1.4, 0, 1.2, false))
    }
  }

  // Overhanging battlement across the front, plain ones round the rest, and the roof terrace.
  const fx = gx - g.towerHalf * 0.6
  const n = Math.max(4, Math.round((fx * 2) / 1.05))
  for (let i = 0; i < n; i++) corbel(s, -fx + ((i + 0.5) * fx * 2) / n, H - 0.24, g.depth, reach, 0.38, m.fine)
  s.use('ashlar')
  s.drawn([[g.depth - 0.02, H - 0.24], [g.depth + reach, H - 0.24], [g.depth + reach, H]], -gx, gx)
  s.use('deck')
  s.drawn([[g.depth + reach, H], [gz, H]], -gx, gx)
  s.drawn([[gz, H], [0, H]], -g.half, g.half)
  battlement(s, m, style.merlon, -fx, fx, H, g.depth + reach, wall.parapet, Math.max(4, Math.round((fx * 2) / 1.6)))
  s.at(0, 0, 0, Math.PI, () => battlement(s, m, style.merlon, -g.half, g.half, H, 0, wall.parapet, Math.round((g.half * 2) / 1.6)))
  for (const k of [-1, 1]) {
    const long = gz - g.towerHalf * 0.6
    if (long > 1.2) s.at(k * g.half, 0, long / 2, (k * Math.PI) / 2, () => battlement(s, m, style.merlon, -long / 2, long / 2, H, 0, wall.parapet, Math.max(1, Math.round(long / 1.6))))
  }

  for (const k of [-1, 1]) s.at(k * gx, 0, gz, 0, () => {
    stoneTower(s, m, g.towerHalf, g.towerPlatform, { reach: 0.65, parapet: wall.parapet, roof: m.tier <= 3 })
    if (m.tier >= 4) flankOrnament(s, m, g.towerHalf, g.towerPlatform * 0.42, 9 + k)
    for (const y of [g.towerPlatform * 0.36, g.towerPlatform * 0.84]) if (m.tier === 2 || y > g.towerPlatform * 0.5) {
      slit(s, 0, y - 1.6, g.towerHalf, 1.5, m.fine)
    }
    s.at(0, 0, -g.towerHalf, Math.PI, () => door(s, 0, H, 0.02, 1, 2, m.fine))
    if (m.tier === 2) cresset(s, 0, 3.4, g.towerHalf + 0.25, 1)
    else for (const x of [-0.7, 0.7]) cresset(s, x * g.towerHalf * 0.55, 3.2 + m.tier * 0.3, g.towerHalf * (style.sides >= 12 ? 0.93 : 1) + 0.25, 1 + m.tier * 0.08)
  })
  for (const k of [-1, 1]) s.at(k * (g.open + g.half) / 2, 0, 0, Math.PI, () => door(s, 0, 0, 0.12, 1.3, 2.3, m.fine))

  // The winch room over the passage: the ropes of the portcullis run up into it.
  if (m.tier >= 3) {
    const half = g.open * 0.82
    const tall = m.tier === 5 ? 5.4 : m.tier === 4 ? 3.6 : 2.6
    s.at(0, H, Math.max(half + 0.9, g.depth * 0.46), 0, () => {
      s.footShade = false
      s.use('masonry')
      s.turned([[half, 0], [half, tall]], 4)
      s.use('ashlar')
      s.turned([[half, 0.0], [half + 0.12, 0.02], [half + 0.12, 0.4], [half, 0.5]], 4)
      s.turned([[half, tall - 0.4], [half + 0.24, tall - 0.2], [half + 0.24, tall]], 4)
      for (const k of [0, 0.5, 1, 1.5]) s.at(Math.sin(k * Math.PI) * half, 0, Math.cos(k * Math.PI) * half, k * Math.PI, () => {
        if (k === 1) door(s, 0, 0, 0.02, 1.1, 2, m.fine)
        else for (const x of m.tier === 5 ? [-half * 0.5, half * 0.5] : [0]) slit(s, x, tall * 0.34, 0, tall * 0.34, m.fine)
      })
      roofOver(s, style.roof, half * 1.28, tall, half * (style.roof === 'hip' ? 1.1 : 1.6), 4)
      if (m.tier === 5) for (const a of [0.25, 0.75, 1.25, 1.75]) {
        const r = half * Math.SQRT2
        s.at(Math.sin(a * Math.PI) * r, 0, Math.cos(a * Math.PI) * r, 0, () => {
          s.use('masonry')
          s.turned([[0.7, 0], [0.7, tall + 0.6]], 8, 0, 0, { capTop: true })
          roofOver(s, style.roof, 0.95, tall + 0.6, 1.9, 8)
        })
      }
      s.footShade = true
    })
  }
  return s
}

/** One leaf, hinged on x = 0 and reaching to +x (`side` -1) or -x (`side` 1); z = 0 is its outer face. */
export function gateLeaf(m: Make, side: -1 | 1): Shape {
  const s = new Shape()
  const { gate: g, style } = getFortificationSpecs(m.tier, m.faction)
  const lap = m.tier === 1 ? 0 : 0.16
  const thick = 0.18 + m.tier * 0.02
  const way = -side
  const line = archLine(style.arch, g.open + lap, g.spring, g.crown + lap, m.fine).filter(([x]) => x <= 0.001)
  const top = m.tier === 1 ? g.spring - 0.25 : g.crown + lap
  // The half arch, measured from the hinge.
  const outline: P2[] = m.tier === 1
    ? [[0, 0.08], [g.open - 0.02, 0.08], [g.open - 0.02, top], [0, top]]
    : [[-lap, 0.06], [g.open - 0.02, 0.06], [g.open - 0.02, top], ...line.filter(([x]) => x < -0.03).reverse().map(([x, y]): P2 => [x + g.open, y])]
  s.use('plank')
  s.slab(way > 0 ? outline : outline.map(([x, y]): P2 => [-x, y]).reverse(), 0, thick)
  const w = g.open - 0.1
  const strap = (y: number, h: number): void => {
    s.use('iron', 0.9)
    for (const z of [0.03, -thick - 0.03]) s.box((way * w) / 2, y, z, w, h, 0.07, m.fine ? 0.02 : 0)
    if (!m.fine) return
    s.use('iron', 1.3)
    for (let x = 0.25; x < w; x += 0.45) for (const z of [0.07, -thick - 0.07]) {
      s.at(way * x, y + h / 2, z, z > 0 ? 0 : Math.PI, () => s.turned([[0.055, 0], [0.04, 0.035], [0, 0.05]], 5, 0, 0, { round: false }), Math.PI / 2)
    }
  }
  if (m.tier === 1) {
    s.use('log')
    for (const y of [0.6, top - 0.6]) for (const z of [0.05, -thick - 0.05]) s.pole([way * 0.06, y, z], [way * (g.open - 0.1), y, z], 0.1, 0.09, 6)
    s.pole([way * 0.15, 0.7, 0.06], [way * (g.open - 0.25), top - 0.7, 0.06], 0.09, 0.09, 6)
    for (const x of [0.12, g.open - 0.16]) s.pole([way * x, 0.05, -thick / 2], [way * x, top + 0.05, -thick / 2], 0.14, 0.13, 7)
    s.use('iron')
    for (const y of [0.6, top - 0.6]) s.box(way * 0.35, y - 0.1, 0.13, 0.7, 0.2, 0.06)
    return s
  }
  const bands = m.tier === 2 ? 3 : m.tier === 3 ? 4 : 5
  for (let i = 0; i < bands; i++) strap(0.35 + (i * (g.spring - 0.55)) / (bands - 1), 0.17 + m.tier * 0.015)
  s.use('iron', 0.85)
  for (const x of [0.08, g.open - 0.1]) s.box(way * x, 0.06, -thick / 2, 0.16, g.spring - 0.1, thick + 0.14, 0.02)
  // A ring to pull it by.
  s.use('iron', 1.5)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    const b = ((i + 1) / 10) * Math.PI * 2
    const o = way * (g.open - 0.7)
    s.pole([o + Math.sin(a) * 0.2, 1.3 + Math.cos(a) * 0.2, -thick - 0.12], [o + Math.sin(b) * 0.2, 1.3 + Math.cos(b) * 0.2, -thick - 0.12], 0.028, 0.028, 5, false)
  }
  return s
}

/** The iron grille, its teeth on y = 0, z = 0 its middle. */
export function portcullisShape(m: Make): Shape {
  const s = new Shape()
  s.footShade = false
  const { gate: g } = getFortificationSpecs(m.tier, m.faction)
  const half = g.open + 0.12
  const top = g.crown + 0.7
  const n = Math.round((half * 2) / 0.62)
  const r = 0.065 + m.tier * 0.006
  for (let i = 0; i <= n; i++) {
    const x = -half + (i * half * 2) / n
    s.use('iron', 0.9 + (i % 3) * 0.08)
    s.box(x, 0.42, 0, r * 2, top - 0.42, r * 2, m.fine ? 0.02 : 0)
    s.at(x, 0, 0, 0, () => s.turned([[0.005, 0], [r * 1.5, 0.34], [r, 0.44]], 4))
  }
  const rows = Math.round((top - 0.8) / 0.85)
  for (let j = 0; j <= rows; j++) {
    const y = 0.7 + (j * (top - 0.8)) / rows
    s.use('iron')
    s.box(0, y, r * 1.5, half * 2, 0.13, 0.07)
    if (!m.fine) continue
    s.use('iron', 1.4)
    for (let i = 0; i <= n; i++) s.box(-half + (i * half * 2) / n, y + 0.02, r * 1.5 + 0.05, 0.09, 0.09, 0.05)
  }
  s.use('log', 0.7)
  s.box(0, top - 0.1, 0, half * 2, 0.4, 0.34, 0.03)
  // Chains up to the winch.
  s.use('iron', 1.1)
  for (const x of [-half * 0.6, half * 0.6]) for (let y = top + 0.3; y < top + g.crown; y += 0.34) s.box(x, y, 0, 0.13, 0.3, 0.06)
  return s
}
