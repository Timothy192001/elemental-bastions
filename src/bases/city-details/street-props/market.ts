// The market's own props: the stall under its striped canopy, and the pots and produce that stand round it.
import type { Paint, PropMesh, Vec, Vec2 } from './mesh-kit.ts'
import type { TileId } from './atlas.ts'
import type { ThemeConfig, ValanceShape } from './theme.ts'
import { amphora, clothStack, crate, finial, fruitTray, jar, lantern, lashing, paint, paints, priceBoard, sack, scales, scrollPile, spiceBasket, type Paints } from './goods.ts'

const MARKS: readonly TileId[] = ['mark0', 'mark1', 'mark2', 'mark3']

/** The canopy covers x -1.36..1.36 and z 1.2 (front) .. -0.92. */
const ROOF = { x: 1.36, front: 1.2, back: -0.92, stripes: 9 }
const POST = { x: 1.16, front: 0.82, back: -0.72, foot: 0.05 }

/** Height of a faction's canopy: u across (0..1), v from front to back. */
export function canopyHeight(t: ThemeConfig, u: number, v: number): number {
  const c = Math.abs(2 * u - 1)
  switch (t.canopy) {
    case 'lean': return 2.18 + 0.56 * v
    case 'gable': return 2.12 + 0.1 * v + 0.62 * Math.pow(1 - c, 1.15) + 0.13 * Math.pow(c, 5)
    case 'swept': return 2.16 + 0.62 * Math.pow(v, 1.5) + 0.17 * Math.pow(1 - v, 5) + 0.07 * Math.pow(c, 4)
    case 'wave': return 2.06 + 0.12 * v + 0.52 * Math.sin(Math.PI * (0.08 + 0.84 * v))
  }
}

const roofX = (u: number): number => (u * 2 - 1) * ROOF.x
const roofZ = (v: number): number => ROOF.front + (ROOF.back - ROOF.front) * v
const uAt = (x: number): number => (x / ROOF.x + 1) / 2
const vAt = (z: number): number => (z - ROOF.front) / (ROOF.back - ROOF.front)

/** One hem flap `w` wide and about `h` long, hanging below y = 0. */
function flapOutline(shape: ValanceShape, w: number, h: number): Vec2[] {
  const x = w / 2
  switch (shape) {
    case 'square': return [[-x, 0], [-x, -h * 0.86], [x, -h * 0.86], [x, 0]]
    case 'pointed': return [[-x, 0], [-x, -h * 0.45], [-x * 0.55, -h * 0.66], [0, -h * 1.15], [x * 0.55, -h * 0.66], [x, -h * 0.45], [x, 0]]
    case 'swallow': return [[-x, 0], [-x, -h * 1.1], [0, -h * 0.66], [x, -h * 1.1], [x, 0]]
    case 'scallop': {
      const o: Vec2[] = [[-x, 0]]
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * Math.PI
        o.push([-Math.cos(a) * x, -h * 0.4 - Math.sin(a) * h * 0.55])
      }
      return [...o, [x, 0]]
    }
  }
}

function canopy(g: PropMesh, t: ThemeConfig, p: Paints): void {
  const n = ROOF.stripes
  const sag = (u: number, v: number): number => -0.045 * Math.pow(Math.sin(Math.PI * 3 * u), 2) * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.1))
  const at = (u: number, v: number): Vec => [roofX(u), canopyHeight(t, u, v) + sag(u, v), roofZ(v)]
  for (let i = 0; i < n; i++) {
    const dye = i % 2 ? p.clothB : p.clothA
    g.sheet(g.far ? 1 : 2, g.far ? (t.canopy === 'lean' ? 1 : 3) : 7, at, dye, i / n, (i + 1) / n, (ROOF.x * 2) / n, ROOF.front - ROOF.back)
  }
  // the hem: a flap to every stripe in front, and down both sides
  const w = (ROOF.x * 2) / n
  const flap = (x: number, y: number, z: number, wide: number, tilt: number, dye: Paint, ry: number): void => {
    g.at(x, y, z, () => g.flutter(0, 1.9, () => {
      // cut along the slope of the edge it hangs from
      const line = flapOutline(t.valance, wide, 0.2).map(([a, b]): Vec2 => [a, b + a * tilt])
      g.board(line, 0, dye, { mid: [0, -0.06] })
      g.fine(() => {
        const edge: Vec[] = line.slice(1, -1).map(([a, b]) => [a, b, 0])
        g.tube(edge, 0.007, 3, dye === p.clothA ? p.trim : p.rope)
      })
    }), ry)
  }
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n
    const slope = (canopyHeight(t, (i + 1) / n, 0) - canopyHeight(t, i / n, 0)) / w
    flap(roofX(u), canopyHeight(t, u, 0) + sag(u, 0) + 0.004, ROOF.front + 0.004, w * 0.985, slope, i % 2 ? p.clothB : p.clothA, 0)
  }
  const m = 6
  const deep = (ROOF.front - ROOF.back) / m
  for (const s of [0, 1]) {
    for (let i = 0; i < m; i++) {
      const v = (i + 0.5) / m
      const rise = (canopyHeight(t, s, (i + 1) / m) - canopyHeight(t, s, i / m)) / deep
      flap(roofX(s) + (s ? 0.004 : -0.004), canopyHeight(t, s, v) + 0.004, roofZ(v), deep * 0.985, s ? rise : -rise, i % 2 ? p.clothB : p.clothA, s ? Math.PI / 2 : -Math.PI / 2)
    }
  }
  // a bound edge
  const edge = (fn: (k: number) => Vec, k: number): void => g.fine(() => g.tube(Array.from({ length: k + 1 }, (_, i) => fn(i / k)), 0.013, 4, p.trim))
  edge((k) => { const q = at(k, 0); return [q[0], q[1] + 0.008, q[2] + 0.006] }, 14)
  edge((k) => at(0, k), 7)
  edge((k) => at(1, k), 7)
}

function frame(g: PropMesh, t: ThemeConfig, p: Paints): void {
  const under = (x: number, z: number, drop: number): Vec => [x, canopyHeight(t, uAt(x), vAt(z)) - drop, z]
  for (const x of [-1, 1]) {
    for (const z of [POST.front, POST.back]) {
      const foot: Vec = [x * (POST.x + POST.foot), 0.1, z + Math.sign(z) * POST.foot]
      const head = under(x * POST.x, z, 0.05)
      g.at(foot[0], 0, foot[2], () => {
        g.block(0.21, 0.13, 0.21, p.stone, { bevel: 0.025, taper: 0.86 })
        g.fine(() => g.at(0, 0.13, 0, () => g.block(0.115, 0.05, 0.115, p.iron, { bevel: 0.008 })))
      })
      g.beam(foot, head, 0.085, 0.085, p.dark, 0.012)
      g.at(head[0], head[1] - 0.09, head[2], () => lashing(g, p, 0.066))
      // braces: along the front or back, and front to back
      g.beam([x * (POST.x + 0.02), 1.72, z], under(x * (POST.x - 0.42), z, 0.08), 0.05, 0.05, p.wood, 0.008)
      g.fine(() => g.beam([x * (POST.x + 0.02), 1.7, z], under(x * POST.x, z - Math.sign(z) * 0.4, 0.09), 0.045, 0.045, p.wood, 0.008))
    }
    g.beam([x * (POST.x + 0.03), 0.62, POST.front], [x * (POST.x + 0.03), 0.62, POST.back], 0.06, 0.05, p.wood)
  }
  // rails and rafters follow the canopy's own line
  const run = (from: Vec2, to: Vec2, parts: number, w: number, drop: number, wood: Paint): void => {
    const n = g.far ? Math.min(2, parts) : parts
    for (let i = 0; i < n; i++) {
      const q = (k: number): Vec => under(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, drop)
      g.beam(q(i / n), q((i + 1) / n), w, w, wood, 0.008)
    }
  }
  const across = t.canopy === 'gable' ? 2 : t.canopy === 'swept' ? 4 : 1
  const along = t.canopy === 'lean' || t.canopy === 'gable' ? 1 : 5
  run([-1.3, POST.front], [1.3, POST.front], across, 0.07, 0.105, p.dark)
  run([-1.3, POST.back], [1.3, POST.back], across, 0.07, 0.105, p.dark)
  for (const x of g.far ? [] : [-1.24, -0.455, 0.455, 1.24]) run([x, 1.16], [x, -0.88], along, 0.045, 0.078, p.wood)
  if (t.canopy === 'gable') run([0, 1.24], [0, -0.96], 1, 0.07, 0.12, p.dark)
  for (const x of [-1, 1]) {
    const q = under(x * 1.3, t.canopy === 'gable' ? 1.16 : POST.back, -0.02)
    g.fine(() => g.at(q[0], q[1], q[2], () => finial(g, t, p, 0.05)))
  }
}

function counter(g: PropMesh, p: Paints): void {
  const y = 0.9
  const planks = g.far ? 1 : 5
  const deep = 0.92
  for (let i = 0; i < planks; i++) {
    const w = deep / planks
    g.at(g.between(-0.012, 0.012), y, 0.42 - deep / 2 + (i + 0.5) * w, () => g.box(2.42 - g.between(0, 0.03), 0.042, w - (g.far ? 0 : 0.008), p.wood, { bevel: 0.007 }))
  }
  for (const x of [-1.02, 0, 1.02]) {
    for (const z of [0.08, 0.78]) g.at(x, 0, z, () => g.block(0.07, y - 0.02, 0.07, p.dark))
    g.fine(() => g.beam([x, y - 0.06, 0], [x, y - 0.06, 0.86], 0.05, 0.07, p.dark))
  }
  // boarded front with two rails
  const n = g.far ? 1 : 12
  for (let i = 0; i < n; i++) {
    const w = 2.2 / n
    g.at((i + 0.5) * w - 1.1, 0.49 + g.between(-0.008, 0.008), 0.815 + g.between(-0.003, 0.003), () => g.box(w - (g.far ? 0 : 0.01), 0.7, 0.022, g.far ? p.planks : p.wood, { bevel: 0.004 }))
  }
  for (const r of g.far ? [] : [0.2, 0.78]) g.at(0, r, 0.838, () => g.box(2.24, 0.07, 0.026, p.dark, { bevel: 0.006 }))
  g.shade(0.6, () => g.at(0, 0.3, 0.42, () => g.box(2.1, 0.03, 0.7, p.planks, { bevel: 0 })))
  // a dyed runner over the front, tasselled
  const half = 0.46
  const fold = (u: number, v: number): Vec => {
    const x = (u * 2 - 1) * half
    const s = v * 0.98
    if (s < 0.4) return [x, y + 0.026, 0.48 + s]
    const d = s - 0.4
    return [x * (1 - d * 0.05), y + 0.026 - d, 0.888 + 0.012 * Math.sin(u * 17) * d * 2]
  }
  const drape = (u: number, v: number): Vec => fold(u, 1 - v)
  g.sheet(g.far ? 1 : 8, g.far ? 3 : 10, drape, p.clothA, 0, 1, 0.9, 1)
  g.fine(() => {
    for (const e of [0.06, 0.9]) g.sheet(1, 10, (u, v) => { const q = drape(e + u * 0.04, v); return [q[0], q[1] + 0.002, q[2] + 0.003] }, p.clothB, 0, 1, 0.05, 1)
    for (let i = 0; i < 9; i++) g.flutter(0.36, 1, () => g.at(-0.4 + i * 0.1, 0.27, 0.905, () => g.lathe([[0.012, 0], [0.007, 0.06], [0.011, 0.07], [0, 0.085]], 5, p.trim)))
  })
}

/** What a stretch of counter may show; each stands in about 0.44 x 0.5 m. */
type Display = (g: PropMesh, t: ThemeConfig, p: Paints) => void
const DISPLAYS: readonly Display[] = [
  (g, t, p) => {
    for (const [x, z, r] of [[-0.11, 0.1, 0.105], [0.11, 0.12, 0.1], [-0.1, -0.12, 0.1], [0.12, -0.1, 0.11]]) g.at(x, 0, z, () => spiceBasket(g, p, r, 0.11, g.pick(t.spices)))
  },
  (g, _t, p) => {
    for (const [x, z, h] of [[-0.12, -0.08, 0.42], [0.1, -0.12, 0.5], [0.02, 0.13, 0.3]]) g.at(x, 0, z, () => amphora(g, p, h, g.choose(0, 1) < 0.3 ? paint('clay', p.clothB.color) : p.clay), g.between(0, 3))
  },
  (g, _t, p) => {
    g.at(0, 0, 0.1, () => scrollPile(g, p, 0.42))
    g.at(0, 0, -0.14, () => scrollPile(g, p, 0.36))
  },
  (g, t, p) => {
    g.at(0, 0.055, 0.02, () => fruitTray(g, p, 0.42, 0.42, 0.11, g.pick(t.fruits)), 0, 0.17)
    g.fine(() => g.at(0, 0, -0.17, () => g.block(0.4, 0.06, 0.03, p.dark)))
  },
  (g, _t, p) => {
    g.at(-0.02, 0, -0.08, () => clothStack(g, p, 0.36, 0.24))
    g.at(0.02, 0, 0.16, () => scales(g, p))
  },
  (g, _t, p) => {
    g.at(-0.11, 0, -0.06, () => jar(g, p, 0.095, 0.2, true))
    g.at(0.1, 0, 0.0, () => jar(g, p, 0.08, 0.15, false))
    g.at(-0.05, 0, 0.16, () => jar(g, p, 0.07, 0.11, true))
  },
]

/** A market stall. Its counter faces +z; the merchant stands behind it. */
export function marketStall(g: PropMesh, t: ThemeConfig): void {
  const p = paints(t)
  frame(g, t, p)
  canopy(g, t, p)
  g.shade(0.9, () => {
    counter(g, p)
    const order = [0, 1, 2, 3, 4, 5]
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(g.choose(0, i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    for (let i = 0; i < 5; i++) g.at(-0.94 + i * 0.47, 0.922, 0.34, () => DISPLAYS[order[i]](g, t, p), g.between(-0.08, 0.08))
  })
  // the back: a shelf of jars before a plain hanging
  g.shade(0.72, () => {
    g.sheet(g.far ? 1 : 14, 1, (u, v) => [(1 - u * 2) * 1.12, 0.95 + v * 1.1, POST.back - 0.06 + Math.sin(u * 40) * 0.018], p.clothB, 0, 1, 2.2, 1.1)
    g.at(0, 1.36, POST.back + 0.1, () => {
      g.box(2.26, 0.035, 0.24, p.wood)
      g.fine(() => {
        for (let i = 0; i < 6; i++) g.at(-0.9 + i * 0.36, 0.018, 0, () => (i % 2 ? jar(g, p, 0.075, g.between(0.13, 0.19), true) : amphora(g, p, 0.28, p.clay, false)))
      })
    })
  })
  // price boards and a lantern off the front rail
  const front = (x: number): number => canopyHeight(t, uAt(x), vAt(POST.front)) - 0.11
  const mark = Math.floor(g.choose(0, 4))
  for (const [i, x] of [-0.78, 0.12].entries()) g.at(x, front(x), POST.front + 0.02, () => priceBoard(g, p, front(x) - 1.86, 0.32, 0.22, MARKS[(mark + i) % 4]))
  g.at(0.8, front(0.8), POST.front + 0.02, () => lantern(g, t, p, 0.26, front(0.8) - 1.94))
}

/** Barrel staves round, bulging in the middle: radius at height share `k`. */
const bulge = (r: number, k: number): number => r * (0.8 + 0.2 * Math.sin(Math.PI * k))

/** An iron-banded barrel; shut, or open and full of water or fruit. */
export function barrel(g: PropMesh, t: ThemeConfig, variant: number): void {
  const p = paints(t)
  const r = 0.34
  const h = 0.94
  const k = g.far ? [0, 0.5, 1] : [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1]
  g.lathe(k.map((s): Vec2 => [bulge(r, s), s * h]), 18, p.wood, { flat: true })
  for (const s of [0.07, 0.27, 0.73, 0.93]) {
    const e = 0.024
    const y = s * h
    g.lathe([[bulge(r, s - e), y - h * e], [bulge(r, s - e) + 0.012, y - h * e], [bulge(r, s + e) + 0.012, y + h * e], [bulge(r, s + e), y + h * e]], 18, p.iron)
    g.fine(() => { for (let i = 0; i < 3; i++) g.at(0, y, 0, () => g.at(0, 0, bulge(r, s) + 0.012, () => g.lump(0.011, p.iron, 1, 5)), 0.3 + i * 0.13) })
  }
  const top = bulge(r, 1)
  g.lathe([[top, h], [top - 0.035, h], [top - 0.035, h - 0.07]], 18, p.dark)
  if (variant === 0) {
    g.fine(() => { for (let i = -2; i <= 2; i++) g.at(i * 0.095, h - 0.05, 0, () => g.box(0.09, 0.02, 2 * Math.sqrt(Math.max(0, (top - 0.03) ** 2 - (Math.abs(i) * 0.095 - 0.03) ** 2)) * 0.97, p.wood, { bevel: 0.004 })) })
    g.shade(0.6, () => g.disc(top - 0.03, h - 0.062, 14, p.planks))
    g.fine(() => g.at(0.02, h - 0.042, 0.12, () => g.lathe([[0.03, 0], [0.026, 0.035], [0, 0.036]], 8, p.dark)))
  } else if (variant === 1) g.disc(top - 0.034, h - 0.066, 14, paint('water', t.colors.water))
  else g.at(0, h - 0.06, 0, () => fruitRound(g, top - 0.05, t))
}

/** Fruit heaped in a round mouth of radius `r`. */
function fruitRound(g: PropMesh, r: number, t: ThemeConfig): void {
  const skin = paint('skin', g.pick(t.fruits), 0.3)
  g.shade(0.4, () => g.disc(r + 0.02, -0.03, 12, skin))
  for (const [n, d, y] of [[11, 0.82, 0], [6, 0.46, 0.035], [1, 0, 0.06]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + d
      g.at(Math.sin(a) * r * d, y, Math.cos(a) * r * d, () => g.lump(0.05, skin, 0.94, 6), g.between(0, 6))
    }
  }
}

/** Crates stacked two or three high, the top ones turned a little. */
export function crateStack(g: PropMesh, t: ThemeConfig, variant: number): void {
  const p = paints(t)
  const s = 0.62
  crate(g, p, s, s * 0.86, s, 'mark0')
  g.at(0.68, 0, 0.04, () => crate(g, p, s * 0.92, s * 0.7, s * 0.95, 'mark2', variant % 2 ? paint('straw', 0xd8b968) : null), 0.12)
  g.at(0.06, s * 0.86 + 0.035, -0.02, () => crate(g, p, s * 0.8, s * 0.66, s * 0.8, 'mark3'), variant % 2 ? -0.35 : 0.24)
  if (variant % 2) {
    g.at(0.68, s * 0.5, 0.04, () => { for (const [x, z] of [[-0.12, 0.06], [0.13, -0.04]]) g.at(x, 0, z, () => amphora(g, p, 0.34, p.clay, false), 0, 0.25, 0.12) })
  } else {
    g.at(0.66, s * 0.7 + 0.035, 0.05, () => sack(g, p, 0.2, 0.38, null), 0.5)
  }
  g.fine(() => {
    const y = s * 0.86 * 0.55
    g.tube([[-0.33, y, 0.2], [-0.35, y - 0.12, 0.1], [-0.355, y - 0.16, 0], [-0.35, y - 0.12, -0.1], [-0.33, y, -0.2]], 0.014, 5, p.rope)
  })
}

/** Amphorae and jars grouped on a plank stand and the ground before it. */
export function potteryGroup(g: PropMesh, t: ThemeConfig, variant: number): void {
  const p = paints(t)
  g.at(0, 0, -0.24, () => {
    for (const x of [-0.46, 0.46]) g.at(x, 0, 0, () => g.block(0.07, 0.34, 0.34, p.dark))
    g.at(0, 0.36, 0, () => g.box(1.16, 0.04, 0.38, p.wood))
    for (let i = 0; i < 4; i++) {
      const x = -0.42 + i * 0.28
      g.at(x, 0.38, g.between(-0.03, 0.03), () => ((i + variant) % 2 ? jar(g, p, 0.11, g.choose(0.17, 0.26), true) : amphora(g, p, g.choose(0.38, 0.48))), g.between(0, 3))
    }
  })
  g.at(-0.36, 0, 0.2, () => amphora(g, p, 0.66), 0.4)
  g.at(0.05, 0, 0.24, () => jar(g, p, 0.17, 0.34, variant % 2 === 0))
  g.at(0.42, 0, 0.18, () => (variant % 2 ? amphora(g, p, 0.56, paint('clay', p.clothB.color)) : jar(g, p, 0.19, 0.26, false)), 1.2)
}

/** Baskets of spice, a tray of fruit and sacks of grain, on the ground. */
export function produce(g: PropMesh, t: ThemeConfig, variant: number): void {
  const p = paints(t)
  g.at(-0.36, 0, 0.16, () => spiceBasket(g, p, 0.2, 0.24, t.spices[variant % t.spices.length]))
  g.at(0.06, 0, 0.24, () => spiceBasket(g, p, 0.18, 0.2, t.spices[(variant + 1) % t.spices.length]))
  g.at(0.44, 0, 0.1, () => sack(g, p, 0.19, 0.42, t.spices[(variant + 2) % t.spices.length]))
  g.at(-0.14, 0, -0.24, () => {
    crate(g, p, 0.56, 0.3, 0.4, null)
    g.at(0, 0.33, 0, () => fruitTray(g, p, 0.52, 0.38, 0.13, t.fruits[variant % t.fruits.length]))
  }, 0.06)
  g.at(0.4, 0, -0.27, () => sack(g, p, 0.2, 0.55, null), 0.7)
}
