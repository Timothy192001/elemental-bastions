// Small pieces used more than once: lamps, newel posts, balusters, drains, boulders.
import type { FactionId } from '../../core/index.ts'
import { Shape, type V3 } from './shape.ts'

/** A light on top of something, its foot at `y`; about 0.7 m tall at `k` 1. */
export function lampHead(s: Shape, faction: FactionId, x: number, y: number, z: number, k: number, sides: number): void {
  const up = (line: readonly (readonly [number, number])[]): [number, number][] => line.map(([r, h]) => [r * k, y + h * k])
  if (faction === 'stone') {
    // A stone lantern: a lit box between a slab and a heavy hipped cap.
    const b = (w: number, h0: number, h1: number, surf: 'trim' | 'glow', tint = 1): void => s.block(x - w * k, x + w * k, y + h0 * k, y + h1 * k, z - w * k, z + w * k, surf, tint, 0.02 * k, true)
    b(0.23, 0, 0.09, 'trim')
    b(0.13, 0.09, 0.38, 'glow')
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [cx, cz] = [x + sx * 0.145 * k, z + sz * 0.145 * k]
      s.block(cx - 0.035 * k, cx + 0.035 * k, y + 0.09 * k, y + 0.38 * k, cz - 0.035 * k, cz + 0.035 * k, 'trim', 0.95, 0)
    }
    b(0.27, 0.38, 0.45, 'trim')
    s.lathe(x, z, up([[0.36, 0.45], [0.15, 0.62], [0.07, 0.66], [0.07, 0.72], [0, 0.78]]), 4, 'trim', 0.95, true, Math.PI / 4)
  } else if (faction === 'flame') {
    // An iron fire bowl heaped with coals, held by three claws.
    s.lathe(x, z, up([[0.07, 0], [0.12, 0.08], [0.3, 0.26], [0.33, 0.36], [0.29, 0.36], [0.24, 0.28]]), sides, 'metal')
    s.lathe(x, z, up([[0.28, 0.3], [0.2, 0.42], [0.1, 0.5], [0, 0.52]]), sides, 'glow', 1, true)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4
      const p = (r: number, h: number): V3 => [x + Math.cos(a) * r * k, y + h * k, z + Math.sin(a) * r * k]
      s.bar(p(0.3, 0.2), p(0.38, 0.5), 0.022 * k, 'metal')
      s.bar(p(0.38, 0.5), p(0.31, 0.68), 0.016 * k, 'metal')
    }
  } else if (faction === 'gale') {
    // A tall pane in a bronze cage under a wind-swept hat.
    s.lathe(x, z, up([[0.06, 0], [0.16, 0.05], [0.16, 0.09], [0.1, 0.09]]), sides, 'metal')
    s.lathe(x, z, up([[0.1, 0.09], [0.13, 0.28], [0.1, 0.48]]), sides, 'glow')
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      const p = (r: number, h: number): V3 => [x + Math.cos(a) * r * k, y + h * k, z + Math.sin(a) * r * k]
      s.bar(p(0.15, 0.08), p(0.16, 0.5), 0.012 * k, 'metal')
    }
    s.lathe(x, z, up([[0.12, 0.47], [0.3, 0.48], [0.14, 0.58], [0.04, 0.72], [0, 0.86]]), sides, 'metal')
  } else {
    // A cut crystal standing in a silvered cup.
    s.lathe(x, z, up([[0.07, 0], [0.15, 0.1], [0.19, 0.2], [0.16, 0.2]]), sides, 'metal')
    s.lathe(x, z, up([[0.1, 0.16], [0.15, 0.34], [0.12, 0.54], [0, 0.76]]), 6, 'glow', 1, true)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.7
      s.lathe(x + Math.cos(a) * 0.12 * k, z + Math.sin(a) * 0.12 * k, up([[0.05, 0.14], [0.06, 0.26], [0, 0.4]]), 5, 'glow', 0.8, true)
    }
  }
}

/** A street lamp, its foot at 0. */
export function streetLamp(faction: FactionId, high: boolean): Shape {
  const s = new Shape()
  const n = high ? 10 : 7
  if (faction === 'stone') {
    s.block(-0.3, 0.3, -0.2, 0.22, -0.3, 0.3, 'trim', 0.9, 0.05)
    s.frustum(-0.17, 0.17, -0.17, 0.17, -0.12, 0.12, -0.12, 0.12, 0.22, 2.1, 'trim')
    s.block(-0.18, 0.18, 1.98, 2.12, -0.18, 0.18, 'trim', 1, 0.03, true)
    lampHead(s, faction, 0, 2.12, 0, 1.15, n)
  } else if (faction === 'flame') {
    s.lathe(0, 0, [[0.34, -0.2], [0.32, 0.18], [0.24, 0.26], [0.17, 0.3]], 6, 'trim', 0.9, true)
    s.lathe(0, 0, [[0.17, 0.3], [0.13, 1.7], [0.2, 1.78], [0.2, 1.86], [0.1, 1.9]], 6, 'wall', 1.05, true)
    for (const y of [0.62, 1.35]) s.lathe(0, 0, [[0.16, y], [0.185, y + 0.01], [0.185, y + 0.08], [0.15, y + 0.09]], 6, 'metal', 1, true)
    lampHead(s, faction, 0, 1.88, 0, 1.2, n)
  } else if (faction === 'gale') {
    s.lathe(0, 0, [[0.26, -0.2], [0.25, 0.12], [0.16, 0.2], [0.09, 0.26]], n, 'trim')
    s.lathe(0, 0, [[0.07, 0.26], [0.055, 1.2], [0.085, 1.24], [0.055, 1.28], [0.045, 3]], n, 'metal')
    // The pole bows over and the lamp hangs from it.
    const arc = (t: number): V3 => [Math.sin(t * Math.PI * 0.5) * 0.62, 3 + Math.sin(t * Math.PI * 0.85) * 0.42, 0]
    const parts = high ? 6 : 4
    for (let i = 0; i < parts; i++) s.bar(arc(i / parts), arc((i + 1) / parts), 0.032, 'metal')
    const [ex, ey] = arc(1)
    s.bar([ex, ey, 0], [ex, ey - 0.22, 0], 0.012, 'metal')
    lampHead(s, faction, ex, ey - 0.98, 0, 0.9, n)
  } else {
    s.lathe(0, 0, [[0.3, -0.2], [0.28, 0.14], [0.2, 0.2], [0.2, 0.28], [0.12, 0.36]], 8, 'trim', 1, true)
    s.lathe(0, 0, [[0.1, 0.36], [0.075, 1.1], [0.11, 1.18], [0.075, 1.26], [0.06, 2.2], [0.1, 2.28], [0.07, 2.32]], n, 'metal')
    lampHead(s, faction, 0, 2.3, 0, 1.1, n)
  }
  return s
}

/** A post where a low wall ends, its foot at 0. */
export function newel(faction: FactionId, high: boolean): Shape {
  const s = new Shape()
  s.block(-0.25, 0.25, -0.4, 0.12, -0.25, 0.25, 'trim', 0.92, 0.03)
  s.block(-0.2, 0.2, 0.12, 0.82, -0.2, 0.2, 'wall', 1.05, 0)
  s.block(-0.26, 0.26, 0.8, 0.93, -0.26, 0.26, 'trim', 1, 0.04, true)
  lampHead(s, faction, 0, 0.92, 0, 0.75, high ? 9 : 6)
  return s
}

/** An iron grate over the gutter, longer along x; its top at 0. */
export function drain(): Shape {
  const s = new Shape()
  const w = 0.3
  const d = 0.16
  s.quad([-w, -0.02, d], [w, -0.02, d], [w, -0.02, -d], [-w, -0.02, -d], 'metal', 0.12)
  for (const z of [-d, d - 0.04]) s.block(-w, w, -0.03, 0, z, z + 0.04, 'metal', 0.9, 0.008)
  for (let i = 0; i < 7; i++) {
    const x = -w + (i / 6) * (w * 2 - 0.045)
    s.block(x, x + 0.045, -0.03, -0.004, -d, d, 'metal', 0.8, 0)
  }
  return s
}

/** A boulder about 1 m across, its middle at 0. */
export function boulder(rnd: () => number, high: boolean): Shape {
  const s = new Shape()
  const rows = high ? 11 : 8
  const cols = high ? 8 : 6
  const wave = [0, 1, 2].map(() => [rnd() * 6, rnd() * 6, rnd() * 6])
  const at = (i: number, j: number): V3 => {
    const a = (-(i % (rows - 1)) / (rows - 1)) * Math.PI * 2
    const b = (j / (cols - 1)) * Math.PI
    const d: V3 = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]
    let r = 0.56
    // Split faces: flat where a cut runs through, rounded between.
    for (const [p, q, w] of wave) r = Math.min(r, 0.44 / Math.max(0.55, d[0] * Math.sin(p) * Math.cos(q) + d[1] * Math.sin(q) + d[2] * Math.cos(p) * Math.cos(q)) + 0.03 * Math.sin(w + a * 3))
    return [d[0] * r * 1.15, d[1] * r * 0.8, d[2] * r]
  }
  s.sheet(rows, cols, at, (i, j) => [(i / (rows - 1)) * 3, (j / (cols - 1)) * 1.6], 'rock', (_, j) => 1.1 - (j / cols) * 0.5)
  return s
}
