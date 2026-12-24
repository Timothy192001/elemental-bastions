// One bay of wall, 8 m of it: x -4..4 along the wall, its inner face at z = 0 and the open country toward +z.
import { makeRng } from '../../core/index.ts'
import { getFortificationSpecs } from './specs.ts'
import { battlement, corbel, slit, type Make } from './masonry.ts'
import { FORT_PLAN } from './plan.ts'
import { Shape, type P2 } from './shape.ts'

const X = FORT_PLAN.bay / 2

/** A sharpened log standing in the ground. */
export function stake(s: Shape, x: number, z: number, r: number, h: number, leanX: number, leanZ: number, tone: number, sides: number): void {
  s.at(x, 0, z, r * 40, () => {
    s.use('log', tone)
    s.turned([[r, -0.1], [r * 0.97, h * 0.5], [r * 0.9, h - r * 2.6]], sides, 0, 0, { round: true })
    // Fresh wood shows where the axe cut the point.
    s.use('log', [tone * 1.45, tone * 1.3, tone * 1.1])
    s.turned([[r * 0.9, h - r * 2.6], [r * 0.16, h]], sides, 0, 0, { round: false, capTop: true })
  }, leanZ, leanX)
}

function palisadeBay(m: Make, variant: number): Shape {
  const s = new Shape()
  const specs = getFortificationSpecs(1, m.faction)
  const rnd = makeRng(71 + variant * 17)
  const t = specs.wall.thickness
  const top = specs.wall.walk + specs.wall.parapet
  const zf = t - 0.28

  // Drystone footing, both sides of the stakes, with loose boulders along its foot.
  s.use('fieldstone')
  s.drawn([[t + 0.35, -0.1], [t + 0.16, 0.62], [t - 0.04, 0.8]], -X, X)
  s.drawn([[zf - 0.2, 0.74], [zf - 0.42, 0.6], [zf - 0.5, -0.1]], -X, X)
  for (let i = 0; i < (m.fine ? 9 : 5); i++) {
    const r = 0.16 + rnd() * 0.2
    s.use('fieldstone', 0.8 + rnd() * 0.4)
    s.at(-X + rnd() * X * 2, r * 0.3, t + 0.3 + rnd() * 0.25, rnd() * 6, () => s.turned([[r * 0.5, -r], [r, -r * 0.4], [r * 0.95, r * 0.2], [r * 0.5, r * 0.75], [0, r * 0.9]], 6, 0, 0, { round: false }), rnd() * 0.5, rnd() * 0.5)
  }

  const n = 24
  const pitch = (X * 2) / n
  for (let i = 0; i < n; i++) {
    const r = pitch * (0.52 + rnd() * 0.06)
    stake(s, -X + (i + 0.5) * pitch, zf + (rnd() - 0.5) * 0.06, r, top + (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.04, 0.8 + rnd() * 0.4, m.fine ? 8 : 6)
  }
  // Rails bound on behind and before, and the fighting step on its posts.
  s.use('log', 0.9)
  const back = zf - 0.24
  for (const y of [1.15, top - 0.95]) s.pole([-X - 0.05, y, back], [X + 0.05, y + (rnd() - 0.5) * 0.06, back], 0.085, 0.085, 6, false)
  s.pole([-X, top - 0.95, zf + 0.25], [X, top - 0.95, zf + 0.25], 0.07, 0.07, 6, false)
  s.use('iron', m.faction === 'flame' ? 0.8 : [2.6, 2.1, 1.4])
  for (const x of [-3, -1, 1, 3]) {
    // Lashings: rope, or iron straps in Flame's forges.
    s.box(x, top - 1.08, zf, 0.13, 0.26, 0.7)
    s.box(x, 1.02, zf - 0.1, 0.13, 0.26, 0.42)
  }
  const walk = specs.wall.walk
  s.use('plank')
  s.box(0, walk - 0.09, back / 2 - 0.02, X * 2, 0.09, back + 0.02)
  s.use('log', 0.85)
  for (const x of [-3.2, 0, 3.2]) {
    s.pole([x, -0.1, 0.16], [x, walk - 0.1, 0.16], 0.1, 0.09, 6, false)
    s.pole([x, walk - 0.18, 0.08], [x, walk - 0.18, back], 0.08, 0.08, 6)
    if (m.fine) s.pole([x, walk - 0.95, 0.16], [x, walk - 0.2, back - 0.1], 0.06, 0.06, 5, false)
  }
  if (variant === 1) {
    s.use('plank')
    s.box(1.7, 0.95, zf + 0.26, 1.5, 0.22, 0.06)
    s.box(1.6, 1.4, zf + 0.26, 1.7, 0.22, 0.06)
  }
  if (variant === 2) for (const x of [-2.4, -0.6, 1.6]) {
    s.use('log', 0.8)
    s.pole([x, 0.1, t + 0.1], [x + 0.2, 1.25, t + 1.1], 0.09, 0.03, 6)
  }
  return s
}

/** The outside of a wall from its foot to the underside of its battlement. */
function outerFace(s: Shape, m: Make, foot: number, face: number, y0: number, y1: number): void {
  const slope = y0 + (y1 - y0) * 0.36
  s.use('ashlar', 0.9)
  s.drawn([[foot + 0.18, y0 - 0.1], [foot + 0.18, y0 + 0.5], [foot, y0 + 0.62]], -X, X)
  s.use('masonry')
  s.drawn([[foot, y0 + 0.6], [face + (foot - face) * 0.36, y0 + 1.5], [face, slope]], -X, X)
  s.use('ashlar')
  s.drawn([[face, slope], [face + 0.14, slope + 0.06], [face + 0.14, slope + 0.26], [face, slope + 0.36]], -X, X)
  s.use('masonry')
  s.drawn([[face, slope + 0.34], [face, y1]], -X, X, [1, m.tier >= 3 ? 0.72 : 0.9])
}

/** Overhanging gallery on corbels, or a plain cornice at tier 2. Returns how far the battlement then stands out. */
function gallery(s: Shape, m: Make, face: number, y: number): number {
  const reach = m.tier >= 3 ? 0.55 : 0.16
  if (m.tier >= 3) {
    const n = 8
    for (let i = 0; i < n; i++) corbel(s, -X + ((i + 0.5) * X * 2) / n, y - 0.24, face, reach, 0.36, m.fine)
  }
  s.use('ashlar')
  s.drawn([[face - 0.02, y - 0.24], [face + reach, y - 0.24], [face + reach, y]], -X, X)
  return face + reach
}

function drains(s: Shape, y: number, face: number, xs: readonly number[]): void {
  for (const x of xs) {
    s.use('ashlar', 0.85)
    s.box(x, y, face + 0.3, 0.3, 0.24, 0.9, 0.04)
  }
}

/** The city side: broad piers with a round-headed recess between them, so a tall wall is no blank sheet. */
function innerFace(s: Shape, m: Make, walk: number): void {
  s.use('masonry')
  s.drawn([[0.35, walk], [0.35, 0]], -X, X, [0.8, 1])
  s.use('ashlar', 0.9)
  s.drawn([[0.35, 0.7], [0.12, 0.62], [0.12, -0.1]], -X, X)
  s.use('ashlar')
  s.drawn([[0.35, walk], [0, walk], [0, walk - 0.3], [0.35, walk - 0.5]], -X, X)
  const piers = m.tier >= 4 ? [-X, X] : [0]
  for (const x of piers) {
    // A pier on a joint is half of one: its other half stands in the next bay.
    const w = x === 0 ? 1.1 : 0.8
    const at = x === 0 ? 0 : x - (Math.sign(x) * w) / 2
    s.use('masonry')
    s.box(at, 0, 0.21, w, walk - 0.4, 0.38)
    s.use('ashlar')
    s.box(at, 0, 0.18, w + (x === 0 ? 0.2 : 0), 0.7, 0.34)
  }
  if (m.tier >= 4) for (let y = 4.2; y < walk - 2; y += 4.4) {
    s.use('ashlar')
    s.drawn([[0.35, y + 0.3], [0.2, y + 0.22], [0.2, y], [0.35, y - 0.12]], -X + 0.8, X - 0.8)
    for (const x of [-1.6, 1.6]) s.at(x, y + 1, 0.35, Math.PI, () => slit(s, 0, 0, 0, 1.3, false))
  }
}

function curtainBay(m: Make, variant: number): Shape {
  const s = new Shape()
  const { wall, style } = getFortificationSpecs(m.tier, m.faction)
  const face = wall.thickness - (m.tier >= 3 ? 0.55 : 0.16)
  outerFace(s, m, wall.thickness + wall.batter, face, 0, wall.walk)
  const edge = gallery(s, m, face, wall.walk)
  s.use('deck')
  s.drawn([[edge, wall.walk], [0, wall.walk]], -X, X)
  battlement(s, m, style.merlon, -X, X, wall.walk, edge, wall.parapet, 5)
  innerFace(s, m, wall.walk)
  // A low kerb keeps defenders from stepping back into the yard.
  s.use('ashlar')
  s.box(0, wall.walk, 0.16, X * 2, 0.32, 0.3)
  const sill = wall.walk * 0.56
  if (variant === 0) for (const x of [-2, 2]) slit(s, x, sill, face, 1.3, m.fine)
  if (variant === 1) {
    slit(s, 0, sill, face, 1.3, m.fine)
    drains(s, wall.walk - 1.5, face, [-2.8, 2.8])
  }
  if (variant === 2) buttress(s, m, 0, wall.walk * 0.74, face, wall.batter + 0.9)
  return s
}

function buttress(s: Shape, m: Make, x: number, h: number, face: number, reach: number): void {
  const b = m.fine ? 0.07 : 0
  s.use('masonry')
  s.box(x, 0, face + reach / 2 - 0.1, 1.5, h * 0.62, reach + 0.2, b)
  s.box(x, h * 0.62, face + reach * 0.3 - 0.1, 1.25, h * 0.38, reach * 0.6 + 0.2, b)
  s.use('ashlar')
  s.box(x, h * 0.62, face + reach / 2 - 0.1, 1.66, 0.22, reach + 0.36, b)
  s.box(x, h, face + reach * 0.3 - 0.1, 1.42, 0.22, reach * 0.6 + 0.34, b)
}

function doubleBay(m: Make, variant: number): Shape {
  const s = new Shape()
  const { wall, style } = getFortificationSpecs(m.tier, m.faction)
  const low = wall.lowWalk
  const lowFace = wall.thickness - 0.55
  outerFace(s, m, wall.thickness + wall.batter, lowFace, 0, low)
  const lowEdge = gallery(s, m, lowFace, low)
  const upFace = wall.upperThickness - 0.55
  s.use('deck')
  s.drawn([[lowEdge, low], [upFace, low]], -X, X, [1, 0.6])
  battlement(s, m, style.merlon, -X, X, low, lowEdge, wall.parapet, 5)

  // The upper tier, set back behind the terrace.
  s.use('ashlar', 0.9)
  s.drawn([[upFace + 0.25, low], [upFace + 0.25, low + 0.6], [upFace, low + 0.8]], -X, X)
  s.use('masonry')
  s.drawn([[upFace, low + 0.75], [upFace, low + 2.2], [upFace, wall.walk]], -X, X, [0.75, 1, 0.72])
  const edge = gallery(s, m, upFace, wall.walk)
  s.use('deck')
  s.drawn([[edge, wall.walk], [0, wall.walk]], -X, X)
  battlement(s, m, style.merlon, -X, X, wall.walk, edge, wall.parapet, 5)
  innerFace(s, m, wall.walk)
  s.use('ashlar')
  s.box(0, wall.walk, 0.16, X * 2, 0.32, 0.3)

  const sill = low * 0.56
  if (variant !== 2) for (const x of [-2.7, 2.7]) slit(s, x, sill, lowFace, 1.5, m.fine)
  else buttress(s, m, 0, low * 0.78, lowFace, wall.batter + 1.1)
  const upSill = low + (wall.walk - low) * 0.44
  for (const x of [-2.7, 2.7]) slit(s, x, upSill, upFace, 1.5, m.fine)
  if (variant === 1) drains(s, low - 1.6, lowFace, [-1, 1])

  // The faction's own band under the lower battlement.
  if (m.faction === 'flame') {
    s.use('iron')
    s.drawn([[lowFace + 0.02, low * 0.8], [lowFace + 0.1, low * 0.8], [lowFace + 0.1, low * 0.8 + 0.34], [lowFace + 0.02, low * 0.8 + 0.34]], -X, X)
  } else if (m.faction === 'tide') {
    s.use('core', 0.8)
    const rnd = makeRng(variant * 7 + 5)
    for (let i = 0; i < (m.fine ? 12 : 6); i++) {
      // Icicles under the gallery.
      const x = -X + 0.3 + rnd() * (X * 2 - 0.6)
      const h = 0.4 + rnd() * 1.1
      s.pole([x, low - 0.24, lowEdge - 0.12], [x, low - 0.24 - h, lowEdge - 0.12], 0.09, 0.005, 5, false)
    }
  } else if (m.faction === 'gale') {
    // Wind slots right through the upper wall's crown.
    for (const x of [-1, 0, 1]) {
      s.use('ashlar', 0.07)
      const c: P2 = [x, wall.walk - 2.1]
      s.slab(Array.from({ length: 8 }, (_, i): P2 => [c[0] + Math.cos((i / 8) * 6.283) * 0.26, c[1] + Math.sin((i / 8) * 6.283) * 0.26]), upFace + 0.015, 0.02, { back: false, sides: false })
    }
  } else {
    s.use('ashlar')
    for (let i = 0; i < 4; i++) s.box(-3 + i * 2, low * 0.8, lowFace + 0.06, 1.2, 0.5, 0.24, m.fine ? 0.06 : 0)
  }
  return s
}

export function wallBay(m: Make, variant: number): Shape {
  if (m.tier === 1) return palisadeBay(m, variant)
  return m.tier <= 3 ? curtainBay(m, variant) : doubleBay(m, variant)
}
