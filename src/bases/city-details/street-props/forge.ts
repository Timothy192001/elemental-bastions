// The smithy's props: anvil, quenching trough, coal hearth, and the racks its work hangs on.
import type { Paint, PropMesh, Vec, Vec2 } from './mesh-kit.ts'
import type { ThemeConfig } from './theme.ts'
import { paint, paints, type Paints } from './goods.ts'
import { bucket } from './street.ts'

const TAU = Math.PI * 2

/** Smith's tongs, `len` long, hanging from the origin. */
function tongs(g: PropMesh, p: Paints, len: number): void {
  for (const s of [-1, 1]) g.tube([[s * 0.035, 0, 0.004 * s], [s * 0.022, -len * 0.4, 0.004 * s], [-s * 0.008, -len * 0.72, 0.004 * s], [-s * 0.03, -len * 0.86, 0], [-s * 0.008, -len, 0]], 0.0085, 4, p.iron)
}

/** A hammer standing on its head at the origin, handle up. */
function hammer(g: PropMesh, p: Paints, len: number): void {
  g.at(0, 0.032, 0, () => g.box(0.15, 0.064, 0.064, p.iron, { bevel: 0.01 }))
  g.at(0, 0.03, 0, () => g.lathe([[0.012, 0], [0.017, len * 0.5], [0.013, len * 0.86], [0.02, len], [0, len + 0.008]], 7, p.wood))
}

/** Anvil on its banded stump, a hot bar and the hammer on it. */
export function anvil(g: PropMesh, t: ThemeConfig): void {
  const p = paints(t)
  g.lathe([[0.35, 0], [0.31, 0.08], [0.285, 0.3], [0.29, 0.5], [0.275, 0.52]], 14, p.dark, { flat: true })
  g.lathe([[0.276, 0.518], [0, 0.522]], 14, { ...p.wood, tile: 'end' })
  for (const y of [0.13, 0.42]) g.lathe([[0.29, y - 0.022], [0.312, y - 0.022], [0.306, y + 0.022], [0.285, y + 0.022]], 14, p.iron)
  g.at(0, 0.52, 0, () => {
    const s = p.steel
    const body = { ...p.iron, color: t.colors.iron }
    g.block(0.4, 0.06, 0.26, body, { bevel: 0.014, taper: 0.88 })
    g.at(0, 0.06, 0, () => g.block(0.27, 0.07, 0.19, body, { bevel: 0.01, taper: 0.7 }))
    g.at(0, 0.12, 0, () => g.block(0.19, 0.06, 0.135, body, { bevel: 0.008, taper: 1.45, taperZ: 1.1 }))
    g.at(-0.03, 0.175, 0, () => g.block(0.46, 0.095, 0.15, body, { bevel: 0.01 }))
    g.at(-0.03, 0.266, 0, () => g.block(0.47, 0.02, 0.156, s, { bevel: 0.006 }))
    // the horn, drooping to its point
    g.at(0.19, 0.225, 0, () => g.lathe([[0.066, 0], [0.056, 0.09], [0.036, 0.19], [0.012, 0.27], [0, 0.285]], 10, s), 0, 0, -Math.PI / 2 + 0.1)
    g.fine(() => { for (const z of [-0.09, 0.09]) g.at(-0.17, 0, z * 1.8, () => g.block(0.03, 0.09, 0.02, p.iron, { bevel: 0.004 })) })
    // the work in hand
    g.at(-0.02, 0.303, 0.0, () => {
      g.box(0.2, 0.018, 0.034, paint('coal', 0xffb070, 0, 1), { bevel: 0.004 })
      g.at(-0.2, 0, 0, () => g.box(0.22, 0.016, 0.03, p.iron, { bevel: 0.004 }))
    }, 0.35)
  })
  g.at(0.03, 0.806, -0.045, () => g.at(0, 0.03, 0, () => hammer(g, p, 0.36), 0.4, 0, Math.PI / 2 - 0.1))
  g.fine(() => g.hang(0, 0.45, 0.315, 0.3, () => tongs(g, p, 0.4)))
}

/** The quenching trough: a hollowed stone, iron-strapped, brim full. */
export function quenchTrough(g: PropMesh, t: ThemeConfig): void {
  const p = paints(t)
  const w = 1.3
  const h = 0.56
  const d = 0.58
  const k = 0.1
  for (const x of [-0.44, 0.44]) g.at(x, 0, 0, () => g.block(0.2, 0.12, d * 0.86, p.stoneDark, { bevel: 0.02 }))
  g.at(0, 0.1, 0, () => {
    for (const s of [-1, 1]) {
      g.at(0, 0, (s * (d - k)) / 2, () => g.block(w, h, k, p.stone, { bevel: 0.024 }))
      g.at((s * (w - k)) / 2, 0, 0, () => g.block(k, h - 0.012, d - 0.04, p.stone, { bevel: 0.024 }))
    }
    g.block(w - k, 0.12, d - k, p.stoneDark, { bevel: 0 })
    g.at(0, h - 0.085, 0, () => g.box(w - k * 1.8, 0.01, d - k * 1.8, paint('water', t.colors.water), { bevel: 0 }))
    for (const x of [-0.4, 0.4]) {
      for (const s of [-1, 1]) g.at(x, h / 2, (s * d) / 2, () => g.box(0.06, h + 0.03, 0.022, p.iron, { bevel: 0.006 }))
      for (const s of [-1, 1]) g.at(x, h + 0.008, s * (d / 2 - k / 2), () => g.box(0.06, 0.018, k + 0.04, p.iron, { bevel: 0.005 }))
      g.fine(() => { for (const y of [0.12, 0.4]) g.at(x, y, d / 2 + 0.014, () => g.lump(0.013, p.iron, 1, 5)) })
    }
  })
  // work left to cool, and tongs over the rim
  g.at(0.2, h - 0.02, 0.05, () => g.blade(0.62, 0.055, 0.016, p.steel), 0.4, 0.5, -0.45)
  g.fine(() => g.at(-0.18, h + 0.14, d / 2 + 0.03, () => tongs(g, p, 0.42), 0, 0.05))
}

/** Courses of squared stone round a w x d core. */
function masonry(g: PropMesh, p: Paints, w: number, h: number, d: number, courses: number): void {
  if (g.far) {
    g.block(w, h, d, p.stone)
    return
  }
  g.shade(0.45, () => g.block(w - 0.05, h - 0.01, d - 0.05, p.stoneDark, { bevel: 0 }))
  const ch = h / courses
  const side = (len: number, at: (x: number, y: number, fn: () => void) => void, shift: number): void => {
    let x = -len / 2
    let first = shift
    while (x < len / 2 - 0.01) {
      let b = first ? g.between(0.13, 0.18) : g.between(0.24, 0.4)
      first = 0
      if (len / 2 - (x + b) < 0.12) b = len / 2 - x
      const mid = x + b / 2
      const bw = b - 0.012
      at(mid, 0, () => g.box(bw, ch - 0.012, 0.07 + g.between(0, 0.02), p.stone, { bevel: 0.014 }))
      x += b
    }
  }
  for (let c = 0; c < courses; c++) {
    const y = (c + 0.5) * ch
    for (const s of [0, 1]) {
      g.at(0, y, 0, () => {
        side(w, (x, _y, fn) => g.at(x, 0, d / 2 - 0.02, fn), c % 2)
      }, s * Math.PI)
      g.at(0, y, 0, () => {
        side(d - 0.07, (x, _y, fn) => g.at(x, 0, w / 2 - 0.02, fn), (c + 1) % 2)
      }, Math.PI / 2 + s * Math.PI)
    }
  }
}

/** The coal hearth: masonry, a glowing bed under a riveted hood, and bellows at its side. */
export function coalHearth(g: PropMesh, t: ThemeConfig): void {
  const p = paints(t)
  const w = 1.44
  const d = 1.0
  const top = 0.78
  const ember = paint('coal', 0xffcfa0, 0, 1)
  masonry(g, p, w, top, d, 4)
  // the ash mouth, a dull glow deep inside
  g.at(0, 0.27, d / 2 + 0.022, () => {
    const o: Vec2[] = [[-0.17, -0.17], [0.17, -0.17], [0.17, 0.02], [0.12, 0.12], [0, 0.17], [-0.12, 0.12], [-0.17, 0.02]]
    g.shade(0.12, () => g.board(o, 0.03, p.stoneDark))
    g.at(0, -0.1, 0.018, () => g.board([[-0.12, -0.05], [0.12, -0.05], [0.08, 0.03], [-0.07, 0.04]], 0.004, paint('coal', 0xff9a60, 0, 0.7)))
    g.fine(() => { for (let i = 0; i < 5; i++) g.at(-0.12 + i * 0.06, -0.02, 0.026, () => g.box(0.012, 0.28, 0.012, p.iron, { bevel: 0.002 })) })
    g.fine(() => {
      for (let i = 0; i < 7; i++) {
        const a = (i / 6 - 0.5) * 2.5
        g.at(Math.sin(a) * 0.245, Math.cos(a) * 0.245 - 0.03, 0.012, () => g.box(0.1, 0.085, 0.06, p.stoneDark, { bevel: 0.014, taper: 1.12, taperZ: 1 }), 0, 0, -a)
      }
    })
  })
  // the rim and the fire
  for (const s of [-1, 1]) {
    g.at(0, top, s * (d / 2 - 0.07), () => g.block(w + 0.08, 0.1, 0.18, p.stoneDark, { bevel: 0.022 }))
    g.at(s * (w / 2 - 0.07), top, 0, () => g.block(0.18, 0.098, d - 0.18, p.stoneDark, { bevel: 0.022 }))
  }
  const heap = (u: number, v: number): number => 0.1 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v)
  const lumps = (u: number, v: number): number => heap(u, v) + 0.014 * Math.sin(u * 31 + v * 9) * Math.sin(v * 27)
  g.sheet(g.far ? 2 : 10, g.far ? 2 : 8, (u, v) => [(u - 0.5) * (w - 0.3), top + 0.025 + (g.far ? heap(u, v) : lumps(u, v)), (0.5 - v) * (d - 0.3)], ember, 0, 1, 1, 0.8)
  g.fine(() => {
    for (let i = 0; i < 26; i++) {
      const u = g.between(0.06, 0.94)
      const v = g.between(0.08, 0.92)
      const hot = g.rng() < 0.5
      const r = g.between(0.022, 0.042)
      g.at((u - 0.5) * (w - 0.32), top + 0.035 + heap(u, v), (0.5 - v) * (d - 0.32), () => g.lump(r, hot ? ember : paint('coal', 0x9a9a9a), 0.8, 5), g.between(0, 6), g.between(0, 1))
    }
    g.at(0.16, top + 0.16, 0.2, () => g.box(0.03, 0.012, 0.66, p.iron, { bevel: 0.003 }), 0.3, 0.12)
  })
  // the back wall, hood and flue
  g.at(0, top + 0.08, -d / 2 + 0.1, () => {
    if (g.far) g.block(w, 0.78, 0.2, p.stone)
    else for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) g.at(((i + 0.5) / 4 - 0.5) * w + (c % 2 ? 0.04 : -0.04), (c + 0.5) * 0.195, g.between(-0.008, 0.008), () => g.box(w / 4 - 0.012, 0.183, 0.2, p.stone, { bevel: 0.016 }))
  })
  for (const x of [-1, 1]) g.at(x * (w / 2 - 0.05), top + 0.1, d / 2 - 0.07, () => g.block(0.045, 0.72, 0.045, p.iron, { bevel: 0.006 }))
  g.at(0, top + 0.82, 0, () => {
    g.block(w + 0.1, 0.09, d + 0.06, p.iron, { bevel: 0.012 })
    g.at(0, 0.09, 0, () => g.block(w, 0.58, d - 0.04, p.iron, { bevel: 0.012, taper: 0.34, taperZ: 0.42 }))
    g.at(0, 0.65, 0, () => g.block(0.54, 0.07, 0.46, p.trim, { bevel: 0.012 }))
    g.at(0, 0.7, 0, () => g.block(0.44, 0.52, 0.36, p.iron, { bevel: 0.012, taper: 0.92 }))
    g.at(0, 1.24, 0, () => g.block(0.6, 0.05, 0.5, p.iron, { bevel: 0.01 }))
    g.fine(() => {
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) g.at((i / 8 - 0.5) * w, 0.045, s * (d / 2 + 0.032), () => g.lump(0.013, p.trim, 1, 5))
      for (const s of [-1, 1]) g.beam([s * (w / 2 - 0.02), 0.1, d / 2 - 0.02], [s * 0.245, 0.66, 0.2], 0.03, 0.014, p.trim, 0.003)
    })
  })
  // under the hood it is dark, but the fire lights the lip
  g.shade(0.4, () => g.at(0, top + 0.815, 0, () => g.box(w, 0.004, d, p.iron, { bevel: 0 })))
  bellows(g, p, w)
  // tools along the front lip
  g.fine(() => {
    g.tube([[-0.52, top - 0.06, d / 2 + 0.06], [0.52, top - 0.06, d / 2 + 0.06]], 0.011, 5, p.iron)
    for (const x of [-0.44, 0.42]) g.hang(x, top - 0.06, d / 2 + 0.075, 0.5, () => tongs(g, p, 0.44))
    g.hang(-0.3, top - 0.06, d / 2 + 0.075, 0.5, () => {
      g.tube([[0, 0, 0], [0, -0.46, 0], [0.03, -0.5, 0]], [0.008, 0.006], 4, p.iron)
    })
  })
}

function bellows(g: PropMesh, p: Paints, w: number): void {
  // a pear-shaped pair of boards with pleated leather between, its nozzle in the wall
  g.at(-w / 2 - 0.36, 0.62, 0.02, () => {
    const o: Vec2[] = []
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU
      const x = Math.cos(a) * 0.3
      o.push([x, Math.sin(a) * (0.23 - x * 0.32)])
    }
    const lay = (y: number, k: number, thick: number, dye: Paint): void =>
      g.at(0, y, 0, () => g.board(o.map(([a, b]): Vec2 => [a * k, b * k]), thick, dye), 0, -Math.PI / 2)
    lay(-0.13, 1, 0.026, p.dark)
    lay(0.13, 1, 0.026, p.dark)
    for (let i = 0; i < (g.far ? 1 : 5); i++) lay(g.far ? 0 : -0.09 + i * 0.045, i % 2 || g.far ? 0.86 : 0.97, g.far ? 0.22 : 0.04, p.leather)
    g.at(0.27, 0, 0, () => g.lathe([[0.045, 0], [0.028, 0.14], [0.034, 0.16]], 8, p.iron), 0, 0, -Math.PI / 2)
    g.tube([[-0.24, 0.15, 0], [-0.3, 0.3, 0], [-0.22, 0.44, 0]], 0.016, 5, p.wood)
    g.at(0, 0.148, 0, () => g.box(0.4, 0.016, 0.05, p.trim, { bevel: 0.004 }))
    for (const [x, z] of [[-0.16, -0.18], [-0.16, 0.18], [0.16, 0]]) g.beam([x, -0.62, z], [x, -0.14, z], 0.05, 0.05, p.wood)
  })
}

function sword(g: PropMesh, p: Paints, len: number, curve: number): void {
  g.lathe([[0, -0.2], [0.019, -0.19], [0.013, -0.165], [0.014, -0.01]], 7, p.leather)
  g.fine(() => g.at(0, -0.2, 0, () => g.lump(0.022, p.trim, 1, 6)))
  g.box(0.15, 0.022, 0.034, p.trim, { bevel: 0.007 })
  g.at(0, 0.01, 0, () => g.blade(len, 0.05, 0.015, p.steel, curve))
}

function spear(g: PropMesh, p: Paints, len: number): void {
  g.lathe([[0.012, 0], [0.018, 0.03], [0.017, len], [0, len]], 7, p.wood)
  g.at(0, len - 0.06, 0, () => g.lathe([[0.022, 0], [0.024, 0.03], [0.014, 0.12]], 7, p.trim))
  g.at(0, len + 0.03, 0, () => g.board([[0, 0], [0.045, 0.09], [0.028, 0.2], [0, 0.32], [-0.028, 0.2], [-0.045, 0.09]], 0.002, p.steel, { mid: [0, 0.12], bulge: 0.01 }))
  g.fine(() => g.at(0, len - 0.11, 0, () => g.lathe([[0.034, -0.09], [0.022, 0], [0.018, 0.03]], 7, p.clothA)))
}

function axe(g: PropMesh, p: Paints, len: number): void {
  g.lathe([[0.02, 0], [0.016, 0.05], [0.017, len], [0, len + 0.01]], 7, p.wood)
  g.at(0, len - 0.1, 0, () => {
    g.board([[-0.05, -0.03], [0.04, -0.04], [0.15, -0.12], [0.175, 0], [0.15, 0.12], [0.04, 0.04], [-0.05, 0.03]], 0.012, p.steel, { mid: [0.05, 0], bulge: 0.01 })
    g.box(0.06, 0.09, 0.045, p.iron, { bevel: 0.008 })
  })
}

/** A round shield facing +z, boss and rim. */
function shield(g: PropMesh, p: Paints, r: number): void {
  g.at(0, 0, 0, () => {
    g.lathe([[r, -0.012], [r, 0.012], [r * 0.6, 0.045], [r * 0.24, 0.058]], 18, p.clothA)
    g.lathe([[r * 0.24, 0.056], [r * 0.23, 0.085], [r * 0.12, 0.12], [0, 0.128]], 10, p.trim)
    g.fine(() => {
      g.ring(r, 0.016, 0, 18, p.trim, 5)
      g.lathe([[r * 0.68, 0.041], [r * 0.6, 0.049]], 18, p.clothB)
      for (let i = 0; i < 8; i++) g.at(0, 0, 0, () => g.at(0, 0.024, r * 0.86, () => g.lump(0.013, p.trim, 1, 5)), (i / 8) * TAU)
    })
    g.lathe([[0, -0.01], [r, -0.012]], 14, p.dark)
  }, 0, Math.PI / 2)
}

/** Spears, swords and axes standing in a notched rack, a shield leaning on it. */
export function weaponRack(g: PropMesh, t: ThemeConfig, variant: number): void {
  const p = paints(t)
  const w = 1.7
  for (const x of [-w / 2, w / 2]) {
    g.beam([x, 0, 0.26], [x, 1.5, -0.1], 0.075, 0.07, p.dark)
    g.beam([x, 0, -0.3], [x, 1.36, -0.1], 0.065, 0.06, p.dark)
    g.fine(() => { g.beam([x, 0.42, 0.18], [x, 0.42, -0.26], 0.05, 0.05, p.wood); g.at(x, 1.5, -0.1, () => g.block(0.1, 0.05, 0.1, p.trim, { bevel: 0.012 })) })
  }
  for (const [y, z] of [[1.28, -0.02], [0.3, 0.2]]) {
    g.at(0, y, z, () => g.box(w + 0.16, 0.075, 0.07, p.wood))
    g.fine(() => { for (let i = 0; i < 8; i++) g.at(-0.77 + i * 0.22, y, z + 0.055, () => g.box(0.034, 0.06, 0.07, p.dark, { bevel: 0.006 })) })
  }
  const lean = -0.215
  for (let i = 0; i < 7; i++) {
    const x = -0.66 + i * 0.22
    const kind = (i + variant * 2) % 7
    g.at(x, 0.05, 0.3, () => {
      if (kind === 0 || kind === 3 || kind === 6) spear(g, p, g.choose(1.55, 1.75))
      else if (kind === 1 || kind === 5) g.at(0, 0.3, 0, () => sword(g, p, 0.86, variant % 2 ? 0.1 : 0))
      else axe(g, p, g.choose(1.15, 1.3))
    }, 0, lean)
  }
  g.at(0.5, 0.33, 0.42, () => shield(g, p, 0.33), 0.12, -0.24)
}

/** A cuirass, helm and shoulder guards on a cross-shaped stand. */
export function armorRack(g: PropMesh, t: ThemeConfig): void {
  const p = paints(t)
  g.block(0.52, 0.07, 0.42, p.dark, { bevel: 0.016 })
  g.at(0, 0.06, 0, () => g.block(0.075, 1.6, 0.075, p.wood))
  g.at(0, 1.36, 0, () => g.box(0.62, 0.065, 0.065, p.wood))
  g.fine(() => { for (const s of [-1, 1]) g.beam([s * 0.2, 0.07, 0], [0, 0.4, 0], 0.045, 0.045, p.wood) })
  const deep = 0.66
  // torso: rows of lamellae, each lapping the one below, laced in the faction's dye
  const waist: Vec2[] = [[0.205, 0.86], [0.2, 0.94], [0.225, 1.04], [0.25, 1.14], [0.255, 1.24], [0.225, 1.34]]
  if (g.far) g.lathe([...waist, [0.12, 1.42]], 14, p.iron, { deep })
  else {
    for (let i = 0; i + 1 < waist.length; i++) {
      const [r0, y0] = waist[i]
      const [r1, y1] = waist[i + 1]
      g.lathe([[r0 - 0.008, y0 - 0.02], [r0 + 0.016, y0 - 0.018], [r1 + 0.002, y1 + 0.004]], 20, i === 4 ? p.trim : { ...p.iron, vary: 0.34 }, { deep, flat: true })
      g.lathe([[r0 + 0.017, y0 + 0.002], [r0 + 0.0165, y0 + 0.014]], 20, p.clothA, { deep })
    }
    g.lathe([[0.232, 1.335], [0.19, 1.395], [0.105, 1.425], [0.1, 1.41]], 18, p.leather, { deep })
    g.lathe([[0.212, 0.885], [0.222, 0.885], [0.222, 0.935], [0.208, 0.935]], 18, p.leather, { deep })
    g.at(0, 0.91, 0.147, () => g.box(0.075, 0.06, 0.02, p.trim, { bevel: 0.008 }))
  }
  // skirt plates
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU
    g.at(Math.sin(a) * 0.205, 0.87, Math.cos(a) * 0.205 * deep, () => {
      g.flutter(0, 0.5, () => {
        g.fine(() => { for (let k = 0; k < 3; k++) g.at(0, -0.045 - k * 0.085, 0.012 + k * 0.014, () => g.box(0.142, 0.094, 0.012, k === 2 ? p.trim : p.iron, { bevel: 0.005 }), 0, -0.16) })
        g.at(0, -0.14, 0.006, () => g.box(0.15, 0.28, 0.008, p.clothA, { bevel: 0.002 }), 0, -0.16)
      })
    }, a)
  }
  // shoulders
  for (const s of [-1, 1]) {
    g.at(s * 0.27, 1.37, 0, () => {
      for (let k = 0; k < (g.far ? 1 : 4); k++) g.at(s * (0.02 + k * 0.022), -0.02 - k * 0.062, 0, () => g.box(0.022, g.far ? 0.26 : 0.082, 0.2 + k * 0.012, k === 0 ? p.trim : p.iron, { bevel: 0.007 }), 0, 0, s * (0.55 - k * 0.1))
    })
  }
  // helm
  g.at(0, 1.56, 0, () => {
    g.lathe([[0.128, 0], [0.136, 0.07], [0.12, 0.15], [0.075, 0.21], [0.02, 0.235], [0, 0.236]], 14, p.iron, { deep: 1.12 })
    g.lathe([[0.13, -0.004], [0.148, -0.004], [0.146, 0.034], [0.136, 0.036]], 14, p.trim, { deep: 1.12 })
    g.at(0, 0.03, 0.155, () => g.box(0.2, 0.014, 0.075, p.trim, { bevel: 0.005 }), 0, 0.3)
    g.fine(() => {
      for (let k = 0; k < 3; k++) g.lathe([[0.136 + k * 0.018, -0.02 - k * 0.045], [0.158 + k * 0.018, -0.06 - k * 0.045]], 14, k === 2 ? p.trim : p.iron, { deep: 1.12 })
      for (let k = 0; k < 5; k++) g.at(0, 0, 0, () => g.beam([0, 0.05, 0.152], [0, 0.222, 0.05], 0.012, 0.01, p.trim, 0.003), -0.9 + k * 0.45)
      const horn: Vec[] = [[0.03, 0.06, 0.165], [0.1, 0.13, 0.17], [0.13, 0.23, 0.15], [0.12, 0.31, 0.12]]
      for (const s of [-1, 1]) g.tube(horn.map(([x, y, z]): Vec => [x * s, y, z]), [0.013, 0.003], 5, p.trim)
    })
    g.at(0, 0.235, 0, () => g.lathe([[0.022, 0], [0.026, 0.02], [0, 0.05]], 8, p.trim))
  })
  g.fine(() => g.at(0.2, 0.07, 0.12, () => g.hang(0, 0.36, 0, 0, () => bucket(g, p, 0.085, 0.12, false))))
}
