// The five stalls: how a faction frames and roofs one, and what each merchant has standing about. A stall's own
// coordinates: +z faces the customer, the counter's front is at PLAZA.front, the merchant stands at PLAZA.keeper.

import * as THREE from 'three'
import { BANNER_RATIO } from './banners.ts'
import type { MerchantId } from './goods.ts'
import type { StallPlace } from './layout.ts'
import { bar, block, cutOut, hanging, hoop, part, pose, rope, sack, sheet, tone, turn, turned, type Builder, type Part } from './shapes.ts'
import type { MarketTheme } from './theme.ts'

type V3 = readonly [number, number, number]

/** Metres. */
export const STALL = {
  deck: 0.07,
  counterTop: 0.96,
  counterZ: 0.72,
  counterDeep: 0.62,
  counterWide: 3.5,
  shelfZ: -1.32,
  postX: 1.98,
  roofX: 2.4,
  roofBack: -1.85,
  roofFront: 1.75,
} as const

const { deck, counterTop: TOP, counterZ, counterDeep, counterWide, shelfZ, postX, roofX, roofBack, roofFront } = STALL

/** A banner's column of the shared picture. Column 0 is the one that hangs at the gate, 1-4 are for sale. */
export function bannerCloth(column: number, wide: number, x: number, y: number, z: number, folds = 1, phase = 0): THREE.BufferGeometry {
  const tall = wide * BANNER_RATIO
  const g = sheet(8, 10, (s, t) => {
    const w = (1 - t) * folds
    return [x + (s - 0.5) * wide, y - (1 - t) * tall, z + 0.03 * w * Math.sin(s * 8 + phase) + 0.02 * w * Math.sin(s * 15 + t * 3 + phase)]
  }, [1, 1], (_, t) => 1 - t)
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setX(i, (column + 0.012 + uv.getX(i) * 0.976) / BANNER_COLUMNS)
  return g
}
export const BANNER_COLUMNS = 5

// ---- the frame ----

function posts(b: Builder, th: MarketTheme): void {
  for (const x of [-postX, postX]) for (const z of [-1.5, 1.16]) {
    const tall = th.canopy === 'gable' ? 2.5 : th.canopy === 'swept' ? 2.5 : th.canopy === 'shell' ? 2.42 : x * z > 0 ? 3.2 : 2.5
    if (th.canopy === 'gable') {
      b.beam(0.36, 0.34, 0.36, th.stone, x, 0.17, z, turn(0, b.between(-0.08, 0.08)), 'stone', 0.035)
      b.beam(0.17, tall - 0.3, 0.17, th.woodDark, x, 0.3 + (tall - 0.3) / 2, z, undefined, 'wood', 0.022)
      b.add('metal', turned([[0.13, 0], [0.135, 0.01], [0.135, 0.06], [0.13, 0.07]], 4), th.iron, pose(x, 0.42, z, turn(0, Math.PI / 4)))
      // braces up to the beams
      b.beam(0.09, 0.66, 0.1, th.wood, x - Math.sign(x) * 0.27, tall - 0.33, z, turn(0, 0, Math.sign(x) * -0.78))
      b.beam(0.1, 0.62, 0.09, th.wood, x, tall - 0.42, z - Math.sign(z) * 0.24, turn(Math.sign(z) * -0.78))
    } else if (th.canopy === 'swept') {
      b.beam(0.3, 0.16, 0.3, th.stone, x, 0.08, z, undefined, 'stone', 0.03)
      b.add('wood', turned([[0.1, 0], [0.1, tall]], 8), th.woodDark, pose(x, 0.14, z))
      for (const y of [0.2, 0.95, 1.7, 2.34]) b.add('metal', turned([[0.1, 0], [0.118, 0.008], [0.118, 0.055], [0.1, 0.063]], 12), y === 0.2 || y > 2 ? th.bright : th.iron, pose(x, y, z))
    } else if (th.canopy === 'shell') {
      b.add('wood', turned([[0.13, 0], [0.13, 0.05], [0.095, 0.09], [0.09, 0.4], [0.105, 0.44], [0.082, 0.5], [0.074, 1.9], [0.095, 1.95], [0.078, 2.02], [0.08, tall]], 14), th.wood, pose(x, 0, z))
      // whipped with rope
      for (let k = 0; k < 5; k++) b.add('cloth', turned([[0.079, 0], [0.093, 0.011], [0.079, 0.022]], 12), th.rope, pose(x, 1.12 + k * 0.022, z))
    } else {
      // two poles lashed together
      b.add('wood', bar([x - 0.045, 0, z], [x - 0.02, tall, z], 0.05, 0.034), th.wood)
      b.add('wood', bar([x + 0.05, 0, z + 0.02], [x + 0.02, tall - 0.5, z], 0.045, 0.03), th.woodDark)
      for (const y of [0.55, 1.45, 2.1]) for (let k = 0; k < 4; k++) b.add('cloth', turned([[0.06, 0], [0.096 - y * 0.008, 0.01], [0.06, 0.02]], 10), th.rope, pose(x, y + k * 0.02, z))
      // and stayed with a rope to a peg behind
      if (z < 0) {
        const px = x + Math.sign(x) * 0.12
        b.add('cloth', rope([[x, tall - 0.12, z], [px, 0.1, z - 0.42]], 0.011, 2, 4), th.rope)
        b.add('wood', bar([px, 0, z - 0.4], [px, 0.16, z - 0.45], 0.022, 0.026), th.woodDark)
      }
    }
  }
  // beams along the eaves
  if (th.canopy !== 'sail') {
    const y = th.canopy === 'shell' ? 2.38 : 2.44
    const s = th.canopy === 'gable' ? 0.14 : 0.1
    for (const z of [-1.5, 1.16]) b.beam(postX * 2 + 0.34, s, s, th.wood, 0, y, z)
    for (const x of [-postX, postX]) b.beam(s * 0.9, s, 2.95, th.wood, x, y - s * 0.9, -0.17)
  } else b.add('wood', bar([-postX, 2.42, -1.5], [postX, 2.42, -1.5], 0.035, 0.03), th.wood)
}

/** Height of the roof cloth at s (-1..1 across) and t (0 back .. 1 front). */
function roofAt(kind: MarketTheme['canopy'], s: number, t: number): V3 {
  const w = t * 2 - 1
  let x = s * roofX, z = roofBack + (roofFront - roofBack) * t, y: number
  const rib = (n: number): number => Math.abs(Math.sin(((s + 1) / 2) * n * Math.PI))
  if (kind === 'gable') y = 3.3 - Math.abs(t - 0.45) * 1.46 - 0.05 * rib(4) * Math.sin(Math.abs(t - 0.45) * 5.4)
  else if (kind === 'swept') {
    const d = Math.max(Math.abs(s), Math.abs(w))
    y = 2.44 + 1.15 * (1 - d) ** 1.75 + 0.2 * (Math.abs(s) * Math.abs(w)) ** 3
  } else if (kind === 'shell') {
    y = 2.36 + 0.78 * Math.sin(Math.PI * (0.1 + 0.84 * t)) - 0.075 * rib(6)
    z += 0.05 * (1 - rib(6)) * t
  } else {
    y = 2.86 + 0.4 * s * w - 0.12 * (1 - s * s) * (1 - w * w)
    x *= 1 - 0.1 * (1 - w * w)
    z = roofBack + (roofFront - roofBack) * (0.5 + (w / 2) * (1 - 0.13 * (1 - s * s)))
  }
  return [x, y, z]
}

const HEM: Readonly<Record<MarketTheme['hem'], (s: number) => number>> = {
  square: (s) => (s < 0.06 || s > 0.94 ? 0.35 : 1),
  point: (s) => 1 - Math.abs(s * 2 - 1) * 0.62,
  round: (s) => 0.5 + 0.5 * Math.sqrt(Math.max(0, 1 - (s * 2 - 1) ** 2)),
  slant: (s) => 0.45 + 0.55 * s,
}

function canopy(b: Builder, th: MarketTheme): void {
  const kind = th.canopy
  const strips = kind === 'sail' ? 7 : 9
  const first = b.rng() < 0.5 ? 0 : 1
  const hem = HEM[th.hem]
  const deep = kind === 'gable' ? 0.3 : kind === 'sail' ? 0.2 : 0.27
  for (let i = 0; i < strips; i++) {
    const s0 = (i / strips) * 2 - 1, s1 = ((i + 1) / strips) * 2 - 1
    const hex = i % 2 === first ? th.clothA : th.clothB
    const middle = (_: number, t: number): number => 0.22 * Math.sin(t * Math.PI)
    // (wound so that the outside looks up)
    b.add('cloth', sheet(3, 16, (s, t) => roofAt(kind, s0 + (s1 - s0) * s, 1 - t), [0.5, 3.9], middle, i * 0.31), hex, undefined, 0.05)
    for (const t of [0, 1]) {
      b.add('cloth', sheet(6, 2, (s, v) => {
        const u = t ? s : 1 - s
        const [x, y, z] = roofAt(kind, s0 + (s1 - s0) * u, t)
        const drop = (1 - v) * deep * hem(u)
        return [x, y - drop, z + (t ? 1 : -1) * (0.012 + 0.02 * (1 - v))]
      }, [0.5, 0.3], (_, v) => 1 - v), i % 2 === first ? th.clothB : th.clothA, undefined, 0.05)
    }
  }
  const sides = 7
  for (const s of [-1, 1]) for (let i = 0; i < sides; i++) {
    b.add('cloth', sheet(5, 2, (u, v) => {
      const k = s > 0 ? 1 - u : u
      const [x, y, z] = roofAt(kind, s, (i + k) / sides)
      return [x + s * (0.012 + 0.02 * (1 - v)), y - (1 - v) * deep * hem(k), z]
    }, [0.5, 0.3], (_, v) => 1 - v), i % 2 ? th.clothA : th.clothB, undefined, 0.05)
  }
  // a corded edge all round, and the ridge or crown
  const edge = (from: (k: number) => V3): void => b.add('cloth', rope(Array.from({ length: 13 }, (_, i) => from(i / 12)), 0.018, 24, 5), th.trim)
  edge((k) => roofAt(kind, k * 2 - 1, 1))
  edge((k) => roofAt(kind, k * 2 - 1, 0))
  edge((k) => roofAt(kind, -1, k))
  edge((k) => roofAt(kind, 1, k))
  if (kind === 'gable') {
    b.beam(roofX * 2 + 0.3, 0.12, 0.09, th.woodDark, 0, 3.22, roofBack + 0.45 * (roofFront - roofBack))
    for (const s of [-1, -0.5, 0, 0.5, 1]) for (const t of [0.02, 0.98]) {
      const [x, y, z] = roofAt(kind, s, t), [, ty, tz] = roofAt(kind, s, 0.45)
      b.add('wood', bar([x, y - 0.05, z], [x, ty - 0.1, tz], 0.032, 0.032, 6), th.woodDark)
    }
  } else if (kind === 'swept') {
    b.add('wood', bar([0, 2.44, roofBack + 0.5 * (roofFront - roofBack)], [0, 3.62, -0.05], 0.045, 0.035), th.woodDark)
    b.add('metal', turned([[0.09, 0], [0.12, 0.03], [0.05, 0.08], [0.075, 0.15], [0.055, 0.22], [0.016, 0.28], [0.004, 0.46]], 12), th.bright, pose(0, 3.55, -0.05))
    for (const x of [-1, 1]) for (const z of [roofBack, roofFront]) b.add('wood', rope([[0, 3.42, -0.05], [x * 0.95, 2.72, -0.05 + (z + 0.05) * 0.4], [x * 2.3, 2.52, z * 0.96]], 0.024, 8), th.woodDark)
  } else if (kind === 'shell') {
    for (let i = 0; i <= 6; i++) {
      const s = (i / 6) * 2 - 1
      b.add('wood', rope(Array.from({ length: 8 }, (_, k) => { const [x, y, z] = roofAt(kind, s * 0.995, k / 7); return [x, y - 0.03, z] as const }), 0.02, 14), th.wood)
    }
  } else {
    // a pennant on the two tall corners
    for (const s of [-1, 1]) {
      const x = s * postX, z = s * 1.33 - 0.17
      b.add('cloth', sheet(6, 2, (u, v) => [x + u * 0.62, 3.34 - v * 0.2 * (1 - u) - u * 0.12, z + 0.05 * Math.sin(u * 6)], [0.6, 0.2], (u) => u), th.trim)
      b.add('cloth', rope([[x, 3.1, z], roofAt(kind, s, s > 0 ? 1 : 0)], 0.01, 2, 4), th.rope)
    }
  }
}

function counter(b: Builder, th: MarketTheme, runner: number): void {
  const front = counterZ + counterDeep / 2, back = counterZ - counterDeep / 2
  const body = TOP - 0.07
  if (th.front === 'blocks') {
    // three courses of cut stone
    const rows = 3, h = (body - deck) / rows
    for (let r = 0; r < rows; r++) {
      let x = -counterWide / 2
      const right = counterWide / 2
      let first = r % 2 ? 0.28 : 0.5
      while (x < right - 0.01) {
        let w = Math.min(first, right - x)
        if (right - x - w < 0.18) w = right - x
        b.beam(w - 0.012, h - 0.012, 0.3 + b.between(-0.015, 0.015), th.stone, x + w / 2, deck + h * (r + 0.5), front - 0.17 + b.between(-0.012, 0.012), undefined, 'stone', 0.022)
        x += w
        first = b.between(0.38, 0.62)
      }
    }
    for (const s of [-1, 1]) b.beam(0.26, body - deck, counterDeep - 0.3, th.stone, s * (counterWide / 2 - 0.13), deck + (body - deck) / 2, back + (counterDeep - 0.3) / 2, undefined, 'stone', 0.025)
  } else {
    for (const x of [-counterWide / 2 + 0.05, 0, counterWide / 2 - 0.05]) for (const z of [front - 0.05, back + 0.05]) b.beam(0.1, body, 0.1, th.woodDark, x, body / 2, z)
    b.beam(counterWide, 0.1, 0.05, th.woodDark, 0, 0.16, front - 0.02)
    b.beam(counterWide, 0.1, 0.05, th.woodDark, 0, body - 0.06, front - 0.02)
    if (th.front === 'plates') {
      // dark boards strapped with studded iron
      const n = 12, w = (counterWide - 0.1) / n
      for (let i = 0; i < n; i++) b.beam(w - 0.008, body - 0.2, 0.035, th.wood, -counterWide / 2 + 0.05 + w * (i + 0.5), body / 2, front - 0.045)
      for (const y of [0.34, body - 0.2]) b.beam(counterWide - 0.06, 0.055, 0.012, th.iron, 0, y, front - 0.018, undefined, 'metal', 0.004)
      for (let i = 0; i < n; i += 1) for (const y of [0.34, body - 0.2]) stud(b, th, -counterWide / 2 + 0.05 + w * (i + 0.5), y, front - 0.012)
    } else if (th.front === 'lapped') {
      // planks laid like a hull
      for (let r = 0; r < 5; r++) b.beam(counterWide - 0.04, 0.17, 0.03, r % 2 ? th.wood : 0xb7ab95, 0, 0.23 + r * 0.142, front - 0.03, turn(0.12))
    } else {
      for (let i = 0; i < 22; i++) b.beam(0.055, body - 0.2, 0.025, i % 5 === 2 ? th.woodDark : th.wood, -counterWide / 2 + 0.12 + i * ((counterWide - 0.24) / 21), body / 2 + 0.01, front - 0.05)
      for (const y of [0.42, 0.68]) b.add('cloth', rope(Array.from({ length: 23 }, (_, i) => [-counterWide / 2 + 0.08 + i * ((counterWide - 0.16) / 22), y, front - 0.05 + (i % 2 ? 0.024 : -0.024)] as const), 0.012, 44, 4), th.rope)
    }
  }
  // the top: three boards, worn
  for (let i = 0; i < 3; i++) {
    const d = (counterDeep + 0.12) / 3
    b.beam(counterWide + 0.14 + b.between(-0.02, 0.02), 0.06, d - 0.006, th.wood, 0, TOP - 0.03, back - 0.05 + d * (i + 0.5), undefined, 'wood', 0.012)
  }
  // and the merchant's own cloth over the middle, falling in front
  const wide = 1.15, x0 = -0.05
  b.add('cloth', sheet(12, 16, (s, t) => {
    const x = x0 + (s - 0.5) * wide
    const along = (1 - t) * 1.32
    const flat = counterDeep + 0.1
    if (along < flat) return [x, TOP + 0.008 + 0.003 * Math.sin(x * 21 + along * 9), back - 0.02 + along]
    const down = along - flat
    return [x * (1 + down * 0.03), TOP + 0.004 - down, front + 0.055 + 0.022 * Math.sin(s * 17) * Math.min(1, down * 4)]
  }, [wide, 1.32], (_, t) => Math.max(0, 0.35 - t) * 1.2), runner)
  for (let i = 0; i < 16; i++) b.add('cloth', bar([x0 - wide / 2 + 0.035 + i * (wide / 16), TOP - 0.59, front + 0.06], [x0 - wide / 2 + 0.035 + i * (wide / 16), TOP - 0.66, front + 0.06], 0.009, 0.013, 5), th.trim)
}

function stud(b: Builder, th: MarketTheme, x: number, y: number, z: number): void {
  b.prop('stud', () => [part('metal', new THREE.SphereGeometry(0.016, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), 0xffffff)], pose(x, y, z), tone(th.bright))
}

function shelves(b: Builder, th: MarketTheme): readonly number[] {
  const levels = [0.55, 1.05, 1.55]
  for (const x of [-1.62, 0, 1.62]) {
    b.beam(0.07, 1.98, 0.07, th.woodDark, x, 0.99, shelfZ - 0.17)
    b.beam(0.06, 1.72, 0.06, th.woodDark, x, 0.86, shelfZ + 0.18)
  }
  for (const y of levels) for (const z of [-0.09, 0.09]) b.beam(3.42, 0.032, 0.175, th.wood, 0, y - 0.016, shelfZ + z)
  // a cloth wall behind
  b.add('cloth', sheet(14, 6, (s, t) => [(s - 0.5) * 3.7, 0.22 + t * 2.1, shelfZ - 0.27 + 0.025 * Math.sin(s * 40) * (1.2 - t)], [3.7, 2.1], (_, t) => (1 - t) * 0.3), th.clothB, undefined, 0.02)
  return levels
}

const GLYPHS: Readonly<Record<MerchantId, () => THREE.Shape[]>> = {
  quartermaster: () => {
    const s = new THREE.Shape().moveTo(-0.11, 0.11)
    s.quadraticCurveTo(0, 0.145, 0.11, 0.11).quadraticCurveTo(0.12, -0.05, 0, -0.14).quadraticCurveTo(-0.12, -0.05, -0.11, 0.11)
    const hole = new THREE.Path().moveTo(0, 0.075).lineTo(0.03, 0.01).lineTo(0, -0.075).lineTo(-0.03, 0.01).lineTo(0, 0.075)
    s.holes.push(hole)
    return [s]
  },
  broker: () => [
    new THREE.Shape().moveTo(-0.13, 0.12).lineTo(0.07, 0.12).lineTo(0.13, 0.075).lineTo(0.07, 0.04).lineTo(-0.13, 0.04).lineTo(-0.13, 0.12),
    new THREE.Shape().moveTo(-0.045, 0.03).lineTo(-0.005, 0.03).lineTo(0.0, -0.14).lineTo(-0.05, -0.14).lineTo(-0.045, 0.03),
  ],
  alchemist: () => {
    const s = new THREE.Shape().moveTo(-0.035, 0.14).lineTo(0.035, 0.14).lineTo(0.03, 0.12).lineTo(0.03, 0.035)
    s.lineTo(0.105, -0.095).quadraticCurveTo(0.115, -0.135, 0.075, -0.14).lineTo(-0.075, -0.14).quadraticCurveTo(-0.115, -0.135, -0.105, -0.095).lineTo(-0.03, 0.035).lineTo(-0.03, 0.12).lineTo(-0.035, 0.14)
    const hole = new THREE.Path().moveTo(-0.045, -0.03).lineTo(0.045, -0.03).lineTo(0.02, 0.01).lineTo(-0.02, 0.01).lineTo(-0.045, -0.03)
    s.holes.push(hole)
    return [s]
  },
  weaver: () => [
    new THREE.Shape().moveTo(-0.13, 0.14).lineTo(0.13, 0.14).lineTo(0.13, 0.115).lineTo(-0.13, 0.115).lineTo(-0.13, 0.14),
    new THREE.Shape().moveTo(-0.085, 0.1).lineTo(0.085, 0.1).lineTo(0.085, -0.14).lineTo(0, -0.075).lineTo(-0.085, -0.14).lineTo(-0.085, 0.1),
  ],
  trader: () => {
    const pan = (x: number): THREE.Shape => new THREE.Shape().moveTo(x - 0.065, -0.02).lineTo(x + 0.065, -0.02).quadraticCurveTo(x, -0.09, x - 0.065, -0.02)
    return [
      new THREE.Shape().moveTo(-0.012, 0.14).lineTo(0.012, 0.14).lineTo(0.014, -0.12).lineTo(0.06, -0.14).lineTo(-0.06, -0.14).lineTo(-0.014, -0.12).lineTo(-0.012, 0.14),
      new THREE.Shape().moveTo(-0.125, 0.1).lineTo(0.125, 0.1).lineTo(0.125, 0.082).lineTo(-0.125, 0.082).lineTo(-0.125, 0.1),
      pan(-0.095), pan(0.095),
    ]
  },
}

function sign(b: Builder, th: MarketTheme, id: MerchantId, x: number): void {
  const y = 2.02, z = roofFront + 0.1
  b.beam(0.52, 0.42, 0.04, th.woodDark, x, y, z, undefined, 'wood', 0.012)
  for (const s of [-1, 1]) {
    b.beam(0.56, 0.04, 0.055, th.bright, x, y + s * 0.21, z, undefined, 'metal', 0.008)
    b.add('metal', rope(hanging([x + s * 0.2, y + 0.22, z], [x + s * 0.2, 2.5, z - 0.08], 0, 2), 0.008, 2, 4), th.iron)
  }
  for (const shape of GLYPHS[id]()) b.add('metal', cutOut(shape, 0.012, 0.004), th.bright, pose(x, y, z + 0.02), 0)
}

/** A lantern on a hook: iron cage, glass, flame. `y` is where it hangs from. */
export function lantern(b: Builder, th: MarketTheme, x: number, y: number, z: number, scale = 1): void {
  b.prop('lantern', () => {
    const parts: Part[] = [
      part('metal', turned([[0.075, 0], [0.08, 0.012], [0.07, 0.03], [0.02, 0.032]], 8), th.iron, pose(0, -0.36, 0)),
      part('metal', turned([[0.085, 0], [0.09, 0.01], [0.05, 0.06], [0.018, 0.075], [0.018, 0.1], [0.001, 0.105]], 8), th.iron, pose(0, -0.15, 0)),
      part('metal', new THREE.TorusGeometry(0.022, 0.005, 4, 8), th.iron, pose(0, -0.025, 0)),
      part('lamp', turned([[0.001, 0], [0.026, 0.02], [0.03, 0.045], [0.014, 0.09], [0.001, 0.12]], 7), th.lamp, pose(0, -0.325, 0)),
      part('glass', turned([[0.056, 0], [0.066, 0.08], [0.056, 0.17]], 8), 0xffe9c4, pose(0, -0.33, 0)),
    ]
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4
      parts.push(part('metal', bar([Math.cos(a) * 0.07, -0.34, Math.sin(a) * 0.07], [Math.cos(a) * 0.076, -0.145, Math.sin(a) * 0.076], 0.005, 0.005, 4), th.iron))
    }
    return parts
  }, pose(x, y, z, turn(0, b.rng() * 6), scale))
}

// ---- goods ----

function crate(b: Builder, th: MarketTheme, x: number, y: number, z: number, scale: number, yaw = 0): void {
  b.prop('crate', () => {
    const parts: Part[] = []
    const s = 0.5
    for (let f = 0; f < 4; f++) for (let i = 0; i < 4; i++) {
      const m = pose(0, 0, 0, turn(0, (f * Math.PI) / 2)).multiply(pose(0, 0.07 + i * 0.12, s / 2 - 0.02))
      parts.push(part('wood', block(s - 0.05, 0.112, 0.018, { rng: b.rng, bevel: 0.004 }), i % 2 ? 0xd8d8d8 : 0xffffff, m))
    }
    for (const cx of [-1, 1]) for (const cz of [-1, 1]) parts.push(part('wood', block(0.05, s, 0.05, { rng: b.rng, bevel: 0.006 }), 0xc4c4c4, pose(cx * (s / 2 - 0.02), s / 2, cz * (s / 2 - 0.02))))
    for (let i = 0; i < 4; i++) parts.push(part('wood', block(s - 0.02, 0.018, 0.112, { rng: b.rng, bevel: 0.004 }), 0xeeeeee, pose(0, s - 0.012, -0.18 + i * 0.12)))
    return parts
  }, pose(x, y, z, turn(0, yaw), scale), tone(th.wood, b.between(0.85, 1.1)))
}

function barrel(b: Builder, th: MarketTheme, x: number, y: number, z: number, scale = 1): void {
  b.prop('barrel', () => {
    const parts: Part[] = []
    const n = 14, h = 0.78
    const r = (t: number): number => 0.24 + 0.065 * Math.sin(Math.PI * t)
    // a turned shell, every other stave a hair further in
    const profile = Array.from({ length: 9 }, (_, i) => [r(i / 8), (i / 8) * h] as const)
    const shell = turned([[0.0005, 0.03], [0.225, 0.03], [0.228, 0], ...profile, [0.22, h], [0.216, h - 0.045], [0.0005, h - 0.045]], n * 2)
    const p = shell.getAttribute('position') as THREE.BufferAttribute
    const row = profile.length + 6
    for (let k = 0; k < p.count; k++) if (Math.floor(k / row) % 2) p.setXYZ(k, p.getX(k) * 0.975, p.getY(k), p.getZ(k) * 0.975)
    shell.computeVertexNormals()
    parts.push(part('wood', shell, 0xffffff))
    for (const t of [0.07, 0.27, 0.73, 0.93]) parts.push(part('metal', turned([[r(t) - 0.006, 0], [r(t) + 0.006, 0.002], [r(t) + 0.007, 0.04], [r(t) - 0.006, 0.042]], 20), 0x8a8683, pose(0, t * h - 0.02, 0)))
    return parts
  }, pose(x, y, z, turn(0, b.rng() * 6), scale), tone(th.wood, b.between(0.8, 1.05)))
}

function sacks(b: Builder, x: number, y: number, z: number, scale: number, hex: number): void {
  const kind = b.rng() < 0.5 ? 'sack-a' : 'sack-b'
  b.prop(kind, () => [
    part('cloth', sack(0.21, 0.52, b.rng), 0xffffff),
    part('cloth', turned([[0.04, 0], [0.056, 0.01], [0.04, 0.02]], 10), 0x6a5636, pose(0, 0.435, 0)),
  ], pose(x, y, z, turn(b.between(-0.05, 0.05), b.rng() * 6, b.between(-0.05, 0.05)), scale), tone(hex, b.between(0.85, 1.1)))
}

/** Glass with essence in it: 0 a vial, 1 a flask, 2 a carboy. */
function glass(b: Builder, th: MarketTheme, kind: 0 | 1 | 2, x: number, y: number, z: number, scale = 1, hex = th.glow): void {
  const shapes = [
    { out: [[0.001, 0], [0.026, 0.002], [0.029, 0.012], [0.029, 0.1], [0.012, 0.122], [0.012, 0.142], [0.017, 0.146]], in: [[0.001, 0.005], [0.024, 0.007], [0.025, 0.074], [0.001, 0.075]], cork: [0.012, 0.137] },
    { out: [[0.001, 0], [0.05, 0.002], [0.072, 0.03], [0.07, 0.06], [0.036, 0.11], [0.016, 0.135], [0.016, 0.182], [0.022, 0.187]], in: [[0.001, 0.005], [0.047, 0.007], [0.066, 0.032], [0.063, 0.06], [0.05, 0.08], [0.001, 0.081]], cork: [0.016, 0.176] },
    { out: [[0.001, 0], [0.13, 0.004], [0.165, 0.06], [0.17, 0.17], [0.14, 0.28], [0.055, 0.35], [0.036, 0.38], [0.036, 0.44], [0.046, 0.45]], in: [[0.001, 0.01], [0.125, 0.014], [0.157, 0.064], [0.161, 0.17], [0.147, 0.235], [0.001, 0.237]], cork: [0.036, 0.43] },
  ][kind]
  const sides = kind === 2 ? 14 : 9
  b.prop(`glass-${kind}`, () => [
    part('glass', turned(shapes.out as [number, number][], sides), 0xffffff),
    part('ware', turned([[0.001, 0], [shapes.cork[0] * 0.95, 0], [shapes.cork[0] * 1.12, 0.022 + kind * 0.008], [0.001, 0.024 + kind * 0.008]], 8), 0x9c7a50, pose(0, shapes.cork[1], 0)),
  ], pose(x, y, z, undefined, scale))
  b.prop(`liquid-${kind}`, () => [part('liquid', turned(shapes.in as [number, number][], sides), 0xffffff)], pose(x, y, z, undefined, scale), tone(hex, 0.5))
}

function ingots(b: Builder, x: number, y: number, z: number, rows: number, hex: number, yaw = 0): void {
  const at = pose(x, y, z, turn(0, yaw))
  for (let r = 0; r < rows; r++) for (let i = 0; i < rows - r; i++) for (const k of [0, 1]) {
    b.prop('ingot', () => {
      const g = block(0.21, 0.045, 0.08, { bevel: 0.007 })
      const p = g.getAttribute('position') as THREE.BufferAttribute
      for (let j = 0; j < p.count; j++) if (p.getY(j) > 0) p.setXYZ(j, p.getX(j) * 0.9, p.getY(j), p.getZ(j) * 0.76)
      return [part('metal', g, 0xffffff)]
    }, at.clone().multiply(pose((k - 0.5) * 0.22 + b.between(-0.006, 0.006), 0.023 + r * 0.046, (i - (rows - r - 1) / 2) * 0.088, turn(0, b.between(-0.04, 0.04)))), tone(hex, b.between(0.85, 1.15)))
  }
}

/** A roll of cloth, its end showing the turns. */
function bolt(b: Builder, a: V3, c: V3, r: number, hex: number): void {
  b.add('cloth', bar(a, c, r, r, 14), hex)
  const d = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize()
  for (const [end, s] of [[a, -1], [c, 1]] as const) {
    const g = new THREE.TorusGeometry(r * 0.62, r * 0.1, 4, 14)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d))
    b.add('cloth', g, hex, new THREE.Matrix4().makeTranslation(end[0] + d.x * s * 0.002, end[1] + d.y * s * 0.002, end[2] + d.z * s * 0.002), 0.3)
    b.add('wood', bar(end, [end[0] + d.x * s * 0.03, end[1] + d.y * s * 0.03, end[2] + d.z * s * 0.03], r * 0.24, r * 0.24, 7), 0xa98c62)
  }
}

function folded(b: Builder, x: number, y: number, z: number, n: number, colors: readonly number[], w = 0.34, d = 0.26): void {
  for (let i = 0; i < n; i++) b.add('cloth', block(w * b.between(0.93, 1), 0.042, d * b.between(0.93, 1), { bevel: 0.018, rng: b.rng }), colors[i % colors.length], pose(x, y + 0.022 + i * 0.043, z, turn(0, b.between(-0.07, 0.07))))
}

function jar(b: Builder, x: number, y: number, z: number, scale: number, hex: number): void {
  b.prop('jar', () => [
    part('ware', turned([[0.001, 0], [0.06, 0], [0.066, 0.01], [0.1, 0.09], [0.098, 0.16], [0.06, 0.225], [0.058, 0.24], [0.072, 0.25], [0.066, 0.256], [0.052, 0.24]], 14), 0xffffff),
    part('cloth', turned([[0.076, -0.018], [0.078, 0], [0.06, 0.018], [0.001, 0.026]], 12), 0xb9a67e, pose(0, 0.252, 0)),
  ], pose(x, y, z, turn(0, b.rng() * 6), scale), tone(hex, b.between(0.8, 1.15)))
}

/** A round basket, filled with something. */
function basket(b: Builder, th: MarketTheme, x: number, y: number, z: number, scale: number, hex: number, size = 0.042): void {
  b.prop('basket', () => {
    const parts: Part[] = []
    for (let k = 0; k < 7; k++) {
      const r = 0.15 + k * 0.012
      parts.push(part('cloth', hoop(r, 0.0155, 5, 18), k % 2 ? 0xd0bfa0 : 0xffffff, pose(0, 0.015 + k * 0.027, 0)))
    }
    parts.push(part('cloth', turned([[0.001, 0.004], [0.15, 0.004], [0.215, 0.17], [0.21, 0.17], [0.001, 0.14]], 16), 0x8a7a5c))
    return parts
  }, pose(x, y, z, undefined, scale), tone(th.rope))
  const n = size < 0.03 ? 26 : 15
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, r = 0.165 * Math.sqrt(i / n)
    b.prop('fruit', () => [part('ware', new THREE.SphereGeometry(1, 7, 5).scale(1, 0.92, 1), 0xffffff)],
      pose(x + Math.cos(a) * r * scale, y + (0.165 + (0.17 - r) * 0.3 + b.between(0, 0.012)) * scale, z + Math.sin(a) * r * scale, turn(b.rng(), b.rng() * 6), size * scale * b.between(0.88, 1.1)), tone(hex, b.between(0.7, 1.2)))
  }
}

/** Rolled paper, tied. */
function scroll(b: Builder, a: V3, c: V3, r = 0.022): void {
  b.add('ware', bar(a, c, r, r, 9), 0xd9c9a0)
  const m = a.map((v, i) => (v + c[i]) / 2) as unknown as V3
  const e = m.map((v, i) => v + (c[i] - a[i]) * 0.06) as unknown as V3
  b.add('cloth', bar(m, e, r * 1.12, r * 1.12, 9), 0x7c2e28)
}

function shield(b: Builder, th: MarketTheme, m: THREE.Matrix4, hex: number): void {
  b.within(m, () => {
    b.add('wood', turned([[0.001, 0.055], [0.12, 0.05], [0.24, 0.032], [0.36, 0], [0.355, -0.014], [0.001, 0.03]], 26), hex)
    b.add('metal', hoop(0.357, 0.014, 6, 30), th.bright)
    b.add('metal', turned([[0.1, 0], [0.095, 0.018], [0.075, 0.055], [0.03, 0.08], [0.001, 0.085]], 14), th.bright, pose(0, 0.045, 0))
    for (let i = 0; i < 8; i++) stud(b, th, Math.cos((i / 8) * 6.283) * 0.3, 0.022, Math.sin((i / 8) * 6.283) * 0.3)
  })
}

// ---- the merchants' own things ----

type Dress = (b: Builder, th: MarketTheme, levels: readonly number[], side: number) => void

/** A shelf's places from left to right, leaving the uprights free. */
const along = (n: number, i: number): number => -1.45 + (2.9 * (i + 0.5)) / n

const quartermaster: Dress = (b, th, levels, side) => {
  const canvas = 0xb8a47c
  for (let i = 0; i < 5; i++) crate(b, th, along(5, i), levels[0], shelfZ, 0.62, b.between(-0.1, 0.1))
  // bedrolls, strapped
  for (let i = 0; i < 6; i++) {
    const x = along(6, i)
    bolt(b, [x - 0.19, levels[1] + 0.09, shelfZ], [x + 0.19, levels[1] + 0.09, shelfZ], 0.088, i % 3 ? th.runner.quartermaster : canvas)
    for (const s of [-0.1, 0.1]) b.add('ware', turned([[0.089, 0], [0.095, 0.004], [0.095, 0.026], [0.089, 0.03]], 14), 0x4a2f1c, pose(x + s + 0.015, levels[1] + 0.09, shelfZ, turn(0, 0, Math.PI / 2)))
  }
  for (let i = 0; i < 8; i++) if (i % 3 !== 2) jar(b, along(8, i), levels[2], shelfZ, 0.95, 0x9a7a58)
  else folded(b, along(8, i), levels[2], shelfZ, 4, [canvas, th.runner.quartermaster])
  // on the counter: bandage rolls, a small sack, bread
  for (let i = 0; i < 9; i++) b.add('cloth', turned([[0.001, 0], [0.036, 0], [0.038, 0.01], [0.038, 0.07], [0.034, 0.078], [0.012, 0.076], [0.01, 0.06]], 12), 0xe6dfcb, pose(-1.45 + (i % 5) * 0.085 + (i > 4 ? 0.04 : 0), TOP + (i > 4 ? 0.078 : 0), counterZ + 0.05 + (i > 4 ? 0.02 : 0)))
  sacks(b, 1.42, TOP, counterZ - 0.02, 0.62, canvas)
  sacks(b, 1.12, TOP, counterZ + 0.1, 0.5, canvas)
  for (let i = 0; i < 4; i++) b.add('ware', new THREE.SphereGeometry(0.09, 12, 8).scale(1.35, 0.62, 0.9), 0xb07a42, pose(0.78 + (i % 2) * 0.15, TOP + 0.05 + (i > 1 ? 0.075 : 0), counterZ + (i > 1 ? 0.02 : 0.06), turn(0, b.between(-0.4, 0.4))), 0.14)
  // beside: spears in a rack, shields against it, sacks
  const x = side * 2.55
  b.beam(0.5, 0.08, 1.7, th.woodDark, x, 0.1, -0.45)
  for (const z of [-1.2, 0.3]) b.beam(0.08, 1.25, 0.08, th.woodDark, x, 0.68, z)
  for (const y of [0.55, 1.22]) b.beam(0.09, 0.07, 1.66, th.wood, x, y, -0.45)
  for (let i = 0; i < 6; i++) {
    const z = -1.05 + i * 0.24, lean = b.between(-0.015, 0.03)
    b.add('wood', bar([x + side * 0.11, 0.14, z], [x + side * 0.05, 2.0, z + lean], 0.0165, 0.014, 7), th.wood)
    const blade = new THREE.Shape().moveTo(-0.012, 0).lineTo(-0.036, 0.075).lineTo(0, 0.27).lineTo(0.036, 0.075).lineTo(0.012, 0).lineTo(-0.012, 0)
    b.add('metal', cutOut(blade, 0.004, 0.006), 0xc6c8c6, pose(x + side * 0.05, 2.0, z + lean, turn(0, Math.PI / 2)))
    b.add('metal', turned([[0.02, 0], [0.024, 0.02], [0.017, 0.1]], 8), th.bright, pose(x + side * 0.052, 1.93, z + lean))
  }
  shield(b, th, pose(x - side * 0.02, 0.46, 0.76, turn(1.25, 0.1)), th.clothA)
  sacks(b, side * 2.5, 0, -1.55, 1.05, canvas)
}

const broker: Dress = (b, th, levels, side) => {
  const metals = [0xb4623a, 0x9fa3a4, 0xc79a48]
  for (let i = 0; i < 5; i++) ingots(b, along(5, i), levels[0], shelfZ, 3, metals[i % 3])
  for (let i = 0; i < 7; i++) if (i % 2) jar(b, along(7, i), levels[1], shelfZ, 1, 0x3f3a36)
  else folded(b, along(7, i), levels[1], shelfZ, 5, [0x6b4327, 0x82542f, 0x59361f], 0.36, 0.3)
  // plans in a rack of cells
  for (let i = 0; i < 22; i++) {
    const x = -1.45 + (i % 11) * 0.28 + b.between(-0.04, 0.04), y = levels[2] + 0.03 + Math.floor(i / 11) * 0.055
    scroll(b, [x, y, shelfZ - 0.2], [x, y, shelfZ + 0.19 + b.between(-0.05, 0.03)], 0.026)
  }
  // tools along the back beam
  for (let i = 0; i < 5; i++) {
    const x = -1.1 + i * 0.55, y = 2.16
    b.add('wood', bar([x, y, shelfZ + 0.25], [x, y - 0.3, shelfZ + 0.25], 0.013, 0.016, 7), th.wood)
    if (i % 2) b.beam(0.16, 0.06, 0.06, 0x8c8f90, x, y - 0.31, shelfZ + 0.25, undefined, 'metal', 0.012)
    else for (const s of [-1, 1]) b.add('metal', rope([[x, y - 0.18, shelfZ + 0.25], [x + s * 0.045, y - 0.3, shelfZ + 0.25], [x + s * 0.012, y - 0.42, shelfZ + 0.25]], 0.009, 6), 0x77797a)
  }
  // the counter: a plan laid open, weighed down; ingots; tongs
  b.add('ware', sheet(16, 4, (s, t) => {
    const k = Math.abs(s - 0.5) * 2
    const curl = k > 0.86 ? (k - 0.86) * 0.32 : 0
    return [-0.92 + s * 0.74, TOP + 0.012 + curl, counterZ + 0.2 - (1 - t) * 0.42]
  }, [1, 1], () => 0).deleteAttribute('aLoose'), 0xdccda4)
  for (let i = 0; i < 6; i++) b.add('ware', block(i % 2 ? 0.3 : 0.44, 0.0015, 0.005, { bevel: 0 }), 0x4a4238, pose(-0.55 + b.between(-0.03, 0.03), TOP + 0.0145, counterZ - 0.13 + i * 0.055))
  b.add('ware', new THREE.RingGeometry(0.052, 0.058, 20).rotateX(-Math.PI / 2), 0x4a4238, pose(-0.74, TOP + 0.0148, counterZ + 0.03))
  ingots(b, 1.35, TOP, counterZ, 3, metals[0], 0.2)
  ingots(b, 0.86, TOP, counterZ + 0.05, 2, metals[2], -0.15)
  b.beam(0.13, 0.05, 0.09, 0x8c8f90, -0.24, TOP + 0.035, counterZ + 0.1, turn(0, 0.5), 'metal')
  // beside: an anvil on its stump, timber
  const x = side * 2.52
  b.add('wood', turned([[0.001, 0], [0.26, 0], [0.245, 0.08], [0.235, 0.5], [0.22, 0.52], [0.001, 0.52]], 15), th.wood, pose(x, 0, 0.55))
  b.add('metal', turned([[0.246, 0], [0.252, 0.004], [0.25, 0.04], [0.244, 0.044]], 18), th.iron, pose(x, 0.36, 0.55))
  b.beam(0.18, 0.07, 0.3, th.iron, x, 0.555, 0.55, undefined, 'metal', 0.02)
  b.beam(0.1, 0.12, 0.17, th.iron, x, 0.64, 0.55, undefined, 'metal', 0.02)
  b.beam(0.15, 0.1, 0.42, 0x7f8283, x, 0.74, 0.52, undefined, 'metal', 0.014)
  b.add('metal', turned([[0.001, 0], [0.02, 0.02], [0.05, 0.14], [0.055, 0.2]], 10), 0x7f8283, pose(x, 0.75, 0.93, turn(-Math.PI / 2)))
  for (let r = 0; r < 4; r++) for (let i = 0; i < 4 - (r > 2 ? 1 : 0); i++) b.beam(0.14, 0.085, b.between(1.15, 1.3), th.wood, x - 0.22 + i * 0.15 + (r > 2 ? 0.07 : 0), 0.05 + r * 0.09, -0.85 + b.between(-0.04, 0.04))
}

const alchemist: Dress = (b, th, levels, side) => {
  for (let r = 0; r < 3; r++) {
    const n = r === 1 ? 15 : 10
    for (let i = 0; i < n; i++) {
      const x = along(n, i) + b.between(-0.02, 0.02), z = shelfZ + b.between(-0.03, 0.07)
      if (Math.abs(x) < 0.07 || b.rng() < 0.1) continue
      if (r === 1) glass(b, th, 0, x, levels[r], z, 1.35)
      else if (r === 2 && i % 3 === 0) jar(b, x, levels[r], z, 0.85, 0x6d5a4c)
      else glass(b, th, 1, x, levels[r], z, 1.3)
    }
  }
  // the still: a copper pot over a small fire, its long neck, and what drips from it
  const cx = 1.12, cz = counterZ
  b.add('metal', turned([[0.12, 0], [0.13, 0.005], [0.125, 0.03], [0.115, 0.03]], 16), th.iron, pose(cx, TOP, cz))
  for (let i = 0; i < 3; i++) b.add('metal', bar([cx + Math.cos(i * 2.1) * 0.115, TOP, cz + Math.sin(i * 2.1) * 0.115], [cx + Math.cos(i * 2.1) * 0.095, TOP + 0.13, cz + Math.sin(i * 2.1) * 0.095], 0.008, 0.008, 5), th.iron)
  b.add('lamp', turned([[0.001, 0], [0.035, 0.01], [0.03, 0.04], [0.001, 0.085]], 8), th.lamp, pose(cx, TOP + 0.03, cz))
  b.add('metal', turned([[0.001, 0], [0.07, 0.004], [0.13, 0.05], [0.142, 0.11], [0.12, 0.18], [0.07, 0.22], [0.05, 0.24], [0.056, 0.25], [0.075, 0.3], [0.06, 0.35], [0.001, 0.375]], 18), 0xb5673c, pose(cx, TOP + 0.13, cz), 0)
  b.add('metal', rope([[cx - 0.02, TOP + 0.47, cz], [cx - 0.12, TOP + 0.53, cz], [cx - 0.26, TOP + 0.45, cz], [cx - 0.38, TOP + 0.24, cz]], 0.017, 14, 7), 0xb5673c)
  glass(b, th, 1, cx - 0.4, TOP, cz, 1.25)
  // vials in a stand, a mortar, an open book of receipts
  b.beam(0.62, 0.02, 0.1, th.woodDark, -1.2, TOP + 0.075, counterZ + 0.1, undefined, 'wood', 0.004)
  b.beam(0.62, 0.02, 0.12, th.woodDark, -1.2, TOP + 0.01, counterZ + 0.1, undefined, 'wood', 0.004)
  for (const s of [-0.3, 0.3]) b.beam(0.02, 0.1, 0.1, th.woodDark, -1.2 + s, TOP + 0.05, counterZ + 0.1, undefined, 'wood', 0.004)
  for (let i = 0; i < 6; i++) glass(b, th, 0, -1.44 + i * 0.096, TOP + 0.02, counterZ + 0.1, 1.15)
  b.add('stone', turned([[0.001, 0], [0.05, 0], [0.055, 0.015], [0.045, 0.03], [0.08, 0.09], [0.085, 0.11], [0.072, 0.11], [0.04, 0.05], [0.001, 0.045]], 14), th.stone, pose(-0.72, TOP, counterZ - 0.05))
  b.add('stone', bar([-0.72, TOP + 0.05, counterZ - 0.05], [-0.65, TOP + 0.19, counterZ - 0.02], 0.02, 0.013, 8), th.stone)
  book(b, 0.12, TOP + 0.012, counterZ - 0.02, 0.1)
  // herbs drying under the front beam
  for (let i = 0; i < 7; i++) herb(b, -1.5 + i * 0.5 + b.between(-0.05, 0.05), 2.32, 0.98, [0x6f7a3c, 0x8a7f4a, 0x7d5566, 0x59693a][i % 4])
  // beside: carboys in wicker
  for (const [x, z, s] of [[2.5, 0.62, 1.25], [2.42, 0.06, 1.05], [2.62, -0.5, 1.3], [2.45, -1.1, 1.1]] as const) {
    const r = 0.178 * s
    glass(b, th, 2, side * x, 0.02, z, s)
    for (let k = 0; k < 6; k++) b.add('cloth', hoop(r + (k === 5 ? 0.008 : 0), 0.011 * s, 5, 20), k % 2 ? th.rope : 0x8b7650, pose(side * x, 0.03 + k * 0.024 * s, z))
  }
  jar(b, side * 2.86, 0, 0.3, 1.5, 0x7a5a44)
}

function herb(b: Builder, x: number, y: number, z: number, hex: number): void {
  b.prop('herb', () => {
    const parts: Part[] = [part('cloth', turned([[0.014, 0], [0.02, 0.01], [0.02, 0.03], [0.014, 0.04]], 7), 0xc9b98f, pose(0, -0.08, 0))]
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, r = 0.02 + 0.055 * Math.sqrt(i / 11), len = 0.26 + 0.1 * Math.sin(i * 3.1)
      parts.push(part('ware', bar([Math.cos(a) * 0.008, -0.03, Math.sin(a) * 0.008], [Math.cos(a) * r, -len, Math.sin(a) * r], 0.003, 0.003, 3), 0x9a9468))
      for (let k = 0; k < 4; k++) {
        const t = 0.5 + k * 0.15
        const leaf = new THREE.SphereGeometry(0.021, 4, 2).scale(1, 1.5, 0.4)
        parts.push(part('ware', leaf, k % 2 ? 0xffffff : 0xd0d0d0, pose(Math.cos(a) * r * t * 1.1, -len * t, Math.sin(a) * r * t * 1.1, turn(a * 0.7 + k, a + k * 1.9, 0.5))))
      }
    }
    return parts
  }, pose(x, y, z, turn(0, b.rng() * 6), b.between(0.9, 1.2)), tone(hex))
}

function book(b: Builder, x: number, y: number, z: number, yaw: number): void {
  b.within(pose(x, y, z, turn(0, yaw)), () => {
    b.beam(0.38, 0.012, 0.25, 0x5a3420, 0, 0.0, 0, undefined, 'ware', 0.004)
    for (const s of [-1, 1]) {
      b.add('ware', sheet(6, 1, (u, t) => {
        const k = s > 0 ? u : 1 - u
        return [s * k * 0.178, 0.012 + 0.03 * Math.sin(Math.min(1, k * 1.6 + 0.12) * Math.PI) * (1 - k * 0.55) + 0.006, 0.115 - t * 0.23]
      }, [1, 1], () => 0).deleteAttribute('aLoose'), 0xe2d6b4, undefined, 0.03)
      for (let i = 0; i < 7; i++) b.add('ware', block(0.1, 0.001, 0.004, { bevel: 0 }), 0x5d5142, pose(s * 0.1, 0.04, -0.075 + i * 0.025, turn(0, 0, s * -0.13)), 0)
    }
  })
}

const weaver: Dress = (b, th, levels, side) => {
  const dyes = [th.clothA, th.clothB, th.trim, th.runner.weaver, th.runner.alchemist, 0xb99a5c, 0x6d3a34]
  for (let r = 0; r < 2; r++) for (let i = 0; i < 12; i++) {
    const x = along(12, i), hex = dyes[Math.floor(b.rng() * dyes.length)]
    if (Math.abs(x) < 0.06) continue
    bolt(b, [x, levels[r] + 0.075, shelfZ - 0.18], [x, levels[r] + 0.075, shelfZ + 0.19], 0.07, hex)
    if (i % 2) bolt(b, [x + 0.12, levels[r] + 0.2, shelfZ - 0.16], [x + 0.12, levels[r] + 0.2, shelfZ + 0.16], 0.062, dyes[(i + r) % dyes.length])
  }
  for (let i = 0; i < 6; i++) folded(b, along(6, i), levels[2], shelfZ, 3 + Math.floor(b.rng() * 4), [dyes[i % dyes.length], dyes[(i + 3) % dyes.length]])
  // the counter: folded cloth, thread on reels, shears
  folded(b, -1.35, TOP, counterZ, 6, [dyes[0], dyes[2], dyes[5]], 0.42, 0.34)
  folded(b, 1.4, TOP, counterZ, 4, [dyes[3], dyes[1]], 0.4, 0.34)
  for (let i = 0; i < 7; i++) {
    const x = 0.72 + (i % 4) * 0.1, z = counterZ - 0.1 + Math.floor(i / 4) * 0.13
    b.add('wood', turned([[0.001, 0], [0.03, 0], [0.03, 0.01], [0.012, 0.014], [0.012, 0.086], [0.03, 0.09], [0.03, 0.1], [0.001, 0.1]], 10), th.wood, pose(x, TOP, z))
    b.add('cloth', turned([[0.012, 0.014], [0.027, 0.02], [0.029, 0.05], [0.027, 0.08], [0.012, 0.086]], 12), dyes[i % dyes.length], pose(x, TOP, z))
  }
  for (const s of [-1, 1]) {
    b.add('metal', bar([-0.78 + s * 0.012, TOP + 0.014, counterZ + 0.05], [-0.78 - s * 0.03, TOP + 0.014, counterZ + 0.24], 0.009, 0.003, 5), 0xb4b7b7)
    b.add('metal', hoop(0.026, 0.006, 5, 12), 0xb4b7b7, pose(-0.78 + s * 0.028, TOP + 0.014, counterZ + 0.025))
  }
  // beside: banners for sale on a rail, two deep, and the loom's half-made cloth
  const x = side * 2.62
  for (const z of [-1.45, 0.98]) {
    b.beam(0.5, 0.07, 0.09, th.woodDark, x, 0.035, z)
    b.add('wood', turned([[0.045, 0], [0.036, 0.1], [0.03, 2.12], [0.045, 2.16], [0.05, 2.2], [0.03, 2.26], [0.001, 2.28]], 10), th.wood, pose(x, 0.05, z))
  }
  b.add('wood', bar([x, 2.1, -1.56], [x, 2.1, 1.09], 0.026, 0.026, 9), th.woodDark)
  for (let i = 0; i < 4; i++) {
    const z = -1.18 + i * 0.585 - 0.06
    b.within(pose(x + side * 0.035, 2.03, z + 0.1, turn(0, side * Math.PI / 2)), () => {
      b.add('banner', bannerCloth(i + 1, 0.54, 0, 0, 0, 0.7, i * 2), 0xffffff, undefined, 0)
      b.add('wood', bar([-0.29, 0, 0], [0.29, 0, 0], 0.013, 0.013, 6), th.wood)
      for (const s of [-0.2, 0.2]) b.add('cloth', turned([[0.02, 0], [0.026, 0.01], [0.02, 0.02]], 8), th.rope, pose(s, 0.045, 0, turn(0, 0, Math.PI / 2)))
    })
  }
}

const trader: Dress = (b, th, levels, side) => {
  for (let i = 0; i < 8; i++) jar(b, along(8, i), levels[0], shelfZ, b.between(1.15, 1.4), [0x8a5b3c, 0x6e6a5e, 0xa07a4a, 0x51606a][i % 4])
  for (let i = 0; i < 5; i++) basket(b, th, along(5, i), levels[1], shelfZ, 0.82, [0xa43a26, 0xc79a3a, 0x7d8a3a, 0x6a4326, 0xb8652c][i], i === 3 ? 0.026 : 0.045)
  for (let i = 0; i < 9; i++) if (i % 3 === 1) crate(b, th, along(9, i), levels[2], shelfZ, 0.5)
  else jar(b, along(9, i), levels[2], shelfZ, 0.9, [0x7d6a4c, 0x4f5a58][i % 2])
  // the great scale
  const cx = -1.0, cz = counterZ
  b.add('metal', turned([[0.001, 0], [0.13, 0], [0.135, 0.012], [0.1, 0.03], [0.03, 0.05], [0.02, 0.08], [0.018, 0.3], [0.03, 0.32], [0.016, 0.34], [0.014, 0.56], [0.028, 0.58], [0.03, 0.6], [0.012, 0.64], [0.001, 0.68]], 14), th.bright, pose(cx, TOP, cz))
  const tilt = b.between(-0.12, 0.12), y = TOP + 0.59
  b.add('metal', rope([[cx - 0.33, y + tilt * 0.33, cz], [cx - 0.15, y + 0.035 + tilt * 0.15, cz], [cx, y + 0.012, cz], [cx + 0.15, y + 0.035 - tilt * 0.15, cz], [cx + 0.33, y - tilt * 0.33, cz]], 0.011, 18, 6), th.bright)
  for (const s of [-1, 1]) {
    const px = cx + s * 0.33, py = y - s * tilt * 0.33, down = 0.36
    for (let i = 0; i < 3; i++) b.add('metal', bar([px, py, cz], [px + Math.cos(i * 2.09) * 0.115, py - down, cz + Math.sin(i * 2.09) * 0.115], 0.003, 0.003, 3), th.iron)
    b.add('metal', turned([[0.001, 0], [0.07, 0.006], [0.12, 0.034], [0.124, 0.034], [0.074, 0.0], [0.001, -0.006]], 18), th.bright, pose(px, py - down - 0.034, cz))
    if (s < 0) for (let i = 0; i < 3; i++) b.add('metal', turned([[0.001, 0], [0.024, 0], [0.026, 0.004], [0.024, 0.045], [0.008, 0.05], [0.012, 0.066], [0.001, 0.07]], 9), 0xa58348, pose(px + Math.cos(i * 2.1) * 0.04, py - down - 0.026, cz + Math.sin(i * 2.1) * 0.04))
    else for (let i = 0; i < 9; i++) b.add('ware', new THREE.SphereGeometry(0.018, 7, 5), 0xc79a3a, pose(px + Math.cos(i * 2.4) * 0.05 * Math.sqrt(i / 3), py - down - 0.012 + (i % 2) * 0.012, cz + Math.sin(i * 2.4) * 0.05 * Math.sqrt(i / 3)))
  }
  // coin in a tray, the ledger, a basket
  b.beam(0.4, 0.025, 0.26, th.woodDark, 0.92, TOP + 0.013, counterZ, undefined, 'wood', 0.006)
  for (let i = 0; i < 12; i++) {
    const n = 3 + Math.floor(b.rng() * 6)
    for (let k = 0; k < n; k++) b.prop('coin', () => [part('metal', turned([[0.001, 0], [0.018, 0], [0.019, 0.0015], [0.019, 0.004], [0.018, 0.0055], [0.001, 0.0055]], 10), 0xffffff)], pose(0.77 + (i % 4) * 0.1 + b.between(-0.002, 0.002), TOP + 0.026 + k * 0.0056, counterZ - 0.085 + Math.floor(i / 4) * 0.085 + b.between(-0.002, 0.002)), tone(i % 3 ? 0xd1a34a : 0xbfc2c0))
  }
  book(b, 0.32, TOP + 0.012, counterZ - 0.05, -0.12)
  basket(b, th, 1.45, TOP, counterZ, 0.85, 0xa43a26)
  // beside: barrels, crates, sacks, open baskets
  barrel(b, th, side * 2.5, 0, 0.72)
  barrel(b, th, side * 2.6, 0, 0.08, 0.94)
  crate(b, th, side * 2.5, 0, -0.62, 1.1, 0.08)
  crate(b, th, side * 2.53, 0.55, -0.66, 0.84, -0.2)
  sacks(b, side * 2.48, 0, -1.24, 1.05, 0xb8a47c)
  basket(b, th, side * 2.5, 0.78, 0.72, 0.95, 0xc79a3a)
}

const DRESS: Readonly<Record<MerchantId, Dress>> = { quartermaster, broker, alchemist, weaver, trader }

export function buildStall(b: Builder, th: MarketTheme, place: StallPlace): void {
  b.within(pose(place.x, 0, place.z, turn(0, place.yaw)), () => {
    // a deck to stand on
    const boards = 11, d = 2.62 / boards
    for (let i = 0; i < boards; i++) b.beam(3.9 + b.between(-0.03, 0.03), 0.05, d - 0.01, th.wood, 0, deck - 0.025, -1.52 + d * (i + 0.5), undefined, 'wood', 0.008)
    posts(b, th)
    canopy(b, th)
    counter(b, th, th.runner[place.merchant])
    const levels = shelves(b, th)
    DRESS[place.merchant](b, th, levels, place.side)
    sign(b, th, place.merchant, -place.side * 1.5)
    const y = th.canopy === 'sail' ? 2.2 : 2.36
    if (th.canopy === 'sail') b.add('wood', bar([-postX, 2.24, 1.16], [postX, 2.24, 1.16], 0.028, 0.026), th.wood)
    for (const x of [-1.62, 1.62]) lantern(b, th, x, y, 1.12, 1.15)
    lantern(b, th, place.side * 0.8, y, -0.75, 1)
  })
}
