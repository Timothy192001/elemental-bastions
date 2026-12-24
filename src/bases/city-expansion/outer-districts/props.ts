// Everything smaller than a house: trees, walls, lamps, wares. Same rules as `buildings.ts`.
import { banner, chimney, type Hand } from './buildings.ts'
import type { V3 } from './shape.ts'
import type { ModelId } from './types.ts'

type Small = Exclude<ModelId, 'cottage' | 'townhouse' | 'towerhouse' | 'longhouse' | 'workshop' | 'atelier' | 'hall' | 'stand' | 'pavilion' | 'arch' | 'colonnade' | 'monument'>

function crate({ s }: Hand, x: number, y: number, z: number, a: number, yaw: number): void {
  s.at(x, y, z, yaw, () => {
    s.box(0, 0.02, 0, a * 0.94, a * 0.94, a * 0.94, 'timber', { shade: 0.86 })
    for (const e of [-1, 1]) for (const q of [-1, 1]) s.box(e * a * 0.46, 0, q * a * 0.46, a * 0.13, a, a * 0.13, 'timber')
    for (const h of [0, a * 0.87]) for (const e of [-1, 1]) {
      s.box(0, h, e * a * 0.46, a, a * 0.13, a * 0.12, 'timber', { shade: 1.06 })
      s.box(e * a * 0.46, h, 0, a * 0.12, a * 0.13, a, 'timber', { shade: 1.06 })
    }
  })
}

function barrel({ s, fine }: Hand, x: number, y: number, z: number, h: number, r: number): void {
  s.lathe(x, y, z, [[r * 0.8, 0], [r * 0.96, h * 0.25], [r, h * 0.5], [r * 0.96, h * 0.75], [r * 0.8, h], [r * 0.72, h], [r * 0.72, h - 0.05]], fine ? 12 : 7, 'timber', { round: true })
  for (const k of [0.12, 0.36, 0.64, 0.86]) {
    const b = r * (0.8 + 0.2 * Math.sin(k * Math.PI)) + 0.012
    s.lathe(x, y + h * k - 0.03, z, [[b, 0], [b, 0.06]], fine ? 12 : 7, 'metal', { round: true, cap: false })
  }
}

function trunk({ s, fine, rnd }: Hand, h: number, r: number, bend: number): V3 {
  const a = rnd() * 6.28
  const path = [0, 0.12, 0.35, 0.62, 1].map((k): V3 => [Math.sin(a + k * 3) * bend * k, k * h, Math.cos(a + k * 2.4) * bend * k])
  s.tube(path, (k) => r * (1.55 - Math.min(1, k * 5) * 0.55) * (1 - k * 0.55), fine ? 9 : 5, 'bark')
  if (fine) for (let i = 0; i < 4; i++) {
    const q = a + i * 1.6
    s.tube([[Math.sin(q) * r * 0.8, 0.22, Math.cos(q) * r * 0.8], [Math.sin(q) * r * 2.4, -0.04, Math.cos(q) * r * 2.4]], (k) => r * 0.42 * (1 - k * 0.7), 5, 'bark', { shade: 0.9 })
  }
  return path[4]
}

export const PROPS: Readonly<Record<Small, (h: Hand) => void>> = {
  tree: (h) => {
    const { s, fine, rnd } = h
    const top = trunk(h, 4.4, 0.24, 0.35)
    const boughs = 6
    for (let i = 0; i < boughs; i++) {
      const a = (i / boughs) * Math.PI * 2 + rnd() * 0.5
      const out = 1.25 + rnd() * 0.35
      const y = 3.9 + (i % 3) * 0.85 + rnd() * 0.3
      const end: V3 = [Math.sin(a) * out, y, Math.cos(a) * out]
      if (fine) s.tube([[top[0] * 0.6, 2.5 + (i % 3) * 0.4, top[2] * 0.6], [end[0] * 0.5, y - 0.8, end[2] * 0.5], end], (k) => 0.11 - k * 0.07, 5, 'bark', { shade: 0.9 })
      s.leaves(end[0], y + 0.2, end[2], 1.55, 1.25, 1.55, fine ? 34 : 11, fine ? 1.3 : 2, rnd, 0.07)
    }
    s.leaves(0, 6.1, 0, 1.9, 1.6, 1.9, fine ? 44 : 14, fine ? 1.35 : 2.1, rnd, 0.08)
  },
  tallTree: (h) => {
    const { s, fine, rnd, faction } = h
    trunk(h, 9.4, 0.2, 0.22)
    // Tiers for Tide and Flame, a tall plume for Stone and Gale.
    const layered = faction === 'tide' || faction === 'flame'
    const n = layered ? 10 : 7
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1)
      const y = 2.2 + k * 7.9
      const r = layered ? 2.2 * (1 - k * 0.84) : 0.7 + Math.sin((k * 0.84 + 0.13) * Math.PI) * 1.3
      s.leaves(0, y, 0, r, layered ? 0.95 : 1.2, r, Math.round((fine ? 26 : 8) * (0.35 + r * 0.42)), fine ? 1.1 : 1.8, rnd, 0.05 + k * 0.05)
    }
  },
  gardenWall: ({ s, fine, faction, rnd }) => {
    s.box(0, 0, 0, 4, 0.95, 0.42, 'masonry')
    s.box(0, 0.95, 0, 4, 0.13, 0.56, 'trim', { bottom: true })
    if (!fine) return
    s.box(-1.86, 0, 0, 0.28, 1.2, 0.54, 'trim')
    if (faction !== 'flame') for (const x of [-0.9, 0.7]) s.leaves(x, 1.1, 0, 0.55, 0.32, 0.27, 8, 0.44, rnd, 0.015)
  },
  balustrade: ({ s, t, fine }) => {
    s.box(0, 0, 0, 4, 0.16, 0.42, 'trim')
    s.box(0, 0.92, 0, 4, 0.16, 0.4, 'trim', { bottom: true })
    s.box(-1.82, 0, 0, 0.34, 1.1, 0.44, 'trim')
    const n = fine ? 9 : 4
    for (let i = 0; i < n; i++) {
      const x = -1.4 + (3.1 * i) / (n - 1)
      if (t.corner === 'timber') s.box(x, 0.16, 0, 0.17, 0.76, 0.17, 'masonry')
      else s.lathe(x, 0.16, 0, [[0.1, 0], [0.06, 0.08], [0.12, 0.3], [0.05, 0.62], [0.1, 0.76]], fine ? 8 : 4, 'trim', { round: true, cap: false })
    }
  },
  planter: ({ s, rnd, fine }) => {
    s.box(0, 0, 0, 2.3, 0.12, 1, 'trim')
    s.box(0, 0.12, 0, 2.1, 0.5, 0.8, 'masonry', { taper: 1.05 })
    s.box(0, 0.6, 0, 2.36, 0.1, 1.04, 'trim', { top: 'soil', bottom: true })
    for (const x of [-0.7, 0, 0.7]) s.leaves(x, 0.98, 0, 0.46, 0.5, 0.42, fine ? 11 : 4, 0.62, rnd, 0.03)
  },
  bench: ({ s, t }) => {
    for (const x of [-0.8, 0.8]) s.box(x, 0, 0, 0.22, 0.42, 0.56, t.corner === 'timber' ? 'timber' : 'trim', { taper: [1, 0.86] })
    for (const z of [-0.2, 0, 0.2]) s.box(0, 0.42, z, 2.06, 0.07, 0.17, 'timber', { bottom: true })
    for (const x of [-0.8, 0.8]) s.tube([[x, 0.44, -0.27], [x, 0.94, -0.36]], () => 0.035, 5, 'metal')
    for (const y of [0.6, 0.8]) s.box(0, y, -0.32, 2.06, 0.12, 0.05, 'timber', { bottom: true })
  },
  lantern: ({ s, t, faction, fine }) => {
    if (faction === 'stone' || faction === 'flame') {
      s.box(0, 0, 0, 0.62, 0.26, 0.62, 'trim')
      s.box(0, 0.26, 0, 0.36, 1.75, 0.36, 'masonry', { taper: 0.82 })
      s.box(0, 2.01, 0, 0.62, 0.12, 0.62, 'trim', { bottom: true })
      s.box(0, 2.13, 0, 0.34, 0.5, 0.34, 'lamp')
      for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) s.box(x, 2.13, z, 0.08, 0.5, 0.08, 'trim')
      s.at(0, 2.63, 0, 0, () => s.roof(0, 0.56, 0.56, 0.42, { line: t.roofLine, over: 0.14, lift: t.lift * 0.2, fine: false }))
      s.box(0, 3.02, 0, 0.12, 0.2, 0.12, 'trim', { taper: 0.4 })
      return
    }
    s.lathe(0, 0, 0, [[0.28, 0], [0.28, 0.14], [0.12, 0.34], [0.07, 0.5], [0.05, 2.3], [0.1, 2.4]], fine ? 9 : 5, 'metal', { round: true })
    s.lathe(0, 2.44, 0, [[0.09, 0], [0.22, 0.12], [0.24, 0.42], [0.12, 0.56]], 6, 'lamp')
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.52
      s.tube([[Math.sin(a) * 0.1, 2.42, Math.cos(a) * 0.1], [Math.sin(a) * 0.27, 2.62, Math.cos(a) * 0.27], [Math.sin(a) * 0.25, 2.88, Math.cos(a) * 0.25]], () => 0.016, 3, 'metal')
    }
    s.lathe(0, 2.98, 0, [[0.36, 0], [0.18, 0.12], [0.05, 0.24], [0, 0.38]], 6, 'metal')
  },
  brazier: ({ s, faction, fine }) => {
    s.box(0, 0, 0, 0.9, 0.2, 0.9, 'trim')
    if (faction === 'tide' || faction === 'gale') {
      // A clear lamp of glass and light instead of coals.
      s.lathe(0, 0.2, 0, [[0.3, 0], [0.16, 0.2], [0.13, 0.8], [0.4, 1.1], [0.46, 1.25]], fine ? 12 : 6, 'polish', { round: true, cap: 'metal' })
      s.lathe(0, 1.45, 0, [[0.05, 0], [0.26, 0.14], [0.28, 0.34], [0.1, 0.56], [0, 0.68]], fine ? 10 : 6, 'lamp', { round: true })
      return
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      s.tube([[Math.sin(a) * 0.42, 0.2, Math.cos(a) * 0.42], [Math.sin(a) * 0.16, 0.75, Math.cos(a) * 0.16], [Math.sin(a) * 0.46, 1.3, Math.cos(a) * 0.46]], () => 0.045, 5, 'metal')
    }
    s.lathe(0, 0.95, 0, [[0.1, 0], [0.42, 0.18], [0.56, 0.5], [0.58, 0.56], [0.5, 0.56], [0.48, 0.46]], fine ? 12 : 7, 'metal', { cap: 'ember' })
    for (let i = 0; i < 6; i++) s.at(Math.sin(i * 2.1) * 0.24, 1.42, Math.cos(i * 2.1) * 0.24, i, () => s.box(0, 0, 0, 0.24, 0.2, 0.2, 'ember', { taper: 0.6 }), 0.3)
    s.lathe(0, 1.5, 0, [[0.2, 0], [0.17, 0.2], [0, 0.64]], 5, 'ember')
  },
  banner: ({ s, t, faction }) => {
    s.box(0, 0, 0, 0.8, 0.34, 0.8, 'trim', { taper: 0.86 })
    s.lathe(0, 0.34, 0, [[0.2, 0], [0.12, 0.2], [0.075, 0.4], [0.055, 7.2]], 7, t.corner === 'timber' ? 'timber' : 'metal', { round: true })
    s.lathe(0, 7.5, 0, [[0.06, 0], [0.13, 0.12], [0.05, 0.26], [0, 0.6]], 6, 'metal')
    s.tube([[-0.78, 7.1, 0.12], [0.78, 7.1, 0.12]], () => 0.035, 5, 'metal')
    s.at(0, 2.7, 0, 0, () => banner(s, 1.4, 4.36, 0.14, 0.22, faction))
  },
  bunting: ({ s }) => {
    const y = (k: number): number => 1.42 - Math.sin(k * Math.PI) * 0.7
    const n = 11
    s.tube(Array.from({ length: n + 1 }, (_, i): V3 => [-3.7 + (7.4 * i) / n, y(i / n), 0]), () => 0.014, 3, 'timber')
    for (let i = 0; i < n; i++) {
      const a: V3 = [-3.62 + (7.4 * i) / n, y((i + 0.12) / n), 0]
      const b: V3 = [-3.12 + (7.4 * i) / n, y((i + 0.88) / n), 0]
      const c: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.6, 0]
      const o = { shade: [1, 0.66, 0.86][i % 3], sway: [0, 0.13, 0] }
      s.face([a, c, b], 'cloth', o)
      s.face([b, c, a], 'cloth', o)
    }
  },
  crates: (h) => {
    crate(h, -0.42, 0, 0.1, 0.9, 0.12)
    crate(h, 0.52, 0, -0.1, 0.72, -0.2)
    crate(h, -0.34, 0.9, 0.06, 0.66, 0.5)
    h.s.lathe(0.42, 0, 0.5, [[0.12, 0], [0.2, 0.12], [0.18, 0.3], [0.08, 0.38]], 7, 'cloth', { round: true, shade: 0.7 })
  },
  barrels: (h) => {
    barrel(h, -0.45, 0, -0.1, 1.02, 0.4)
    barrel(h, 0.4, 0, -0.2, 0.9, 0.36)
    h.s.at(0.1, 0.3, 0.42, Math.PI / 2, () => barrel(h, 0, -0.32, 0, 0.64, 0.24), Math.PI / 2)
  },
  rack: ({ s, rnd, fine }) => {
    for (const x of [-1.1, 1.1]) {
      s.box(x, 0, 0.3, 0.09, 1.5, 0.09, 'timber')
      s.box(x, 0, -0.32, 0.09, 2.1, 0.09, 'timber')
    }
    for (const [y, z] of [[0.35, 0.1], [0.85, 0.02], [1.35, -0.1]]) {
      s.box(0, y, z, 2.3, 0.06, 0.62, 'timber', { bottom: true })
      if (fine) for (let x = -0.95; x <= 1; x += 0.32) {
        const r = 0.08 + rnd() * 0.06
        const k = 0.16 + rnd() * 0.16
        s.lathe(x, y + 0.06, z + (rnd() - 0.5) * 0.16, [[r * 0.7, 0], [r, k * 0.5], [r * 0.55, k]], 7, (['polish', 'metal', 'cloth'] as const)[Math.floor(rnd() * 3)], { round: true })
      }
    }
    const quad: V3[] = [[-1.28, 1.72, 0.48], [1.28, 1.72, 0.48], [1.24, 2.15, -0.46], [-1.24, 2.15, -0.46]]
    s.face(quad, 'cloth', { sway: [0.03, 0.03, 0, 0] })
    s.face([quad[1], quad[0], quad[3], quad[2]], 'cloth', { shade: 0.5, sway: [0.03, 0.03, 0, 0] })
  },
  bed: ({ s, rnd, fine }) => {
    for (const e of [-1, 1]) {
      s.box(0, 0, e * 0.84, 3.2, 0.3, 0.1, 'timber')
      s.box(e * 1.54, 0, 0, 0.1, 0.3, 1.6, 'timber')
    }
    s.box(0, 0, 0, 3, 0.22, 1.6, 'soil')
    for (const z of [-0.45, 0.45]) for (let x = -1.2; x <= 1.21; x += 0.6) s.leaves(x, 0.46, z, 0.34, 0.34, 0.34, fine ? 8 : 3, 0.56, rnd, 0.02)
  },
  practicePost: ({ s }) => {
    s.box(0, 0, 0, 0.9, 0.1, 0.18, 'timber')
    s.box(0, 0, 0, 0.18, 0.1, 0.9, 'timber')
    s.lathe(0, 0.08, 0, [[0.12, 0], [0.1, 2.1]], 8, 'timber', { round: true })
    s.lathe(0, 0.85, 0, [[0.17, 0], [0.23, 0.12], [0.23, 0.72], [0.15, 0.86]], 9, 'cloth', { round: true, shade: 0.75 })
    for (const y of [1, 1.45]) s.lathe(0, y, 0, [[0.245, 0], [0.245, 0.05]], 9, 'timber', { round: true, cap: false })
    s.tube([[-0.62, 1.86, 0.02], [0.62, 1.8, 0.02]], () => 0.05, 6, 'timber')
    s.at(0.42, 1.3, 0.12, 0, () => s.lathe(0, 0, 0, [[0.26, 0], [0.24, 0.05], [0.07, 0.1]], 10, 'metal'), Math.PI / 2)
  },
  spout: ({ s, faction }) => {
    s.box(0, 0.1, -0.34, 2.2, 1.3, 0.36, 'trim', { bottom: true })
    s.box(0, 1.4, -0.32, 2.4, 0.2, 0.44, 'trim', { bottom: true })
    s.box(0, 0.4, 0.02, 1.5, 0.16, 0.9, faction === 'flame' ? 'metal' : 'trim', { bottom: true })
    for (const e of [-1, 1]) s.box(e * 0.72, 0.56, 0, 0.12, 0.2, 0.9, faction === 'flame' ? 'metal' : 'trim')
    s.lathe(0, 0.86, -0.18, [[0.34, 0], [0.34, 0.05]], 10, 'metal')
  },
  kiln: (h) => {
    const { s, fine } = h
    s.box(0, 0, 0, 3.5, 0.4, 3.5, 'masonry')
    s.lathe(0, 0.4, -0.1, [[1.45, 0], [1.5, 0.8], [1.3, 1.7], [0.85, 2.7], [0.55, 3.6], [0.5, 4.7], [0.6, 4.8], [0.6, 5]], fine ? 16 : 8, 'masonry', { round: true, cap: 'ember' })
    for (const [y, r] of [[1.25, 1.47], [2.5, 0.99]]) s.lathe(0, 0.4 + y - 0.4, -0.1, [[r, 0], [r, 0.12]], fine ? 16 : 8, 'metal', { round: true, cap: false })
    // Its mouth.
    s.box(0, 0.4, 1.25, 1.2, 1.2, 0.5, 'trim')
    s.face([[-0.36, 0.5, 1.51], [0.36, 0.5, 1.51], [0.36, 1.1, 1.51], [0, 1.34, 1.51], [-0.36, 1.1, 1.51]], 'ember')
    s.box(0, 0.4, 1.62, 1, 0.1, 0.4, 'metal')
    if (fine) for (let i = 0; i < 7; i++) s.at(-1.35, 0.4 + Math.floor(i / 3) * 0.17, 1.35 - (i % 3) * 0.19, 0, () => s.tube([[-0.36, 0.09, 0], [0.36, 0.09, 0]], () => 0.085, 6, 'timber'))
  },
  shed: (h) => {
    const { s, t, fine } = h
    s.box(0, 0, 0, 3.7, 0.24, 2.9, 'masonry')
    s.box(0, 0.24, -0.1, 3.4, 2, 2.5, 'timber')
    for (const x of [-1.7, 1.7]) for (const z of [-1.3, 1.2]) s.box(x, 0.24, z, 0.18, 2.06, 0.18, 'timber', { shade: 0.8 })
    s.box(0.3, 0.26, 1.18, 1.1, 1.7, 0.08, 'timber', { shade: 0.65 })
    if (fine) for (const y of [0.6, 1.5]) s.box(0.3, y, 1.24, 1, 0.08, 0.04, 'metal')
    s.at(0, 2.25, -0.05, 0, () => s.roof(0, 3.5, 2.7, 1.25, { line: t.roofLine, over: 0.38, gable: t.gable ? 'timber' : undefined, lift: t.lift * 0.4, fine }))
    if (h.faction === 'flame') chimney(h, 1, 2.6, -0.5, 1)
  },
  well: (h) => {
    const { s, t, fine } = h
    const n = fine ? 14 : 8
    s.lathe(0, 0, 0, [[1.12, 0], [1.05, 0.82], [1.16, 0.84], [1.16, 0.98], [0.82, 0.98], [0.82, 0.4]], n, 'masonry', { cap: 'metal' })
    for (const x of [-1.02, 1.02]) s.box(x, 0, 0, 0.18, 2.5, 0.18, 'timber')
    s.tube([[-1.05, 1.95, 0], [1.05, 1.95, 0]], () => 0.09, 7, 'timber')
    s.tube([[0.1, 1.9, 0.08], [0.1, 1.2, 0.08]], () => 0.02, 4, 'cloth')
    s.lathe(0.1, 0.92, 0.08, [[0.14, 0], [0.19, 0.3]], 8, 'timber', { round: true })
    s.at(0, 2.5, 0, 0, () => s.roof(0, 2.2, 1.7, 0.95, { line: t.roofLine, over: 0.28, gable: t.gable ? 'timber' : undefined, lift: t.lift * 0.35, fine }))
  },
}
