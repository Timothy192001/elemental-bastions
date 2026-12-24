// The street's own props: well, bench, signpost and lantern post.
import type { PropMesh, Vec, Vec2 } from './mesh-kit.ts'
import type { TileId } from './atlas.ts'
import type { ThemeConfig } from './theme.ts'
import { finial, lantern, lashing, paint, paints, type Paints } from './goods.ts'

const TAU = Math.PI * 2

/** A coopered bucket hanging from the origin by its bail. */
export function bucket(g: PropMesh, p: Paints, r: number, h: number, full: boolean): void {
  const arc: Vec[] = []
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI
    arc.push([-Math.cos(a) * r, -r * 1.15 + Math.sin(a) * r * 1.15, 0])
  }
  g.tube(arc, 0.008, 4, p.iron)
  g.at(0, -r * 1.15 - h, 0, () => {
    g.lathe([[r * 0.8, 0], [r, h + 0.02], [r * 0.88, h + 0.02], [r * 0.84, h * 0.7]], 12, p.wood, { flat: true })
    for (const k of [0.2, 0.75]) g.lathe([[r * (0.8 + 0.2 * k), h * k - 0.014], [r * (0.8 + 0.2 * k) + 0.012, h * k - 0.014], [r * (0.8 + 0.2 * k) + 0.014, h * k + 0.014], [r * (0.8 + 0.2 * k), h * k + 0.014]], 12, p.iron)
    g.disc(r * 0.86, h * 0.72, 10, full ? paint('water', 0x35525c) : p.dark)
  })
}

/** A stone wellhead with a shingled roof, windlass, pulley and bucket. */
export function well(g: PropMesh, t: ThemeConfig): void {
  const p = paints(t)
  const r = 0.78
  const courses = 3
  if (g.far) g.lathe([[r + 0.06, 0], [r, 0.66], [r + 0.08, 0.68], [r + 0.08, 0.8], [r - 0.2, 0.8], [r - 0.2, 0.3]], 20, p.stone, { flat: true })
  else {
    // the shaft behind the stones, then the stones themselves
    g.shade(0.5, () => g.lathe([[r - 0.05, 0], [r - 0.05, 0.7], [r - 0.18, 0.7], [r - 0.18, 0.2]], 20, p.stoneDark))
    for (let c = 0; c < courses; c++) {
      const n = 13
      for (let i = 0; i < n; i++) {
        const a = ((i + (c % 2) * 0.5) / n) * TAU
        const w = (TAU * r) / n
        g.at(0, 0, 0, () => g.at(0, 0.115 + c * 0.222, r - 0.06 + g.between(-0.014, 0.014), () => g.box(w * g.between(0.93, 0.98), 0.212, 0.2, p.stone, { bevel: 0.024 }), g.between(-0.03, 0.03)), a)
      }
    }
    for (let i = 0; i < 9; i++) g.at(0, 0, 0, () => g.at(0, 0.735, r - 0.07, () => g.box(((TAU * r) / 9) * 0.99, 0.13, 0.32, p.stoneDark, { bevel: 0.028 })), (i / 9) * TAU)
  }
  g.lathe([[r + 0.26, 0], [r + 0.22, 0.05], [r, 0.055]], 20, p.stoneDark)
  g.disc(r - 0.17, 0.32, 18, paint('water', 0x1d333c))
  // posts, windlass
  for (const x of [-1, 1]) {
    g.beam([x * (r + 0.02), 0.02, 0], [x * (r - 0.02), 2.05, 0], 0.13, 0.13, p.dark, 0.016)
    g.fine(() => { for (const z of [-1, 1]) g.beam([x * (r + 0.02), 0.06, z * 0.36], [x * (r + 0.01), 0.74, z * 0.05], 0.07, 0.07, p.wood) })
    g.beam([x * (r - 0.02), 1.62, 0], [x * (r - 0.44), 2.0, 0], 0.06, 0.07, p.wood)
  }
  g.at(0, 1.22, 0, () => g.at(0, 0, 0, () => {
    g.lathe([[0.085, -r + 0.07], [0.085, r - 0.07]], 12, p.wood)
    g.fine(() => { for (let i = 0; i < 9; i++) g.ring(0.1, 0.016, -0.14 + i * 0.033, 10, p.rope, 4) })
    g.lathe([[0.03, -r - 0.16], [0.03, r + 0.2]], 7, p.iron)
  }, 0, 0, Math.PI / 2))
  g.tube([[-r - 0.18, 1.22, 0], [-r - 0.2, 1.22, 0], [-r - 0.21, 1.42, 0.13], [-r - 0.23, 1.43, 0.135], [-r - 0.4, 1.43, 0.135]], 0.018, 5, p.iron)
  g.at(-r - 0.33, 1.43, 0.135, () => g.lathe([[0.022, -0.08], [0.03, 0], [0.022, 0.08], [0, 0.085]], 7, p.wood), 0, 0, Math.PI / 2)
  // the pulley under the ridge beam
  g.at(0.16, 1.86, 0, () => {
    g.at(0, 0, 0, () => g.lathe([[0.02, -0.02], [0.115, -0.028], [0.09, 0], [0.115, 0.028], [0.02, 0.02]], 14, p.iron), 0, 0, Math.PI / 2)
    g.fine(() => { for (const s of [-1, 1]) g.at(s * 0.042, 0.06, 0, () => g.box(0.012, 0.24, 0.05, p.iron, { bevel: 0.003 })) })
  })
  g.tube([[0.12, 1.3, 0.06], [0.16, 1.86, 0.1]], 0.012, 4, p.rope)
  g.hang(0.16, 1.86, -0.1, 0.35, () => {
    g.tube([[0, 0, 0], [0, -0.42, 0]], 0.012, 4, p.rope)
    g.at(0, -0.42, 0, () => bucket(g, p, 0.15, 0.24, true), 0.5)
  })
  roof(g, p)
  g.fine(() => { for (const x of [-1, 1]) g.at(x * 1.02, 2.56, 0, () => finial(g, t, p, 0.06)) })
}

/** The well's own little roof: rafters and overlapping shingles on both slopes. */
function roof(g: PropMesh, p: Paints): void {
  const ridge = 2.58
  const eave = 2.0
  const deep = 0.72
  const wide = 1.02
  g.beam([-wide, ridge - 0.07, 0], [wide, ridge - 0.07, 0], 0.09, 0.09, p.dark)
  g.at(0, 2.04, 0, () => g.box(1.7, 0.09, 0.1, p.dark))
  for (const x of [-0.76, 0.76]) for (const s of [-1, 1]) g.beam([x, eave - 0.02, s * deep], [x, ridge - 0.08, 0], 0.07, 0.06, p.wood)
  const len = Math.hypot(ridge - eave, deep)
  const pitch = Math.atan2(ridge - eave, deep)
  const rows = g.far ? 1 : 5
  const cols = g.far ? 1 : 8
  for (const s of [0, 1]) {
    g.at(0, 0, 0, () => g.at(0, ridge, 0, () => {
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const w = (wide * 2.06) / cols
          const l = (len / rows) * 1.28
          const off = g.far ? 0 : (j % 2) * 0.5 - 0.25
          g.at((i + 0.5 + off) * w - wide * 1.03, 0.012, (j + 0.5) * (len / rows) + 0.02, () => g.box(w - (g.far ? 0 : 0.012), 0.024, l + g.between(-0.02, 0.02), paint(g.far ? 'planks' : 'wood', p.wood.color, 0.34), { bevel: 0.006 }), 0, g.far ? 0 : -0.05)
        }
      }
    }, 0, pitch), s * Math.PI)
  }
  g.at(0, ridge + 0.02, 0, () => g.box(wide * 2.1, 0.05, 0.13, { ...p.trim, tile: 'iron' }, { bevel: 0.015 }))
}

/** A pegged timber bench, dyed cushion or carved back by variant. */
export function bench(g: PropMesh, t: ThemeConfig, variant: number): void {
  const p = paints(t)
  const w = 1.7
  for (let i = 0; i < 3; i++) g.at(g.between(-0.008, 0.008), 0.46, -0.15 + i * 0.15, () => g.box(w - g.between(0, 0.02), 0.055, 0.142, p.wood, { bevel: 0.012 }))
  for (const x of [-0.62, 0.62]) {
    g.at(x, 0, 0, () => {
      // a trestle cut in a curve
      const o: Vec2[] = [[-0.22, 0], [-0.13, 0], [-0.07, 0.07], [0.07, 0.07], [0.13, 0], [0.22, 0], [0.2, 0.06], [0.12, 0.18], [0.12, 0.28], [0.2, 0.43], [-0.2, 0.43], [-0.12, 0.28], [-0.12, 0.18], [-0.2, 0.06]]
      g.board(o, 0.075, p.dark, { mid: [0, 0.22] })
    }, Math.PI / 2)
    g.fine(() => g.at(x * 1.09, 0.22, 0, () => g.box(0.03, 0.1, 0.028, p.wood, { bevel: 0.006 })))
    g.fine(() => { for (const z of [-0.15, 0, 0.15]) g.at(x, 0.489, z, () => g.lathe([[0.013, -0.004], [0.011, 0.005], [0, 0.007]], 6, p.dark)) })
  }
  g.at(0, 0.22, 0, () => g.box(1.42, 0.075, 0.035, p.wood))
  if (variant % 2) {
    for (const x of [-0.7, 0.7]) g.beam([x, 0.44, -0.2], [x, 0.98, -0.32], 0.07, 0.05, p.dark)
    for (const [y, h] of [[0.68, 0.09], [0.86, 0.15]]) g.at(0, y, -0.225 - (y - 0.44) * 0.2, () => g.box(w, h, 0.032, p.wood), 0, -0.2)
  } else {
    g.at(-0.38, 0.52, 0, () => g.box(0.6, 0.075, 0.4, p.clothA, { bevel: 0.032 }))
    g.fine(() => { for (const x of [-0.6, -0.16]) g.at(x, 0.522, 0, () => g.box(0.03, 0.08, 0.405, p.clothB, { bevel: 0.03 })) })
  }
}

/** A direction board: tail at -x, point at +x. */
function arrow(g: PropMesh, p: Paints, len: number, h: number, mark: TileId): void {
  const y = h / 2
  const tip = len / 2
  const back = -len / 2
  g.board([[back, -y], [tip - h * 0.55, -y], [tip, 0], [tip - h * 0.55, y], [back, y], [back + h * 0.3, 0]], 0.036, p.wood, { mid: [0, 0] })
  g.at(-0.02, 0, 0, () => g.board([[-y * 0.82, -y * 0.82], [y * 0.82, -y * 0.82], [y * 0.82, y * 0.82], [-y * 0.82, y * 0.82]], 0.044, paint('wood', 0xcfa76c, 0.1), { face: mark }))
  g.fine(() => { for (const s of [-1, 1]) g.at(back + h * 0.42, s * y * 0.55, 0, () => g.box(0.022, 0.022, 0.052, p.iron, { bevel: 0.006 })) })
}

/** A signpost whose boards point different ways. */
export function signpost(g: PropMesh, t: ThemeConfig, variant: number): void {
  const p = paints(t)
  g.block(0.5, 0.14, 0.5, p.stoneDark, { bevel: 0.03, taper: 0.9 })
  g.at(0, 0.14, 0, () => g.block(0.34, 0.16, 0.34, p.stone, { bevel: 0.03, taper: 0.82 }))
  g.at(0, 0.28, 0, () => g.block(0.13, 2.34, 0.13, p.dark, { bevel: 0.018, taper: 0.86 }))
  g.fine(() => { for (const y of [0.36, 2.44]) g.at(0, y, 0, () => g.box(0.152, 0.05, 0.152, p.iron, { bevel: 0.01 })) })
  g.at(0, 2.62, 0, () => finial(g, t, p, 0.13))
  const n = variant % 2 ? 4 : 3
  let yaw = g.choose(-0.3, 0.3)
  for (let i = 0; i < n; i++) {
    const y = 2.28 - i * 0.27
    const mark = (['mark1', 'mark3', 'mark0', 'mark2'] as const)[(i + variant) % 4]
    g.at(0, y, 0, () => g.at(0.24, 0, 0.088, () => arrow(g, p, 0.92 - i * 0.04, 0.2, mark), 0, 0, g.between(-0.05, 0.05)), yaw)
    yaw += 1.35 + g.choose(-0.3, 0.5)
  }
  if (variant % 2 === 0) g.fine(() => g.at(0, 1.3, 0, () => { lashing(g, p, 0.1); g.hang(0.1, 0, 0.06, 0.8, () => g.board([[0, 0], [-0.05, -0.34], [0.03, -0.28], [0.09, -0.36], [0.07, 0]], 0.004, p.clothA, { mid: [0.02, -0.1] })) }))
}

/** A forged lantern post on a stone foot: one arm, or two. */
export function streetLantern(g: PropMesh, t: ThemeConfig, variant: number): void {
  const p = paints(t)
  g.block(0.56, 0.16, 0.56, p.stoneDark, { bevel: 0.03 })
  g.at(0, 0.16, 0, () => g.block(0.42, 0.3, 0.42, p.stone, { bevel: 0.035, taper: 0.74 }))
  g.at(0, 0.44, 0, () => {
    g.lathe([[0.13, 0], [0.13, 0.05], [0.075, 0.12], [0.06, 0.2], [0.05, 1.2], [0.075, 1.23], [0.075, 1.29], [0.048, 1.32], [0.038, 2.5], [0.06, 2.53], [0.06, 2.6], [0.036, 2.63]], 8, p.iron, { flat: true })
    g.at(0, 2.63, 0, () => finial(g, t, p, 0.065))
  })
  g.fine(() => { for (let i = 0; i < 4; i++) g.at(0, 0, 0, () => g.at(0.11, 0.49, 0.11, () => g.lump(0.02, p.trim, 1, 5)), (i / 4) * TAU) })
  const y = 2.86
  for (const s of variant % 2 ? [1, -1] : [1]) {
    g.at(0, y, 0, () => {
      const arm: Vec[] = [[0.03, -0.02, 0], [0.2, 0.1, 0], [0.42, 0.13, 0], [0.6, 0.07, 0], [0.68, -0.03, 0], [0.63, -0.1, 0], [0.57, -0.06, 0]]
      g.tube(g.far ? [arm[0], arm[2], arm[4]] : arm, [0.026, 0.014], 6, p.iron)
      const brace: Vec[] = [[0.03, -0.44, 0], [0.16, -0.36, 0], [0.24, -0.18, 0], [0.22, -0.04, 0], [0.13, -0.03, 0], [0.1, -0.12, 0], [0.16, -0.16, 0]]
      g.fine(() => {
        g.tube(brace, [0.018, 0.01], 5, p.iron)
        for (const h of [-0.02, -0.44]) g.at(0, h, 0, () => g.lathe([[0.054, -0.025], [0.062, -0.025], [0.062, 0.025], [0.05, 0.025]], 8, p.trim))
      })
      g.at(0.66, -0.07, 0, () => lantern(g, t, p, 0.42, 0.14))
    }, s > 0 ? 0 : Math.PI)
  }
}
