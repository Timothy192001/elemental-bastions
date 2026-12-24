// The square between the stalls: paving with a kerb, the gate with its banner, what stands in the middle, and lanterns
// on lines from stall to stall.

import * as THREE from 'three'
import { PLAZA, placed, type MarketLayout } from './layout.ts'
import { STALL, bannerCloth, lantern } from './stalls.ts'
import { bar, block, hoop, hanging, pose, rope, sheet, turn, turned, type Builder } from './shapes.ts'
import type { MarketTheme } from './theme.ts'

/** The paved round. One repeat of the paving is 3 m; soft stains keep the repeat from showing. */
export function paved(b: Builder): THREE.BufferGeometry {
  const rings = 14, sides = 56
  const g = new THREE.RingGeometry(0.01, PLAZA.radius, sides, rings).rotateX(-Math.PI / 2)
  const p = g.getAttribute('position'), uv = g.getAttribute('uv') as THREE.BufferAttribute
  const color = new Float32Array(p.count * 3)
  const seeds = Array.from({ length: 9 }, () => [b.between(-11, 11), b.between(-11, 11), b.between(1.5, 4), b.between(-0.2, 0.12)] as const)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z)
    uv.setXY(i, x / 3, z / 3)
    let k = 0.98
    for (const [sx, sz, sr, d] of seeds) k += d * Math.exp(-((x - sx) ** 2 + (z - sz) ** 2) / (sr * sr))
    // worn pale where people walk, dark along the kerb
    k += 0.09 * Math.exp(-((r - 5.6) ** 2) / 3) - 0.24 * Math.max(0, (r - 11.6) / 1.6)
    color[i * 3] = k * 1.01
    color[i * 3 + 1] = k
    color[i * 3 + 2] = k * 0.98
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  return g
}

function kerb(b: Builder, th: MarketTheme): void {
  const n = 88
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2
    b.beam((PLAZA.radius * Math.PI * 2) / n - 0.02, 0.09, 0.26, th.stone, Math.sin(a) * PLAZA.radius, 0.012, Math.cos(a) * PLAZA.radius, turn(0, a), 'stone', 0.015)
  }
}

function gate(b: Builder, th: MarketTheme): void {
  const { gateHalf: h, gateZ: z } = PLAZA
  const top = 4.5
  for (const s of [-1, 1]) {
    const x = s * h
    b.beam(0.62, 0.5, 0.62, th.stone, x, 0.25, z, undefined, 'stone', 0.04)
    b.beam(0.5, 0.1, 0.5, th.stone, x, 0.55, z, undefined, 'stone', 0.03)
    if (th.canopy === 'swept' || th.canopy === 'gable') b.beam(0.27, top - 0.4, 0.27, th.woodDark, x, 0.55 + (top - 0.5) / 2, z, undefined, 'wood', 0.03)
    else b.add('wood', turned([[0.17, 0], [0.15, 0.12], [0.13, 1.4], [0.15, 1.46], [0.12, 1.54], [0.11, top - 0.5]], 14), th.wood, pose(x, 0.58, z))
    for (const y of [0.72, 2.2, 3.7]) b.add('metal', turned([[0.18, 0], [0.2, 0.01], [0.2, 0.08], [0.18, 0.09]], th.canopy === 'swept' || th.canopy === 'gable' ? 4 : 14), y > 1 && y < 3 ? th.iron : th.bright, pose(x, y, z, turn(0, Math.PI / 4)))
    b.beam(0.13, 0.95, 0.13, th.wood, x - s * 0.36, top - 0.42, z, turn(0, 0, s * -0.78))
    lantern(b, th, x - s * 0.62, top - 0.3, z + 0.12, 1.6)
    lantern(b, th, x + s * 0.42, top - 0.12, z, 1.3)
  }
  b.beam(h * 2 + 1.3, 0.24, 0.24, th.woodDark, 0, top, z, undefined, 'wood', 0.03)
  if (th.canopy === 'swept') b.beam(h * 2 + 2, 0.12, 0.38, th.clothA, 0, top + 0.18, z, undefined, 'wood', 0.03)
  else if (th.canopy === 'gable') for (const s of [-1, 1]) b.beam(h * 2 + 1.6, 0.05, 0.42, th.stone, 0, top + 0.24, z + s * 0.17, turn(s * 0.45), 'stone', 0.012)
  else b.beam(h * 2 + 1.6, 0.07, 0.34, th.wood, 0, top + 0.16, z, undefined, 'wood', 0.02)
  // the hung banner, seen from both sides
  const wide = 1.16
  for (const s of [-1, 1]) b.within(pose(0, top - 0.24, z + s * 0.045, turn(0, s > 0 ? 0 : Math.PI)), () => b.add('banner', bannerCloth(0, wide, 0, 0, 0, 0.6), 0xffffff, undefined, 0))
  b.add('wood', bar([-wide / 2 - 0.08, top - 0.22, z], [wide / 2 + 0.08, top - 0.22, z], 0.03, 0.03, 9), th.wood)
  for (const s of [-1, 1]) b.add('metal', turned([[0.001, 0], [0.045, 0.02], [0.045, 0.05], [0.001, 0.08]], 9), th.bright, pose(s * (wide / 2 + 0.06), top - 0.22, z, turn(0, 0, -s * Math.PI / 2)))
}

function centre(b: Builder, th: MarketTheme, l: MarketLayout): void {
  b.within(pose(l.well.x, 0, l.well.z), () => {
    const ring = (r: number, y: number, h: number, n: number, deep: number, shift: number): void => {
      for (let i = 0; i < n; i++) {
        const a = ((i + shift) / n) * Math.PI * 2
        b.beam((r * 2 * Math.PI) / n - 0.012, h - 0.012, deep, th.stone, Math.sin(a) * (r - deep / 2), y + h / 2, Math.cos(a) * (r - deep / 2), turn(0, a), 'stone', 0.022)
      }
    }
    const water = (r: number, y: number): void => b.add('liquid', new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2), 0x16323a, pose(0, y, 0), 0)
    if (th.centre === 'well') {
      ring(1.02, 0, 0.27, 11, 0.26, 0)
      ring(1.0, 0.27, 0.27, 11, 0.24, 0.5)
      ring(1.08, 0.54, 0.13, 9, 0.34, 0.2)
      water(0.8, 0.34)
      for (const s of [-1, 1]) {
        b.beam(0.14, 2.3, 0.14, th.woodDark, s * 0.94, 1.15, 0)
        b.beam(0.08, 0.6, 0.08, th.wood, s * 0.94, 2.0, 0.24, turn(-0.8))
        b.beam(0.08, 0.6, 0.08, th.wood, s * 0.94, 2.0, -0.24, turn(0.8))
      }
      b.add('wood', bar([-1.12, 1.62, 0], [1.12, 1.62, 0], 0.07, 0.07, 12), th.wood)
      for (let i = 0; i < 7; i++) b.add('cloth', new THREE.TorusGeometry(0.085, 0.016, 5, 12).rotateY(Math.PI / 2), th.rope, pose(-0.12 + i * 0.034, 1.62, 0))
      b.add('cloth', rope([[0.08, 1.54, 0.08], [0.08, 1.02, 0.09]], 0.014, 2, 5), th.rope)
      b.add('wood', turned([[0.001, 0], [0.1, 0], [0.13, 0.24], [0.118, 0.24], [0.09, 0.03], [0.001, 0.03]], 12), th.wood, pose(0.08, 0.76, 0.09))
      b.add('metal', rope([[1.12, 1.62, 0], [1.22, 1.62, 0], [1.24, 1.42, 0.02], [1.34, 1.42, 0.02]], 0.016, 10, 6), th.iron)
      // a roof of split shingles
      for (const s of [-1, 1]) for (let r = 0; r < 6; r++) for (let i = 0; i < 9; i++) {
        const t = r / 6
        b.beam(0.275, 0.018, 0.27, th.wood, -1.12 + i * 0.28 + (r % 2) * 0.05, 2.78 - t * 0.62 - 0.03, s * (0.1 + t * 0.92), turn(s * 0.6 + b.between(-0.03, 0.03)), 'wood', 0.004)
      }
      b.beam(2.7, 0.08, 0.1, th.woodDark, 0, 2.86, 0)
    } else if (th.centre === 'brazier') {
      ring(1.12, 0, 0.24, 8, 0.42, 0)
      ring(0.86, 0.24, 0.24, 8, 0.4, 0.5)
      b.add('stone', new THREE.CylinderGeometry(0.72, 0.72, 0.04, 20), th.stone, pose(0, 0.46, 0))
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + 0.3
        b.add('metal', rope([[Math.sin(a) * 0.62, 0.48, Math.cos(a) * 0.62], [Math.sin(a) * 0.4, 0.86, Math.cos(a) * 0.4], [Math.sin(a) * 0.66, 1.32, Math.cos(a) * 0.66]], 0.04, 10, 7), th.iron)
      }
      b.add('metal', turned([[0.001, 0.94], [0.3, 0.98], [0.58, 1.12], [0.74, 1.32], [0.78, 1.33], [0.78, 1.38], [0.72, 1.38], [0.55, 1.2], [0.001, 1.1]], 26), th.iron)
      b.add('metal', hoop(0.77, 0.022, 6, 30), th.bright, pose(0, 1.38, 0))
      for (let i = 0; i < 46; i++) {
        const a = i * 2.4, r = 0.6 * Math.sqrt(i / 46)
        const hot = b.rng() < 0.45
        b.add(hot ? 'lamp' : 'stone', block(b.between(0.09, 0.16), b.between(0.07, 0.12), b.between(0.09, 0.15), { bevel: 0.02 }), hot ? [0xd8480f, 0xff7a1e, 0xa82a08][i % 3] : 0x2a2523,
          pose(Math.cos(a) * r, 1.29 + 0.1 * (1 - r / 0.6), Math.sin(a) * r, turn(b.rng() * 3, b.rng() * 3, b.rng() * 3)), 0.2)
      }
    } else if (th.centre === 'fountain') {
      ring(1.3, 0, 0.44, 13, 0.24, 0)
      ring(1.35, 0.44, 0.1, 11, 0.36, 0.5)
      water(1.08, 0.4)
      b.add('stone', turned([[0.3, 0.1], [0.3, 0.3], [0.16, 0.42], [0.13, 0.95], [0.2, 1.08], [0.42, 1.16], [0.6, 1.3], [0.62, 1.34], [0.58, 1.35], [0.4, 1.24], [0.001, 1.2]], 26), th.stone)
      water(0.55, 1.315)
      b.add('stone', turned([[0.1, 1.2], [0.08, 1.5], [0.13, 1.6], [0.26, 1.7], [0.27, 1.73], [0.001, 1.71]], 20), th.stone)
      // what runs over
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2
        b.add('glass', rope([[Math.sin(a) * 0.6, 1.34, Math.cos(a) * 0.6], [Math.sin(a) * 0.7, 1.24, Math.cos(a) * 0.7], [Math.sin(a) * 0.76, 0.4, Math.cos(a) * 0.76]], 0.022, 9, 5), 0xd9f2f7)
      }
    } else {
      ring(1.2, 0, 0.2, 12, 0.36, 0)
      ring(0.9, 0.2, 0.2, 9, 0.5, 0.5)
      b.add('stone', new THREE.CylinderGeometry(0.5, 0.55, 0.12, 18), th.stone, pose(0, 0.44, 0))
      b.add('wood', turned([[0.13, 0], [0.1, 0.3], [0.075, 3.6], [0.055, 5.0]], 12), th.wood, pose(0, 0.45, 0))
      for (const y of [0.6, 2.4, 4.2]) b.add('metal', turned([[0.1, 0], [0.125, 0.01], [0.125, 0.06], [0.1, 0.07]], 14), th.bright, pose(0, y, 0))
      // a wheel of sails, and streamers from the head
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        const sx = Math.sin(a), cz = Math.cos(a)
        b.add('wood', bar([0, 3.6, 0], [sx * 1.05, 3.72, cz * 1.05], 0.022, 0.014, 6), th.woodDark)
        b.add('cloth', sheet(5, 5, (s, t) => { const r = 0.25 + s * 0.78; return [sx * r + cz * 0.08 * Math.sin(t * 3), 3.7 - (1 - t) * (0.62 - s * 0.24), cz * r - sx * 0.08 * Math.sin(t * 3)] }, [0.8, 0.6], (_, t) => 0.5 * (1 - t)), i % 2 ? th.clothA : th.clothB)
        b.add('cloth', sheet(2, 14, (s, t) => [sx * (0.08 + (1 - t) * 0.9) + cz * (s - 0.5) * 0.11, 5.3 - (1 - t) * 0.72 - 0.14 * Math.sin((1 - t) * 3), cz * (0.08 + (1 - t) * 0.9) - sx * (s - 0.5) * 0.11], [0.1, 1.2], (_, t) => (1 - t) * 2), i % 2 ? th.trim : th.clothB)
      }
      b.add('metal', turned([[0.001, 0], [0.07, 0.03], [0.07, 0.08], [0.02, 0.13], [0.004, 0.5]], 10), th.bright, pose(0, 5.42, 0))
    }
  })
}

function lines(b: Builder, th: MarketTheme, l: MarketLayout): void {
  const y = 2.42
  const corner = (i: number, s: number): readonly [number, number, number] => {
    const p = placed(l.stalls[i], s * STALL.postX, 1.16)
    return [p.x, y, p.z]
  }
  const string = (from: readonly [number, number, number], to: readonly [number, number, number], sag: number): void => {
    const pts = hanging(from, to, sag, 10)
    b.add('cloth', rope(pts, 0.011, 20, 4), th.rope)
    const n = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[2] - from[2]) / 1.5))
    for (let i = 0; i < n; i++) {
      const at = pts[Math.round(((i + 0.5) / n) * 10)]
      lantern(b, th, at[0], at[1] - 0.005, at[2], 0.85)
    }
  }
  // (a stall's own +x points at the next one round)
  for (let i = 0; i < l.stalls.length - 1; i++) string(corner(i, 1), corner(i + 1, -1), 0.16)
  string([-PLAZA.gateHalf, 4.3, PLAZA.gateZ], corner(0, -1), 0.7)
  string([PLAZA.gateHalf, 4.3, PLAZA.gateZ], corner(l.stalls.length - 1, 1), 0.7)
}

export function buildSquare(b: Builder, th: MarketTheme, l: MarketLayout): void {
  kerb(b, th)
  gate(b, th)
  centre(b, th, l)
  lines(b, th, l)
}
