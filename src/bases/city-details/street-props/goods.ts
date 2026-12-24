// What lies about on counters, shelves and carts: baskets, amphorae, scrolls, crates, cloth and lanterns. Each is
// drawn at the origin, standing on y = 0.
import type { Paint, PropMesh, Vec, Vec2 } from './mesh-kit.ts'
import type { TileId } from './atlas.ts'
import type { ThemeConfig } from './theme.ts'

export const paint = (tile: TileId, color: number, vary?: number, glow?: number): Paint => ({ tile, color, vary, glow })

/** The theme's materials by name. */
export function paints(t: ThemeConfig) {
  const c = t.colors
  return {
    wood: paint('wood', c.wood, 0.22),
    dark: paint('wood', c.woodDark, 0.2),
    planks: paint('planks', c.wood),
    stone: paint('stone', c.stone, 0.24),
    stoneDark: paint('stone', c.stoneDark, 0.2),
    iron: paint('iron', c.iron),
    trim: paint('steel', c.trim),
    steel: paint('steel', c.steel, 0.06),
    clothA: paint('cloth', c.clothA, 0.06),
    clothB: paint('cloth', c.clothB, 0.06),
    leather: paint('leather', c.leather),
    clay: paint('clay', c.clay, 0.25),
    wicker: paint('wicker', c.wicker, 0.2),
    rope: paint('rope', c.rope),
    paper: paint('paper', 0xf0dfb8),
    glow: paint('glass', c.glow, 0, 1),
  }
}
export type Paints = ReturnType<typeof paints>

const TAU = Math.PI * 2

/** A woven basket heaped with something ground: spice, grain or salt. */
export function spiceBasket(g: PropMesh, p: Paints, r: number, h: number, spice: number): void {
  g.lathe([[r * 0.74, 0], [r * 0.93, h * 0.55], [r, h], [r * 0.93, h], [r * 0.88, h * 0.8]], 12, p.wicker)
  g.fine(() => g.ring(r * 0.97, r * 0.075, h, 12, p.wicker, 4))
  g.lathe([[r * 0.92, h * 0.86], [r * 0.6, h * 1.12], [r * 0.26, h * 1.42], [0, h * 1.52]], 11, paint('spice', spice, 0.08))
}

/** A two-handled jar with painted bands. */
export function amphora(g: PropMesh, p: Paints, h: number, color: Paint = p.clay, handles = true): void {
  const r = h * 0.29
  const body: Vec2[] = [
    [r * 0.42, 0], [r * 0.46, h * 0.04], [r * 0.72, h * 0.2], [r, h * 0.46], [r * 0.94, h * 0.6], [r * 0.6, h * 0.74],
    [r * 0.36, h * 0.82], [r * 0.36, h * 0.92], [r * 0.54, h * 0.985], [r * 0.5, h], [r * 0.3, h * 0.95], [r * 0.28, h * 0.84],
  ]
  g.lathe(g.far ? [body[0], body[3], body[5], body[7], body[9], [0, h * 0.95]] : body, 12, color)
  g.fine(() => {
    g.shade(0.3, () => g.disc(r * 0.29, h * 0.85, 8, color))
    g.lathe([[r * 1.015, h * 0.44], [r * 1.02, h * 0.5]], 12, p.clothB)
    g.lathe([[r * 1.0, h * 0.53], [r * 0.99, h * 0.56]], 12, p.clothA)
    if (!handles) return
    for (const s of [-1, 1]) {
      const line: Vec[] = [[s * r * 0.34, h * 0.9, 0], [s * r * 0.72, h * 0.92, 0], [s * r * 0.92, h * 0.8, 0], [s * r * 0.8, h * 0.66, 0]]
      g.tube(line, h * 0.026, 5, color)
    }
  })
}

/** A wide bowl or lidded jar. */
export function jar(g: PropMesh, p: Paints, r: number, h: number, lid: boolean): void {
  g.lathe([[r * 0.62, 0], [r * 0.96, h * 0.3], [r, h * 0.62], [r * 0.7, h * 0.9], [r * 0.78, h], [r * 0.68, h], [r * 0.6, h * 0.88]], 11, p.clay)
  if (lid) {
    g.lathe([[r * 0.88, h * 0.97], [r * 0.86, h * 1.03], [r * 0.2, h * 1.14], [r * 0.14, h * 1.2], [r * 0.19, h * 1.27], [0, h * 1.31]], 11, p.clothA)
    g.fine(() => g.ring(r * 0.76, 0.006, h * 0.93, 11, p.rope, 3))
  } else g.shade(0.3, () => g.disc(r * 0.66, h * 0.86, 9, p.clay))
}

/** One rolled scroll lying along x, with turned knobs and a dyed tie. */
export function scroll(g: PropMesh, p: Paints, len: number, r: number): void {
  g.at(0, r, 0, () => {
    g.lathe([[0, -len / 2], [r, -len / 2], [r, len / 2], [0, len / 2]], 8, p.paper)
    g.fine(() => {
      for (const s of [-1, 1]) {
        const y = (len / 2) * s
        const k: Vec2[] = [[r * 0.4, 0], [r * 0.62, 0.02], [0, 0.034]]
        g.at(0, y, 0, () => g.lathe(k, 5, p.dark), 0, s > 0 ? 0 : Math.PI)
      }
      g.lathe([[r * 1.06, -0.018], [r * 1.06, 0.018]], 8, p.clothA)
    })
  }, 0, 0, -Math.PI / 2)
}

/** A pile of scrolls between two pegged rails. */
export function scrollPile(g: PropMesh, p: Paints, w: number): void {
  const r = 0.03
  const rows = g.far ? 2 : 4
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < rows - j; i++) {
      const x = g.between(-0.02, 0.02)
      g.at(x, j * r * 1.72, (i - (rows - j - 1) / 2) * r * 2.02, () => scroll(g, p, w * g.between(0.8, 0.95), r), g.between(-0.05, 0.05))
    }
  }
  g.fine(() => {
    for (const s of [-1, 1]) for (const x of [-1, 1]) g.at(x * w * 0.3, 0, s * r * 4.6, () => g.block(0.02, 0.09, 0.02, p.dark, { bevel: 0.004 }))
  })
}

/** Fruit heaped in a w x d tray whose rim is at y = 0. */
export function fruitHeap(g: PropMesh, w: number, d: number, r: number, color: number): void {
  const nx = Math.max(2, Math.floor(w / (r * 2)))
  const nz = Math.max(2, Math.floor(d / (r * 2)))
  const skin = paint('skin', color, 0.3)
  if (g.far) {
    g.at(0, 0, 0, () => g.box(w * 0.94, r * 1.6, d * 0.94, skin, { taper: 0.6 }))
    return
  }
  g.shade(0.45, () => g.at(0, -r * 0.4, 0, () => g.box(w, 0.01, d, skin, { bevel: 0 })))
  for (let j = 0; j < 2; j++) {
    for (let a = 0; a < nx - j; a++) {
      for (let b = 0; b < nz - j; b++) {
        if (j === 1 && g.rng() < 0.35) continue
        const x = (a - (nx - j - 1) / 2) * (w / nx) + g.between(-0.2, 0.2) * r
        const z = (b - (nz - j - 1) / 2) * (d / nz) + g.between(-0.2, 0.2) * r
        g.at(x, j * r * 1.15 + g.between(-0.2, 0.1) * r, z, () => g.lump(r * g.between(0.88, 1.06), skin, 0.94, 6), g.between(0, TAU), g.between(-0.4, 0.4))
      }
    }
  }
}

/** A low slatted tray of fruit. */
export function fruitTray(g: PropMesh, p: Paints, w: number, d: number, h: number, color: number): void {
  const t = 0.014
  g.at(0, 0, 0, () => g.block(w, t, d, p.wood, { bevel: 0 }))
  for (const s of [-1, 1]) {
    const rows = g.far ? 1 : 2
    for (let i = 0; i < rows; i++) {
      const sh = h / rows - (rows > 1 ? 0.012 : 0)
      const y = (i + 0.5) * (h / rows)
      g.at(0, y, (s * d) / 2, () => g.box(w, sh, t, p.wood, { bevel: 0.003 }))
      g.at((s * w) / 2, y, 0, () => g.box(t, sh, d, p.wood, { bevel: 0.003 }))
    }
    g.fine(() => {
      for (const x of [-1, 1]) g.at((x * (w - 0.03)) / 2, h * 0.52, (s * (d - 0.03)) / 2, () => g.box(0.028, h * 1.06, 0.028, p.dark, { bevel: 0 }))
    })
  }
  g.at(0, h * 0.82, 0, () => fruitHeap(g, w * 0.94, d * 0.94, 0.042, color))
}

/** Bolts of cloth, folded and stacked. */
export function clothStack(g: PropMesh, p: Paints, w: number, d: number): void {
  let y = 0
  const dyes = [p.clothA, p.clothB, p.leather, p.clothA]
  for (let i = 0; i < (g.far ? 2 : 4); i++) {
    const h = g.between(0.04, 0.058)
    const k = g.between(0.88, 1)
    g.at(g.between(-0.01, 0.01), y + h / 2, 0, () => {
      g.box(w * k, h, d * k, dyes[i], { bevel: h * 0.42 })
      g.fine(() => g.at(0, 0, d * k * 0.5, () => g.box(w * k * 0.96, h * 0.16, 0.006, dyes[i], { bevel: 0 })))
    }, g.between(-0.06, 0.06))
    y += h * 0.97
  }
}

/** A merchant's balance scale. */
export function scales(g: PropMesh, p: Paints): void {
  g.lathe([[0.075, 0], [0.07, 0.018], [0.014, 0.034], [0.01, 0.3], [0.02, 0.315], [0, 0.34]], 9, p.trim)
  g.beam([-0.15, 0.292, 0], [0.15, 0.308, 0], 0.012, 0.01, p.trim, 0.002)
  for (const s of [-1, 1]) {
    g.hang(s * 0.145, 0.3 + s * 0.008, 0, 0.35, () => {
      g.fine(() => {
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * TAU
          g.tube([[0, 0, 0], [Math.sin(a) * 0.055, -0.15, Math.cos(a) * 0.055]], 0.0022, 3, p.trim)
        }
      })
      g.lathe([[0, -0.172], [0.038, -0.166], [0.06, -0.15], [0.054, -0.15], [0, -0.164]], 9, p.trim)
    })
  }
}

/** A tied sack, its mouth rolled open or drawn shut. */
export function sack(g: PropMesh, p: Paints, r: number, h: number, fill: number | null): void {
  const cloth = paint('cloth', 0xc9b48a, 0.15)
  if (fill === null) {
    g.lathe([[r * 0.8, 0], [r * 1.04, h * 0.18], [r, h * 0.48], [r * 0.7, h * 0.72], [r * 0.2, h * 0.82], [r * 0.18, h * 0.85], [r * 0.42, h], [r * 0.1, h * 0.9]], 10, cloth, { deep: 0.88 })
    g.fine(() => g.ring(r * 0.2, 0.012, h * 0.835, 8, p.rope, 4))
    return
  }
  g.lathe([[r * 0.8, 0], [r * 1.05, h * 0.2], [r, h * 0.6], [r * 0.92, h * 0.86], [r * 1.04, h * 0.9], [r * 1.02, h], [r * 0.86, h * 0.97], [r * 0.82, h * 0.86]], 11, cloth, { deep: 0.92 })
  g.lathe([[r * 0.88, h * 0.88], [r * 0.5, h * 1.02], [0, h * 1.12]], 9, paint('spice', fill), { deep: 0.92 })
}

/** A slatted, iron-cornered packing crate, `s` metres each way. `stamp`: the tile painted on its front. */
export function crate(g: PropMesh, p: Paints, w: number, h: number, d: number, stamp: TileId | null, open: Paint | null = null): void {
  const t = 0.022
  if (g.far) {
    g.block(w, h, d, p.planks)
    return
  }
  g.shade(0.42, () => g.at(0, 0.02, 0, () => g.block(w - t * 3, h - (open ? h * 0.3 : 0.04), d - t * 3, open ?? p.planks, { bevel: 0 })))
  const rows = Math.max(3, Math.round(h / 0.15))
  for (let i = 0; i < rows; i++) {
    const sh = h / rows - 0.012
    const y = (i + 0.5) * (h / rows)
    const j = (): number => g.between(-0.003, 0.003)
    for (const s of [-1, 1]) {
      g.at(0, y, (s * (d - t)) / 2 + j(), () => g.box(w - 0.02, sh, t, p.wood, { bevel: 0 }))
      g.at((s * (w - t)) / 2 + j(), y, 0, () => g.box(t, sh, d - 0.02, p.wood, { bevel: 0 }))
    }
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.at((x * (w - 0.035)) / 2, 0, (z * (d - 0.035)) / 2, () => g.block(0.05, h + 0.006, 0.05, p.dark, { bevel: 0.006 }))
  for (const z of [-1, 1]) {
    const f = (z * d) / 2 + z * 0.006
    g.beam([-w / 2 + 0.05, 0.05, f], [w / 2 - 0.05, h - 0.05, f], 0.055, 0.016, p.dark, 0.004)
    for (const y of [0.03, h - 0.03]) g.at(0, y, f, () => g.box(w - 0.06, 0.055, 0.018, p.dark, { bevel: 0.004 }))
  }
  if (!open) {
    const n = Math.max(3, Math.round(w / 0.15))
    for (let i = 0; i < n; i++) g.at((i + 0.5) * (w / n) - w / 2, h + 0.004, 0, () => g.box(w / n - 0.012, t, d, p.wood, { bevel: 0.004 }))
    for (const z of [-0.3, 0.3]) g.at(0, h + 0.022, z * d, () => g.box(w * 0.94, 0.018, 0.05, p.dark, { bevel: 0.004 }))
  }
  // forged corners
  for (const x of [-1, 1]) {
    for (const y of [0.045, h - 0.04]) g.at((x * (w - 0.05)) / 2, y, d / 2 + 0.012, () => g.box(0.085, 0.085, 0.01, p.iron, { bevel: 0.003 }))
  }
  if (stamp) g.at(0, h / 2, d / 2 + 0.024, () => g.board([[-0.1, -0.1], [0.1, -0.1], [0.1, 0.1], [-0.1, 0.1]], 0.008, p.wood, { face: stamp }))
}

/** A painted price board on two cords, hanging from the origin. */
export function priceBoard(g: PropMesh, p: Paints, drop: number, w: number, h: number, mark: TileId): void {
  g.hang(0, 0, 0, 1, () => {
    for (const s of [-1, 1]) g.tube([[s * w * 0.32, 0.02, 0], [s * w * 0.36, -drop, 0]], 0.006, 3, p.rope)
    g.at(0, -drop - h / 2, 0, () => {
      const y = h / 2
      const x = w / 2
      const c = 0.03
      g.board([[-x + c, -y], [x - c, -y], [x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c]], 0.02, paint('wood', 0xcfa76c, 0.1), { face: mark })
      g.fine(() => { for (const s of [-1, 1]) g.at(0, s * (y + 0.006), 0, () => g.box(w * 1.02, 0.02, 0.032, p.dark, { bevel: 0.005 })) })
    })
  })
}

/** Lashings where two timbers cross. */
export function lashing(g: PropMesh, p: Paints, r: number): void {
  g.fine(() => { for (let i = -1; i <= 1; i++) g.ring(r, 0.011, i * 0.02, 8, p.rope, 4) })
}

/** The faction's ornament for the top of a post of width `w`. */
export function finial(g: PropMesh, t: ThemeConfig, p: Paints, w: number): void {
  switch (t.finial) {
    case 'block':
      g.block(w * 1.5, w * 0.35, w * 1.5, p.trim)
      g.at(0, w * 0.35, 0, () => g.block(w * 1.1, w * 0.9, w * 1.1, p.stone, { taper: 0.55 }))
      return
    case 'spike':
      g.lathe([[w * 0.8, 0], [w * 0.8, w * 0.25], [w * 0.4, w * 0.45], [w * 0.62, w * 0.95], [w * 0.22, w * 1.7], [0, w * 2.7]], 8, p.trim)
      return
    case 'vane':
      g.lathe([[w * 0.7, 0], [w * 0.7, w * 0.2], [w * 0.16, w * 0.5], [w * 0.12, w * 2.6], [0, w * 2.8]], 8, p.trim)
      g.hang(0, w * 2.2, 0, 0.6, () => g.board([[0, -w * 0.4], [w * 1.9, -w * 0.1], [w * 1.2, 0], [w * 1.9, w * 0.3], [0, w * 0.4]], 0.01, p.clothA, { mid: [w * 0.7, 0] }))
      return
    case 'drop':
      g.lathe([[w * 0.75, 0], [w * 0.75, w * 0.22], [w * 0.34, w * 0.42], [w * 0.72, w * 0.95], [w * 0.62, w * 1.35], [w * 0.24, w * 1.85], [0, w * 2.4]], 10, p.trim)
  }
}

/** Turned outlines of the four lantern glasses, for a lantern 1 m tall: [radius, height]. */
const GLASS: Readonly<Record<ThemeConfig['lantern'], { sides: number; line: readonly Vec2[]; roof: number }>> = {
  box: { sides: 4, line: [[0.34, 0], [0.34, 0.66]], roof: 0.5 },
  hex: { sides: 6, line: [[0.2, 0], [0.38, 0.62]], roof: 0.5 },
  tall: { sides: 12, line: [[0.18, 0], [0.27, 0.12], [0.3, 0.42], [0.27, 0.72], [0.18, 0.84]], roof: 0.24 },
  orb: { sides: 12, line: [[0.14, 0], [0.32, 0.16], [0.4, 0.38], [0.32, 0.6], [0.14, 0.76]], roof: 0.26 },
}

/** A hanging lantern `s` metres tall on its chain, from the hook at the origin down. */
export function lantern(g: PropMesh, t: ThemeConfig, p: Paints, s: number, chain: number, k = 1): void {
  const look = GLASS[t.lantern]
  const flat = look.sides <= 6
  const n = g.far && !flat ? 6 : look.sides
  const top = look.line[look.line.length - 1]
  g.hang(0, 0, 0, k, () => {
    if (g.far) g.tube([[0, 0, 0], [0, -chain, 0]], 0.008, 3, p.iron)
    else {
      const links = Math.max(2, Math.round(chain / 0.05))
      for (let i = 0; i < links; i++) {
        const y = -((i + 0.5) / links) * chain
        const l = (chain / links) * 0.62
        const o: Vec[] = [[0, l, 0], [0.014, l * 0.5, 0], [0.014, -l * 0.5, 0], [0, -l, 0], [-0.014, -l * 0.5, 0], [-0.014, l * 0.5, 0]]
        g.at(0, y, 0, () => g.tube(o, 0.0042, 3, p.iron, true), i % 2 ? Math.PI / 2 : 0)
      }
    }
    g.at(0, -chain - s, 0, () => {
      const y0 = s * 0.12
      const turn = flat ? Math.PI / look.sides : 0
      // the glass, drawn as many-sided as its shape asks even from afar (`lathe` halves the sides there)
      g.at(0, y0, 0, () => {
        g.lathe(look.line.map(([r, y]) => [r * s * 0.94, y * s] as Vec2), g.far ? n * 2 : n, p.glow, { flat, turn })
        for (let i = 0; i < (g.far ? 0 : flat ? look.sides : 6); i++) {
          const a = turn + (i / (flat ? look.sides : 6)) * TAU
          g.tube(look.line.map(([r, y]) => [Math.sin(a) * r * s, y * s, Math.cos(a) * r * s] as Vec), s * 0.026, 4, p.iron)
        }
        g.fine(() => { if (t.lantern === 'tall') for (const [r, y] of look.line.slice(1, 4)) g.ring(r * s * 0.97, s * 0.014, y * s, 12, p.dark, 3) })
      })
      const r0 = look.line[0][0] * s * 1.12
      g.lathe([[0, 0], [r0 * 0.3, s * 0.02], [r0, s * 0.08], [r0, s * 0.125], [0, s * 0.13]], g.far ? n * 2 : n, p.iron, { flat, turn })
      const y1 = y0 + top[1] * s
      const roof = look.roof * s
      g.lathe([[top[0] * s * 0.9, y1 - 0.004], [roof, y1 + s * 0.01], [roof, y1 + s * 0.045], [roof * 0.34, y1 + s * 0.2], [roof * 0.2, y1 + s * 0.24], [0, y1 + s * 0.27]], g.far ? n * 2 : n, p.trim, { flat, turn })
      g.fine(() => {
        if (t.lantern === 'hex') for (let i = 0; i < 6; i++) {
          const a = turn + (i / 6) * TAU
          g.tube([[Math.sin(a) * roof, y1 + s * 0.02, Math.cos(a) * roof], [Math.sin(a) * roof * 1.2, y1 + s * 0.12, Math.cos(a) * roof * 1.2]], [s * 0.022, s * 0.004], 4, p.trim)
        }
        if (t.lantern !== 'box') {
          g.tube([[0, 0.01, 0], [0, -s * 0.12, 0]], 0.004, 3, p.rope)
          g.at(0, -s * 0.42, 0, () => g.lathe([[s * 0.075, 0], [s * 0.04, s * 0.26], [s * 0.05, s * 0.29], [0, s * 0.32]], 7, p.clothA))
        }
      })
    })
  })
}
