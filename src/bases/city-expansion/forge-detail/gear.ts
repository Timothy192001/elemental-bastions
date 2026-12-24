// What the Blacksmith's pieces look like: a shape for every slot of every faction, each at five tiers. A tier is seen from
// across the forge: 1 black iron and plain wrapping, 2 bright steel with bronze, 3 polished with brass and more plates,
// 4 gold fittings and a gem, 5 runes that glow.
//
// Weapons stand along +y about their middle and face +z. Armour stands on its waist (y 0). Gadgets stand on their foot.
import type * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import type { SlotId } from '../../blacksmith/index.ts'
import {
  Kit, bar, blade, block, crescent, lump, placed, pole, ring, shell, straightBlade, turned,
  type KitSurface, type Station, type Tint,
} from './shapes.ts'

interface Finish {
  tier: number
  metal: KitSurface
  steel: Tint
  trimOn: KitSurface
  trim: Tint
  wrap: Tint
  accent: Tint
  gem: boolean
  runes: boolean
}

const STEEL: readonly Tint[] = [[0.95, 0.92, 0.9], [0.62, 0.62, 0.64], [0.82, 0.83, 0.85], [0.95, 0.95, 0.97], [1, 0.99, 0.95]]
const TRIM: readonly Tint[] = [[0.8, 0.76, 0.72], [0.62, 0.4, 0.23], [0.86, 0.64, 0.33], [1, 0.76, 0.36], [1, 0.8, 0.42]]
/** Each faction's leather and cloth, over the leather surface. */
const WRAP: Readonly<Record<FactionId, Tint>> = { stone: [1.05, 1, 0.85], flame: [1.25, 0.5, 0.42], gale: [1.9, 1.95, 1.9], tide: [0.62, 0.95, 1.35] }
const ACCENT: Readonly<Record<FactionId, Tint>> = { stone: [0.55, 0.95, 0.5], flame: [1.9, 0.42, 0.3], gale: [2.3, 2.5, 2.55], tide: [0.4, 1.15, 2.2] }

function finish(faction: FactionId, tier: number): Finish {
  const i = Math.min(5, Math.max(1, Math.floor(tier))) - 1
  return {
    tier: i + 1, metal: i ? 'steel' : 'iron', steel: STEEL[i], trimOn: i ? 'steel' : 'iron', trim: TRIM[i],
    wrap: i ? WRAP[faction] : [0.95, 0.9, 0.82], accent: ACCENT[faction], gem: i >= 3, runes: i >= 4,
  }
}

type Build = (k: Kit, f: Finish) => void

const metal = (k: Kit, f: Finish, g: THREE.BufferGeometry, at?: Parameters<Kit['add']>[2]): void => k.add(f.metal, g, at, { tint: f.steel })
const trim = (k: Kit, f: Finish, g: THREE.BufferGeometry, at?: Parameters<Kit['add']>[2]): void => k.add(f.trimOn, g, at, { tint: f.trim })
const gem = (k: Kit, f: Finish, x: number, y: number, z: number, r: number): void => {
  if (f.gem) k.add('glow', lump(1, r, 1), [x, y, z])
  trim(k, f, ring(r * 1.25, r * 0.28, 14, 5), [x, y, z - r * 0.25])
}
/** Short bright strokes along a line: the runes of tier 5. */
const runes = (k: Kit, f: Finish, x: number, y0: number, y1: number, z: number, n = 5, size = 0.03): void => {
  if (!f.runes) return
  for (const side of [1, -1]) for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / n
    k.add('glow', block(size * 0.24, size, 0.003, 0.001), placed(x, y, z * side, 0, 0, i % 2 ? 0.5 : -0.5))
    if (i % 2) k.add('glow', block(size * 0.7, size * 0.22, 0.003, 0.001), [x, y, z * side])
  }
}

/** A wooden haft with its grip bound and its foot shod. */
function haft(k: Kit, f: Finish, y0: number, y1: number, r: number, gripAt: number, grip = 0.24): void {
  k.add('timber', pole(r, y1 - y0, 10, r * 0.92), [0, (y0 + y1) / 2, 0])
  k.add('leather', turned([[r * 1.04, 0], [r * 1.24, 0.01], [r * 1.18, grip / 2], [r * 1.24, grip - 0.01], [r * 1.04, grip]], 10), [0, gripAt - grip / 2, 0], { tint: f.wrap })
  for (let i = 1; i < 6; i++) k.add('leather', ring(r * 1.2, r * 0.13, 10, 4), placed(0, gripAt - grip / 2 + (grip * i) / 6, 0, Math.PI / 2 + 0.18), { tint: [f.wrap[0] * 0.55, f.wrap[1] * 0.55, f.wrap[2] * 0.55] })
  trim(k, f, turned([[r * 0.4, 0], [r * 1.35, 0.02], [r * 1.35, 0.06], [r * 1.05, 0.075]], 10), [0, y0 - 0.012, 0])
  if (f.tier >= 3) for (const u of [0.33, 0.66]) trim(k, f, turned([[r, 0], [r * 1.3, 0.008], [r * 1.3, 0.022], [r, 0.03]], 10), [0, y0 + (y1 - y0) * u, 0])
}

/** The socket that takes a blade on a haft's end. */
const socket = (k: Kit, f: Finish, y: number, r: number): void => {
  trim(k, f, turned([[r, 0], [r * 1.5, 0.012], [r * 1.35, 0.05], [r * 1.7, 0.09], [r * 0.9, 0.13]], 10), [0, y, 0])
}

const WEAPONS: Readonly<Record<FactionId, Build>> = {
  stone(k, f) {
    haft(k, f, -0.7, 0.62, 0.021, -0.42, 0.3)
    k.at(placed(0, 0.5, 0), () => {
      // a river boulder, squared by the chisel, in an iron cage
      k.add('masonry', block(0.3, 0.19, 0.19, 0.045), [0, 0, 0], { tint: [0.82, 0.82, 0.78] })
      for (const x of [-0.085, 0.085]) trim(k, f, block(0.032, 0.205, 0.205, 0.045), [x, 0, 0])
      trim(k, f, block(0.2, 0.024, 0.06, 0.006), [0, 0.1, 0])
      if (f.tier >= 2) for (const s of [-1, 1]) metal(k, f, turned([[0.001, 0], [0.07, 0.002], [0.088, 0.02], [0.088, 0.05]], 8), placed(s * 0.19, 0, 0, 0, 0, s * Math.PI / 2))
      if (f.tier >= 3) for (const s of [-1, 1]) for (const y of [-0.06, 0.06]) trim(k, f, lump(2, 0.016, 0), [s * 0.085, y, 0.102])
      gem(k, f, 0, 0, 0.1, 0.03)
      if (f.runes) for (const s of [-1, 1]) k.at(placed(0.0, 0, 0.0975 * s), () => { for (const x of [-0.13, 0.13]) k.add('glow', block(0.012, 0.09, 0.003, 0.001), [x, 0, 0]) })
    })
  },
  tide(k, f) {
    // a moon of steel round the fist, points forward
    metal(k, f, crescent(0.36, 0.15, 0.011, 2.0))
    k.add('leather', pole(0.019, 0.3, 10), placed(0, 0.02, 0, 0, 0, Math.PI / 2), { tint: f.wrap })
    for (const s of [-1, 1]) {
      trim(k, f, bar([[s * 0.15, 0.02, 0], [s * 0.24, 0.05, 0], [s * 0.33, 0.13, 0]], 0.013, 8), [0, 0, 0])
      trim(k, f, lump(3, 0.026), [s * 0.155, 0.02, 0])
    }
    trim(k, f, bar([[0, 0.02, 0], [0, 0.2, 0], [0, 0.33, 0]], 0.011, 6))
    if (f.tier >= 3) metal(k, f, crescent(0.2, 0.07, 0.007, 1.4), [0, 0.05, 0])
    gem(k, f, 0, 0.36, 0.012, 0.024)
    if (f.runes) for (let i = -3; i <= 3; i++) if (i) for (const z of [0.012, -0.012]) k.add('glow', block(0.009, 0.045, 0.003, 0.001), placed(Math.sin(i * 0.36) * 0.36, Math.cos(i * 0.36) * 0.36, z, 0, 0, -i * 0.36))
  },
  flame(k, f) {
    metal(k, f, straightBlade(-0.24, 0.86, 0.031, 0.0065, 0.17, 0.008, 18, 0.2))
    // the guard is two licks of flame, the grip is bound over rayskin
    trim(k, f, turned([[0.012, 0], [0.034, 0.006], [0.034, 0.016], [0.012, 0.024]], 12), [0, -0.262, 0])
    for (const s of [-1, 1]) trim(k, f, bar([[0, -0.25, 0], [s * 0.05, -0.25, 0], [s * 0.09, -0.22, 0], [s * 0.085, -0.17, 0]], 0.0085, 8), [0, 0, 0])
    k.add('leather', turned([[0.013, 0], [0.018, 0.03], [0.0155, 0.12], [0.018, 0.2], [0.014, 0.21]], 10), [0.004, -0.475, 0], { tint: f.wrap })
    for (let i = 0; i < 7; i++) k.add('leather', ring(0.0175, 0.0035, 10, 4), placed(0.004, -0.45 + i * 0.027, 0, Math.PI / 2 + (i % 2 ? 0.3 : -0.3)), { tint: [0.4, 0.16, 0.14] })
    trim(k, f, turned([[0.001, -0.04], [0.02, -0.03], [0.024, -0.01], [0.014, 0.008]], 10), [0.004, -0.475, 0])
    if (f.tier >= 3) trim(k, f, straightBlade(-0.24, 0.13, 0.02, 0.0085, 0.004, 0.012, 4, 0.3))
    gem(k, f, 0, -0.25, 0.036, 0.013)
    if (f.runes) k.add('glow', straightBlade(-0.1, 0.5, 0.0035, 0.0078, 0.075, 0.0035, 10, 0.3), [-0.006, 0, 0])
  },
  gale(k, f) {
    haft(k, f, -0.82, 0.42, 0.016, -0.12, 0.34)
    socket(k, f, 0.36, 0.016)
    k.at(placed(0, 0.46, 0), () => {
      const n = 4 + f.tier
      const wide = 1.15
      for (let i = 0; i < n; i++) {
        const a = ((i / (n - 1)) * 2 - 1) * wide
        k.at(placed(0, 0, i % 2 ? 0.006 : -0.006, 0, 0, -a), () => metal(k, f, straightBlade(0.02, 0.38, 0.016, 0.003, 0, 0.016, 6, 0.2)))
        if (i === n - 1) continue
        // the leaf between two ribs, folded once
        const b = (((i + 1) / (n - 1)) * 2 - 1) * wide
        const leaf: Station[] = [0.1, 0.2, 0.32].map((r) => ({ x: Math.sin((a + b) / 2) * r, y: Math.cos((a + b) / 2) * r, nx: Math.cos((a + b) / 2), ny: -Math.sin((a + b) / 2), a: Math.tan((b - a) / 2) * r, b: Math.tan((b - a) / 2) * r, t: 0.008 }))
        k.add('leather', blade(leaf), [0, 0, 0], { tint: i % 2 ? f.accent : f.wrap })
      }
      trim(k, f, turned([[0.001, -0.014], [0.034, -0.01], [0.034, 0.01], [0.001, 0.014]], 14), placed(0, 0.01, 0, Math.PI / 2))
      gem(k, f, 0, 0.01, 0.018, 0.018)
      if (f.runes) for (let i = 0; i < 5; i++) { const a = ((i + 0.5) / 5 * 2 - 1) * wide; for (const z of [0.014, -0.014]) k.add('glow', block(0.05, 0.006, 0.003, 0.001), placed(Math.sin(a) * 0.29, Math.cos(a) * 0.29, z, 0, 0, -a)) }
    })
    if (f.tier >= 2) k.add('leather', bar([[0.02, 0.36, 0], [0.09, 0.26, 0.01], [0.06, 0.12, 0.02], [0.1, 0.0, 0.01]], 0.007, 10, 4), [0, 0, 0], { tint: f.accent })
  },
}

const POLEARMS: Readonly<Record<FactionId, Build>> = {
  stone(k, f) {
    socket(k, f, 0.42, 0.018)
    metal(k, f, straightBlade(0.52, 0.42, 0.05, 0.009, 0.09, 0.016, 12, 0.35))
    if (f.tier >= 3) metal(k, f, straightBlade(0, 0.11, 0.018, 0.006, 0, 0.018, 4, 0.7), placed(-0.02, 0.58, 0, 0, 0, 1.4))
    runes(k, f, -0.012, 0.6, 0.8, 0.0085, 4)
  },
  tide(k, f) {
    socket(k, f, 0.48, 0.016)
    metal(k, f, blade([[0.58, 0.008], [0.64, 0.026], [0.7, 0.036], [0.78, 0.028], [0.9, 0.012], [0.97, 0.001]].map(([y, w]) => ({ x: 0, y, nx: 1, ny: 0, a: w, b: w, t: Math.max(0.001, w * 0.28) }))))
    // coral barbs
    for (let i = 0; i < Math.min(3, f.tier); i++) for (const s of [-1, 1]) trim(k, f, bar([[0, 0.5 - i * 0.07, 0], [s * 0.05, 0.53 - i * 0.07, 0], [s * 0.065, 0.59 - i * 0.07, 0]], 0.0075, 6, 5))
    runes(k, f, 0, 0.66, 0.84, 0.0095, 3)
  },
  flame(k, f) {
    socket(k, f, 0.36, 0.017)
    metal(k, f, straightBlade(0.46, 0.5, 0.036, 0.0075, 0.12, 0.01, 14, 0.22))
    trim(k, f, bar([[0.02, 0.45, 0], [0.07, 0.47, 0], [0.085, 0.54, 0]], 0.0085, 8, 5))
    if (f.runes) k.add('glow', straightBlade(0.52, 0.3, 0.003, 0.0088, 0.05, 0.003, 8, 0.3), [-0.004, 0, 0])
  },
  gale(k, f) {
    socket(k, f, 0.5, 0.015)
    // a kestrel's beak
    metal(k, f, blade(Array.from({ length: 11 }, (_, i) => {
      const a = -0.35 + (i / 10) * 2.5
      const w = Math.max(0.001, Math.sin(Math.min(1, (1 - i / 10) * 1.6) * Math.PI / 2) * 0.024)
      return { x: 0.11 - Math.cos(a) * 0.12, y: 0.72 + Math.sin(a) * 0.17, nx: -Math.cos(a), ny: Math.sin(a), a: w, b: w * 0.8, t: w * 0.26 }
    })))
    if (f.tier >= 3) metal(k, f, straightBlade(0.6, 0.18, 0.012, 0.005, 0, 0.012, 5, 0.5), [-0.012, 0, 0])
    if (f.tier >= 2) k.add('leather', bar([[0, 0.5, 0.01], [-0.07, 0.42, 0.012], [-0.05, 0.3, 0.02], [-0.09, 0.2, 0.012]], 0.006, 10, 4), [0, 0, 0], { tint: f.accent })
    runes(k, f, -0.014, 0.63, 0.73, 0.0075, 2, 0.022)
  },
}

function pair(build: Build): Build {
  return (k, f) => {
    // two of them, as they stand in the ranks
    for (const [x, y] of [[-0.075, 0], [0.075, -0.07]]) k.at(placed(x, y, 0), () => {
      haft(k, f, -0.92, 0.44, 0.0165, -0.1, 0.3)
      build(k, f)
    })
  }
}

const RANGED: Readonly<Record<FactionId, Build>> = {
  stone(k, f) {
    // slings, cords and pouch, and the stones for them
    for (const s of [-1, 1]) k.at(placed(s * 0.13, 0, 0), () => {
      for (const c of [-1, 1]) k.add('leather', bar([[c * 0.012, 0.6, 0], [c * 0.05, 0.25, 0], [c * 0.075, -0.1, 0.01], [c * 0.05, -0.28, 0.02]], 0.0065, 14, 5), [0, 0, 0], { tint: f.wrap })
      k.add('leather', shell([{ y: -0.4, rx: 0.02, rz: 0.012 }, { y: -0.36, rx: 0.062, rz: 0.03 }, { y: -0.29, rx: 0.068, rz: 0.03 }, { y: -0.24, rx: 0.05, rz: 0.02 }], -1.6, 1.6, 0.007), [0, 0, 0], { tint: f.wrap })
      k.add('masonry', lump(4 + s, 0.047), [0, -0.3, 0.012])
      trim(k, f, ring(0.028, 0.0065, 14, 5), [0, 0.625, 0])
      gem(k, f, 0, -0.36, 0.045, 0.012)
      if (f.runes) k.add('glow', block(0.008, 0.045, 0.004, 0.001), [0, -0.295, 0.06])
    })
    if (f.tier >= 3) for (let i = 0; i < 3; i++) metal(k, f, lump(i, 0.026), [-0.05 + i * 0.05, -0.44, 0.03])
  },
  tide(k, f) {
    // a sheaf of ice javelins in a bound quiver
    k.add('leather', turned([[0.001, -0.62], [0.062, -0.61], [0.074, -0.4], [0.084, -0.1], [0.09, -0.08]], 14), [0, 0, 0], { tint: f.wrap })
    for (const y of [-0.52, -0.32, -0.12]) trim(k, f, turned([[0.078, 0], [0.093, 0.004], [0.093, 0.024], [0.078, 0.028]], 14), [0, y, 0])
    const n = 3 + f.tier
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const lean = 0.09
      k.at(placed(Math.cos(a) * 0.036, -0.05, Math.sin(a) * 0.036, Math.sin(a) * lean, 0, -Math.cos(a) * lean), () => {
        k.add('timber', pole(0.0075, 0.4, 7), [0, 0.02, 0])
        k.add(f.metal, turned([[0.008, 0.2], [0.024, 0.25], [0.02, 0.36], [0.009, 0.5], [0.001, 0.6]], 6), [0, 0, 0], { tint: f.tier > 1 ? [0.6, 0.86, 1.02] : f.steel })
      })
    }
    gem(k, f, 0, -0.31, 0.094, 0.018)
    runes(k, f, 0, -0.27, -0.15, 0.092, 2)
  },
  flame(k, f) {
    // a recurved bow, strung
    const bow: [number, number, number][] = [[-0.03, 0.68, 0], [-0.075, 0.6, 0], [-0.02, 0.42, 0], [0.075, 0.2, 0], [0.05, 0, 0], [0.075, -0.2, 0], [-0.02, -0.42, 0], [-0.075, -0.6, 0], [-0.03, -0.68, 0]]
    k.add('timber', bar(bow, 0.0165, 40, 8), [0, 0, 0], { tint: [1.25, 0.75, 0.6] })
    k.add('leather', pole(0.022, 0.17, 10), [0.052, 0, 0], { tint: f.wrap })
    for (const s of [-1, 1]) {
      trim(k, f, bar([[-0.03, s * 0.68, 0], [-0.07, s * 0.61, 0], [-0.052, s * 0.52, 0]], 0.0195, 8, 7))
      if (f.tier >= 3) metal(k, f, bar([[0.02, s * 0.33, 0], [0.066, s * 0.22, 0], [0.066, s * 0.12, 0]], 0.0205, 8, 7))
    }
    k.add('leather', pole(0.0028, 1.3, 5), [-0.062, 0, 0], { tint: [2.4, 2.8, 3] })
    // one arrow laid ready
    k.add('timber', pole(0.0055, 0.72, 6), placed(0.02, 0.012, 0.022, 0, 0, Math.PI / 2))
    metal(k, f, straightBlade(0, 0.075, 0.015, 0.005, 0, 0.015, 4, 0.8), placed(0.38, 0.012, 0.022, 0, 0, -Math.PI / 2))
    for (const r of [0, 1.05, -1.05]) k.add('leather', block(0.11, 0.032, 0.002, 0.001), placed(-0.28, 0.012, 0.022, r), { tint: f.accent })
    gem(k, f, 0.052, 0.12, 0.018, 0.013)
    runes(k, f, 0.012, 0.36, 0.46, 0.018, 2, 0.024)
    runes(k, f, 0.012, -0.46, -0.36, 0.018, 2, 0.024)
  },
  gale(k, f) {
    // whistling darts, spread on their strap
    const n = 4 + Math.ceil(f.tier / 2)
    for (let i = 0; i < n; i++) {
      const u = (i / (n - 1)) * 2 - 1
      k.at(placed(u * 0.17, -0.04 * u * u, 0, 0, 0, -u * 0.32), () => {
        k.add('timber', pole(0.0075, 0.42, 7), [0, -0.05, 0])
        metal(k, f, straightBlade(0.15, 0.22, 0.021, 0.006, 0, 0.021, 7, 0.75))
        trim(k, f, turned([[0.008, 0], [0.015, 0.012], [0.015, 0.03], [0.009, 0.042]], 8), [0, 0.13, 0])
        for (const r of [0, Math.PI / 2]) k.add('leather', block(0.042, 0.12, 0.002, 0.001), placed(0, -0.21, 0, 0, r), { tint: i % 2 ? f.accent : f.wrap })
        runes(k, f, 0, 0.2, 0.26, 0.007, 1, 0.03)
      })
    }
    k.add('leather', block(0.5, 0.05, 0.014, 0.005), [0, -0.03, 0.012], { tint: [0.8, 0.75, 0.66] })
    for (const s of [-1, 1]) trim(k, f, ring(0.024, 0.006, 12, 5), [s * 0.265, -0.03, 0.012])
    gem(k, f, 0, -0.03, 0.022, 0.014)
  },
}

/** Height, and half width and depth, of the chest a piece of armour goes round. */
const CHEST = [
  { y: 0, rx: 0.165, rz: 0.115 }, { y: 0.1, rx: 0.158, rz: 0.112 }, { y: 0.22, rx: 0.178, rz: 0.127 },
  { y: 0.34, rx: 0.192, rz: 0.134 }, { y: 0.44, rx: 0.176, rz: 0.118 }, { y: 0.52, rx: 0.12, rz: 0.088 },
] as const
const chestAt = (y: number): { rx: number; rz: number } => {
  const i = Math.min(CHEST.length - 2, Math.max(0, CHEST.findIndex((r) => r.y > y) - 1))
  const a = CHEST[i]
  const b = CHEST[i + 1]
  const u = Math.min(1, Math.max(0, (y - a.y) / (b.y - a.y)))
  return { rx: a.rx + (b.rx - a.rx) * u, rz: a.rz + (b.rz - a.rz) * u }
}
const grown = (rows: readonly { y: number; rx: number; rz: number }[], by: number) => rows.map((r) => ({ y: r.y, rx: r.rx + by, rz: r.rz + by }))

/** Overlapping hoops round the waist and hips. */
function skirt(k: Kit, f: Finish, rows: number, cloth: Tint): void {
  k.add('leather', shell([{ y: -0.26, rx: 0.235, rz: 0.175 }, { y: -0.12, rx: 0.205, rz: 0.148 }, { y: 0.01, rx: 0.17, rz: 0.12 }], -Math.PI, Math.PI, 0.006, 22), [0, 0, 0], { tint: cloth })
  for (let i = 0; i < rows; i++) for (let p = 0; p < 6; p++) {
    const a = (p / 6) * Math.PI * 2 + 0.52
    const y = -0.05 - i * 0.068
    const r = 0.026 + i * 0.022
    metal(k, f, shell([{ y: y - 0.046, rx: 0.172 + r + 0.016, rz: 0.12 + r + 0.016 }, { y: y + 0.034, rx: 0.172 + r, rz: 0.12 + r }], a - 0.44, a + 0.44, 0.006, 5))
  }
}

function shoulders(k: Kit, f: Finish, plates: number, size: number): void {
  for (const s of [-1, 1]) k.at(placed(s * 0.215, 0.445, 0, 0, 0, -s * 0.42), () => {
    for (let i = 0; i < plates; i++) {
      const r = (0.088 + i * 0.013) * size
      const y = -i * 0.05 * size
      metal(k, f, shell([{ y: y - 0.045 * size, rx: r * 1.02, rz: r * 1.12 }, { y: y + 0.012 * size, rx: r * 0.92, rz: r * 1.02 }, { y: y + 0.05 * size, rx: r * 0.52, rz: r * 0.6 }], s * Math.PI / 2 - 1.55, s * Math.PI / 2 + 1.55, 0.007, 10))
    }
    trim(k, f, lump(1, 0.017 * size), [s * 0.03, 0.062 * size, 0])
  })
}

const collar = (k: Kit, f: Finish): void =>
  trim(k, f, shell([{ y: 0.49, rx: 0.106, rz: 0.088 }, { y: 0.53, rx: 0.086, rz: 0.078 }, { y: 0.565, rx: 0.088, rz: 0.08 }], -Math.PI, Math.PI, 0.007, 20))

/** The under-coat every armour is laid on. */
const coat = (k: Kit, tint: Tint): void => k.add('leather', shell(CHEST, -Math.PI, Math.PI, 0.008, 22), [0, 0, 0], { tint })

/** Plates laced in rows: scales, slates or small steel leaves. */
function lamellar(k: Kit, f: Finish, rows: number, across: number, y0: number, y1: number, surface: KitSurface = f.metal, tint: Tint = f.steel): void {
  const h = ((y1 - y0) / rows) * 1.45
  for (let i = 0; i < rows; i++) for (let p = 0; p < across; p++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / rows
    const a = ((p + (i % 2) * 0.5) / across) * Math.PI * 2
    const r = chestAt(y)
    const x = Math.sin(a) * (r.rx + 0.019)
    const z = Math.cos(a) * (r.rz + 0.019)
    k.add(surface, block((Math.PI * 2 * 0.16) / across * 1.06, h, 0.007, 0.005), placed(x, y, z, 0.13, Math.atan2(Math.sin(a) / r.rx, Math.cos(a) / r.rz)), { tint: (p + i) % 5 === 0 ? [tint[0] * 0.9, tint[1] * 0.9, tint[2] * 0.9] : tint })
  }
}

const breast = (k: Kit, f: Finish, half: number): void => {
  metal(k, f, shell(grown(CHEST.slice(1, 5), 0.012), -half, half, 0.009, 16))
  metal(k, f, shell(grown(CHEST.slice(1, 5), 0.012), Math.PI - half, Math.PI + half, 0.009, 16))
  for (const s of [-1, 1]) k.add('leather', shell(grown(CHEST.slice(2, 4), 0.017), s * Math.PI / 2 - 0.5, s * Math.PI / 2 + 0.5, 0.006, 6), [0, 0, 0], { tint: [0.7, 0.62, 0.55] })
}

const HERO_ARMOR: Readonly<Record<FactionId, Build>> = {
  stone(k, f) {
    coat(k, f.wrap)
    // beds of stone, one over the other
    const beds = 3 + Math.min(4, f.tier)
    for (let i = 0; i < beds; i++) {
      const y0 = 0.05 + (i * 0.4) / beds
      const a = chestAt(y0)
      const b = chestAt(y0 + 0.44 / beds)
      const off = i % 2 ? 0.017 : 0.024
      const rows = [{ y: y0, rx: a.rx + off, rz: a.rz + off }, { y: y0 + 0.43 / beds, rx: b.rx + off - 0.004, rz: b.rz + off - 0.004 }]
      for (const c of [0, Math.PI]) k.add(i % 2 && f.tier > 1 ? f.metal : 'masonry', shell(rows, c - 1.32, c + 1.32, 0.013, 12), [0, 0, 0], { tint: i % 2 && f.tier > 1 ? f.steel : [0.86, 0.88, 0.82] })
    }
    skirt(k, f, Math.min(3, 1 + Math.floor(f.tier / 2)), f.wrap)
    shoulders(k, f, 1 + Math.min(3, f.tier), 1.18)
    collar(k, f)
    gem(k, f, 0, 0.36, 0.172, 0.026)
    runes(k, f, 0, 0.1, 0.3, 0.166, 4, 0.034)
  },
  tide(k, f) {
    coat(k, f.wrap)
    lamellar(k, f, 5 + Math.min(3, f.tier), 16, 0.04, 0.47, f.metal, f.tier > 1 ? [f.steel[0] * 0.78, f.steel[1] * 0.98, f.steel[2] * 1.05] : f.steel)
    skirt(k, f, Math.min(3, 1 + Math.floor(f.tier / 2)), f.accent)
    if (f.tier >= 2) shoulders(k, f, Math.min(3, f.tier), 1)
    collar(k, f)
    trim(k, f, bar([[-0.15, 0.44, 0.115], [-0.06, 0.37, 0.158], [0, 0.35, 0.166], [0.06, 0.37, 0.158], [0.15, 0.44, 0.115]], 0.009, 16, 5))
    gem(k, f, 0, 0.35, 0.172, 0.024)
    if (f.runes) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.add('glow', bar([[s * 0.04, 0.27 - i * 0.07, 0.164], [s * 0.075, 0.285 - i * 0.07, 0.158], [s * 0.11, 0.27 - i * 0.07, 0.142]], 0.004, 8, 4))
  },
  flame(k, f) {
    coat(k, f.wrap)
    breast(k, f, 0.7 + 0.1 * f.tier)
    // the harness: straps crossed over the breast, a ring where they meet
    for (const s of [-1, 1]) k.add('leather', bar([[s * 0.165, 0.46, 0.09], [s * 0.09, 0.36, 0.157], [0, 0.26, 0.165], [-s * 0.1, 0.14, 0.143], [-s * 0.16, 0.05, 0.075]], 0.012, 18, 5), [0, 0, 0], { tint: [0.5, 0.36, 0.3] })
    trim(k, f, ring(0.036, 0.009, 18, 6), [0, 0.26, 0.172])
    if (f.tier >= 3) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) trim(k, f, bar([[s * 0.05, 0.31 + i * 0.03, 0.158], [s * 0.09, 0.35 + i * 0.03, 0.15], [s * 0.1, 0.41 + i * 0.015, 0.136]], 0.005, 8, 4))
    skirt(k, f, Math.min(3, 1 + Math.floor(f.tier / 2)), f.wrap)
    if (f.tier >= 2) shoulders(k, f, Math.min(4, f.tier), 1.05)
    collar(k, f)
    gem(k, f, 0, 0.26, 0.172, 0.022)
    if (f.runes) for (const s of [-1, 1]) k.add('glow', bar([[s * 0.03, 0.1, 0.143], [s * 0.05, 0.15, 0.15], [s * 0.03, 0.2, 0.158]], 0.0045, 10, 4))
  },
  gale(k, f) {
    coat(k, f.wrap)
    // a quilted mantle over light steel, long at the back
    if (f.tier >= 2) breast(k, f, 0.55 + 0.1 * f.tier)
    const mantle = [{ y: 0.24, rx: 0.285, rz: 0.2 }, { y: 0.36, rx: 0.262, rz: 0.182 }, { y: 0.45, rx: 0.205, rz: 0.142 }, { y: 0.52, rx: 0.125, rz: 0.096 }]
    k.add('leather', shell(mantle, 0.42, Math.PI * 2 - 0.42, 0.014, 26), [0, 0, 0], { tint: f.accent })
    k.add('leather', shell([{ y: -0.42, rx: 0.3, rz: 0.235 }, { y: -0.1, rx: 0.275, rz: 0.2 }, { y: 0.26, rx: 0.276, rz: 0.19 }], Math.PI - 1.05, Math.PI + 1.05, 0.009, 14), [0, 0, 0], { tint: f.wrap })
    for (let i = 0; i < 9; i++) {
      const a = 0.6 + (i / 8) * (Math.PI * 2 - 1.2)
      k.add('leather', bar(mantle.map((m) => [Math.sin(a) * (m.rx + 0.015), m.y, Math.cos(a) * (m.rz + 0.015)] as const), 0.0035, 6, 4), [0, 0, 0], { tint: [0.9, 0.95, 1] })
    }
    skirt(k, f, Math.floor(f.tier / 2), f.wrap)
    collar(k, f)
    for (const s of [-1, 1]) trim(k, f, turned([[0.001, 0.012], [0.026, 0.008], [0.03, 0]], 14), placed(s * 0.072, 0.47, 0.12, Math.PI / 2 - 0.3))
    trim(k, f, bar([[-0.072, 0.47, 0.128], [0, 0.44, 0.146], [0.072, 0.47, 0.128]], 0.0055, 10, 5))
    gem(k, f, 0, 0.35, 0.16, 0.024)
    if (f.runes) for (let i = 0; i < 8; i++) { const a = 0.62 + (i / 7) * (Math.PI * 2 - 1.24); k.add('glow', block(0.05, 0.007, 0.004, 0.001), placed(Math.sin(a) * 0.302, 0.27, Math.cos(a) * 0.216, -0.1, a)) }
  },
}

/** The ranks' armour: honest work, the same cut for all, in each faction's stuff. */
const ARMY_ARMOR: Readonly<Record<FactionId, Build>> = {
  stone(k, f) {
    coat(k, f.wrap)
    lamellar(k, f, 3 + f.tier, 11, 0.04, 0.36)
    skirt(k, f, 1, f.wrap)
    shoulders(k, f, 1 + Math.floor(f.tier / 2), 1.24)
    if (f.tier >= 3) collar(k, f)
    if (f.runes) runes(k, f, 0, 0.12, 0.32, 0.166, 3)
  },
  tide(k, f) {
    coat(k, f.accent)
    lamellar(k, f, 4 + f.tier, 13, 0.03, 0.42)
    skirt(k, f, 1 + Math.floor(f.tier / 3), f.wrap)
    if (f.tier >= 3) shoulders(k, f, Math.floor(f.tier / 2), 0.96)
    if (f.tier >= 2) collar(k, f)
    if (f.runes) runes(k, f, 0, 0.12, 0.32, 0.166, 3)
  },
  flame(k, f) {
    coat(k, f.wrap)
    for (let i = 0; i < 2 + Math.min(3, f.tier); i++) {
      const y = 0.05 + i * 0.075
      const r = chestAt(y)
      metal(k, f, shell([{ y: y - 0.03, rx: r.rx + 0.02, rz: r.rz + 0.02 }, { y: y + 0.045, rx: r.rx + 0.012, rz: r.rz + 0.012 }], -Math.PI, Math.PI, 0.006, 20))
      trim(k, f, lump(1, 0.01, 0), [0, y, r.rz + 0.028])
    }
    skirt(k, f, 1, f.wrap)
    if (f.tier >= 2) shoulders(k, f, 1 + Math.floor(f.tier / 3), 1)
    if (f.tier >= 3) collar(k, f)
    if (f.runes) runes(k, f, 0, 0.36, 0.46, 0.13, 2)
  },
  gale(k, f) {
    coat(k, f.accent)
    // small pockets of still air, stitched
    for (let i = 0; i < 5; i++) for (let p = 0; p < 12; p++) {
      const y = 0.06 + i * 0.085
      const a = ((p + (i % 2) * 0.5) / 12) * Math.PI * 2
      const r = chestAt(y)
      k.add('leather', block(0.086, 0.088, 0.024, 0.024), placed(Math.sin(a) * (r.rx + 0.006), y, Math.cos(a) * (r.rz + 0.006), 0, Math.atan2(Math.sin(a) / r.rx, Math.cos(a) / r.rz), 0.785 * 0.02), { tint: f.wrap })
    }
    skirt(k, f, Math.floor(f.tier / 2), f.accent)
    if (f.tier >= 2) shoulders(k, f, 1 + Math.floor(f.tier / 4), 0.92)
    if (f.tier >= 3) collar(k, f)
    if (f.runes) runes(k, f, 0, 0.12, 0.3, 0.17, 3)
  },
}

/** A pair on their post, each round a forearm that narrows to the wrist. */
const bracers = (f: FactionId): Build => (k, n) => {
  for (const s of [-1, 1]) k.at(placed(s * 0.09, 0.02, 0, 0, s * 0.35, 0), () => {
    const arm = [{ y: 0, rx: 0.036, rz: 0.03 }, { y: 0.1, rx: 0.045, rz: 0.039 }, { y: 0.22, rx: 0.054, rz: 0.048 }]
    k.add('leather', shell(arm, -Math.PI, Math.PI, 0.005, 16), [0, 0, 0], { tint: n.wrap })
    const plates = f === 'gale' ? 2 : 3
    for (let i = 0; i < plates; i++) {
      const y = 0.02 + (i * 0.19) / plates
      const w = 0.6 + n.tier * 0.12
      metal(k, n, shell([{ y, rx: 0.045 + y * 0.09, rz: 0.04 + y * 0.09 }, { y: y + 0.2 / plates, rx: 0.044 + (y + 0.06) * 0.09, rz: 0.039 + (y + 0.06) * 0.09 }], -w, w, 0.005, 8))
    }
    for (const y of [0.012, 0.205]) trim(k, n, turned([[0.036 + y * 0.09, 0], [0.047 + y * 0.09, 0.003], [0.047 + y * 0.09, 0.013], [0.036 + y * 0.09, 0.016]], 14), [0, y, 0])
    if (f === 'stone') for (let i = 0; i < 3; i++) k.add('masonry', block(0.022, 0.03, 0.026, 0.007), [-0.026 + i * 0.026, -0.012, 0.03])
    gem(k, n, 0, 0.12, 0.062, 0.013)
    runes(k, n, 0, 0.03, 0.09, 0.057, 2, 0.02)
  })
}

const GADGETS: Readonly<Record<'gadget-strike' | 'gadget-ward' | 'gadget-field', Readonly<Record<FactionId, Build>>>> = {
  'gadget-strike': {
    stone(k, f) {
      metal(k, f, turned([[0.001, 0], [0.014, 0.05], [0.026, 0.17], [0.03, 0.2]], 6))
      trim(k, f, turned([[0.03, 0.2], [0.05, 0.21], [0.056, 0.235], [0.05, 0.262], [0.001, 0.27]], 8))
      trim(k, f, ring(0.045, 0.008), [0, 0.3, 0])
      for (let i = 0; i < f.tier - 1; i++) trim(k, f, ring(0.016 + i * 0.004, 0.004, 12, 4), placed(0, 0.07 + i * 0.03, 0, Math.PI / 2))
      gem(k, f, 0, 0.236, 0.056, 0.014)
      runes(k, f, 0, 0.1, 0.18, 0.027, 2, 0.022)
    },
    tide(k, f) {
      metal(k, f, turned([[0.001, 0], [0.05, 0.004], [0.078, 0.05], [0.074, 0.11], [0.036, 0.165], [0.022, 0.2], [0.03, 0.215]], 18))
      trim(k, f, turned([[0.03, 0.21], [0.034, 0.225], [0.024, 0.26], [0.001, 0.268]], 12))
      for (const y of [0.05, 0.11]) trim(k, f, ring(0.078 - (y - 0.05) * 0.06, 0.006, 22, 5), placed(0, y, 0, Math.PI / 2))
      k.add('leather', bar([[-0.03, 0.2, 0], [-0.1, 0.24, 0], [0, 0.34, 0], [0.1, 0.24, 0], [0.03, 0.2, 0]], 0.0055, 18, 5), [0, 0, 0], { tint: f.accent })
      gem(k, f, 0, 0.08, 0.08, 0.018)
      if (f.runes) for (let i = 0; i < 6; i++) k.add('glow', block(0.005, 0.03, 0.004, 0.001), placed(Math.sin(i * 1.047 + 0.52) * 0.079, 0.08, Math.cos(i * 1.047 + 0.52) * 0.079, 0, i * 1.047 + 0.52))
    },
    flame(k, f) {
      metal(k, f, turned([[0.02, 0], [0.056, 0.018], [0.076, 0.06], [0.076, 0.09], [0.056, 0.132], [0.02, 0.15]], 16))
      trim(k, f, turned([[0.074, 0.062], [0.084, 0.066], [0.084, 0.084], [0.074, 0.088]], 18))
      for (let i = 0; i < 4; i++) trim(k, f, bar([[0.02, 0.004, 0], [0.066, 0.034, 0], [0.083, 0.075, 0], [0.066, 0.116, 0], [0.02, 0.15, 0]], 0.0055, 12, 5), placed(0, 0, 0, 0, i * Math.PI / 2))
      k.add('leather', bar([[0, 0.15, 0], [0.012, 0.185, 0], [-0.012, 0.22, 0.01], [0.02, 0.25, 0]], 0.0055, 10, 5), [0, 0, 0], { tint: [1.6, 1.5, 1.2] })
      gem(k, f, 0, 0.075, 0.086, 0.016)
      if (f.runes) for (let i = 0; i < 4; i++) k.add('glow', block(0.035, 0.007, 0.004, 0.001), placed(Math.sin(i * 1.571 + 0.785) * 0.085, 0.075, Math.cos(i * 1.571 + 0.785) * 0.085, 0, i * 1.571 + 0.785))
    },
    gale(k, f) {
      k.at(placed(0, 0.13, 0, 0, 0, 0.35), () => {
        for (const [x, l] of [[-0.024, 0.2], [0, 0.24], [0.024, 0.18]]) metal(k, f, pole(0.0135, l, 12), [x, 0, 0])
        for (const y of [-0.05, 0.05]) trim(k, f, block(0.082, 0.016, 0.034, 0.005), [0, y, 0])
        trim(k, f, ring(0.014, 0.004, 12, 5), [0.055, 0.05, 0])
        gem(k, f, 0, 0.05, 0.018, 0.011)
        runes(k, f, 0, -0.03, 0.035, 0.0142, 2, 0.018)
      })
      k.add('leather', bar([[0.04, 0.2, 0], [0.1, 0.14, 0.02], [0.08, 0.04, 0.05], [0, 0.008, 0.07], [-0.09, 0.008, 0.04]], 0.0045, 16, 5), [0, 0, 0], { tint: f.accent })
      metal(k, f, turned([[0.045, 0], [0.04, 0.008], [0.01, 0.014], [0.007, 0.05]], 14))
    },
  },
  'gadget-ward': {
    stone(k, f) {
      k.add('masonry', block(0.12, 0.13, 0.06, 0.016), [0, 0.085, 0], { tint: [0.9, 0.94, 0.86] })
      for (const s of [-1, 1]) k.add('masonry', block(0.04, 0.12, 0.055, 0.012), placed(s * 0.066, 0.092, 0, 0, 0, -s * 0.22), { tint: [0.78, 0.82, 0.74] })
      trim(k, f, block(0.15, 0.018, 0.068, 0.005), [0, 0.02, 0])
      trim(k, f, ring(0.022, 0.006), [0, 0.17, 0])
      k.add(f.trimOn, bar([[0, 0.19, 0], [0.07, 0.24, 0], [0, 0.29, 0], [-0.07, 0.24, 0]], 0.0045, 20, 4, true), [0, 0, 0], { tint: f.trim })
      for (let i = 0; i < f.tier - 1; i++) trim(k, f, block(0.07, 0.006, 0.066, 0.002), [0, 0.05 + i * 0.02, 0])
      gem(k, f, 0, 0.12, 0.034, 0.016)
      runes(k, f, 0, 0.035, 0.095, 0.0345, 2, 0.022)
    },
    tide(k, f) {
      trim(k, f, turned([[0.001, -0.017], [0.06, -0.013], [0.074, 0], [0.06, 0.013], [0.001, 0.017]], 24), placed(0, 0.095, 0, Math.PI / 2 - 0.12))
      metal(k, f, turned([[0.001, 0.022], [0.04, 0.019], [0.05, 0.012]], 20), placed(0, 0.095, 0, Math.PI / 2 - 0.12))
      metal(k, f, block(0.1, 0.02, 0.07, 0.007), [0, 0.012, -0.004])
      k.add(f.trimOn, bar([[0, 0.165, 0], [0.09, 0.21, -0.01], [0.05, 0.29, -0.02], [-0.05, 0.29, -0.02], [-0.09, 0.21, -0.01]], 0.0045, 24, 4, true), [0, 0, 0], { tint: f.trim })
      for (let i = 0; i < f.tier; i++) trim(k, f, lump(2, 0.009, 0), [Math.cos(i * 1.257 + 1.57) * 0.063, 0.095 + Math.sin(i * 1.257 + 1.57) * 0.063, 0.016])
      gem(k, f, 0, 0.095, 0.026, 0.02)
      if (f.runes) k.add('glow', ring(0.036, 0.003, 22, 4), placed(0, 0.095, 0.0245, -0.12))
    },
    flame(k, f) {
      // a coal from home in its cage: it glows at every tier
      trim(k, f, turned([[0.045, 0], [0.06, 0.006], [0.06, 0.02], [0.04, 0.03]], 14))
      trim(k, f, turned([[0.05, 0.16], [0.03, 0.185], [0.001, 0.195]], 14))
      const bars = 3 + f.tier
      for (let i = 0; i < bars; i++) metal(k, f, bar([[0.045, 0.02, 0], [0.066, 0.08, 0], [0.062, 0.12, 0], [0.045, 0.165, 0]], 0.0055, 10, 5), placed(0, 0, 0, 0, (i / bars) * Math.PI * 2))
      k.add('glow', lump(5, 0.022 + f.tier * 0.003), [0, 0.085, 0])
      trim(k, f, ring(0.022, 0.0055), [0, 0.215, 0])
      gem(k, f, 0, 0.013, 0.06, 0.01)
      if (f.runes) k.add('glow', ring(0.047, 0.003, 20, 4), placed(0, 0.163, 0, Math.PI / 2))
    },
    gale(k, f) {
      metal(k, f, turned([[0.08, 0.05], [0.078, 0.062], [0.058, 0.09], [0.05, 0.15], [0.036, 0.185], [0.001, 0.195]], 20))
      metal(k, f, turned([[0.07, 0.054], [0.05, 0.09], [0.001, 0.15]], 16))
      trim(k, f, ring(0.079, 0.0055, 26, 5), placed(0, 0.055, 0, Math.PI / 2))
      if (f.tier >= 2) trim(k, f, ring(0.052, 0.004, 22, 5), placed(0, 0.13, 0, Math.PI / 2))
      trim(k, f, ring(0.02, 0.0055), [0, 0.215, 0])
      metal(k, f, pole(0.0045, 0.12, 6), [0, 0.1, 0])
      trim(k, f, lump(1, 0.016), [0, 0.035, 0])
      // it hangs from a small arch
      k.add('timber', bar([[-0.12, 0, 0], [-0.12, 0.17, 0], [-0.06, 0.245, 0], [0.06, 0.245, 0], [0.12, 0.17, 0], [0.12, 0, 0]], 0.0095, 24, 7))
      gem(k, f, 0, 0.1, 0.058, 0.013)
      if (f.runes) for (let i = 0; i < 5; i++) k.add('glow', block(0.005, 0.024, 0.004, 0.001), placed(Math.sin(i * 1.257 + 0.63) * 0.057, 0.105, Math.cos(i * 1.257 + 0.63) * 0.057, 0, i * 1.257 + 0.63))
    },
  },
  'gadget-field': {
    stone(k, f) {
      k.add('masonry', turned([[0.001, 0], [0.05, 0.01], [0.075, 0.06], [0.066, 0.12], [0.03, 0.175], [0.001, 0.19]], 14), [0, 0, 0], { tint: [0.8, 0.86, 0.74] })
      for (let i = 0; i < 2 + f.tier; i++) {
        const a = (i / (2 + f.tier)) * Math.PI * 2
        metal(k, f, bar([[0.045, 0.004, 0], [0.081, 0.06, 0], [0.071, 0.13, 0], [0.036, 0.18, 0]], 0.006, 12, 5), placed(0, 0, 0, 0, a))
      }
      trim(k, f, turned([[0.035, 0.168], [0.044, 0.178], [0.03, 0.2], [0.001, 0.207]], 10))
      gem(k, f, 0, 0.075, 0.078, 0.017)
      if (f.runes) k.add('glow', ring(0.074, 0.0035, 24, 4), placed(0, 0.045, 0, Math.PI / 2))
    },
    tide(k, f) {
      trim(k, f, turned([[0.05, 0], [0.066, 0.008], [0.066, 0.024], [0.05, 0.034]], 8))
      k.add('glow', turned([[0.001, 0.045], [0.026, 0.05], [0.03, 0.1], [0.018, 0.14], [0.001, 0.15]], 12))
      for (let i = 0; i < 8; i += f.tier > 2 ? 1 : 2) metal(k, f, pole(0.005, 0.14, 6), [Math.cos((i / 8) * Math.PI * 2 + 0.39) * 0.055, 0.1, Math.sin((i / 8) * Math.PI * 2 + 0.39) * 0.055])
      trim(k, f, turned([[0.074, 0.165], [0.07, 0.178], [0.03, 0.205], [0.012, 0.225], [0.001, 0.23]], 8))
      trim(k, f, bar([[-0.05, 0.19, 0], [-0.045, 0.27, 0], [0.045, 0.27, 0], [0.05, 0.19, 0]], 0.005, 16, 5))
      gem(k, f, 0, 0.018, 0.066, 0.011)
      if (f.runes) k.add('glow', ring(0.074, 0.003, 24, 4), placed(0, 0.166, 0, Math.PI / 2))
    },
    flame(k, f) {
      k.at(placed(0, 0.075, 0, 0, 0.5, 0), () => {
        for (const y of [-0.035, 0.05]) k.add('timber', block(0.2, 0.016, 0.13, 0.007), placed(-0.01, y, 0, 0, 0, y > 0 ? 0.16 : 0), { tint: [1.2, 0.9, 0.75] })
        for (let i = 0; i < 4; i++) k.add('leather', block(0.16 - (i % 2) * 0.02, 0.018, 0.115 - (i % 2) * 0.018, 0.008), placed(-0.012, -0.018 + i * 0.018, 0, 0, 0, i * 0.04), { tint: f.wrap })
        metal(k, f, pole(0.02, 0.12, 10, 0.009), placed(0.145, -0.018, 0, 0, 0, -Math.PI / 2))
        trim(k, f, block(0.022, 0.045, 0.1, 0.006), [0.092, -0.01, 0])
        for (const s of [-1, 1]) k.add('timber', pole(0.009, 0.09, 8), placed(-0.14, s > 0 ? 0.035 : -0.035, 0, 0, 0, Math.PI / 2 + (s > 0 ? 0.16 : 0)))
        for (let i = 0; i < f.tier * 2; i++) trim(k, f, lump(1, 0.006, 0), [-0.09 + ((i % 5) * 0.16) / 4, 0.05 + 0.022 + ((i % 5) - 2.2) * 0.0064 - 0.006, i < 5 ? 0.05 : -0.05])
        gem(k, f, 0.092, 0.015, 0.05, 0.01)
        if (f.runes) k.add('glow', block(0.09, 0.004, 0.012, 0.001), placed(-0.02, 0.0585, 0, 0, 0, 0.16))
      })
    },
    gale(k, f) {
      // a small war kite on its reel
      k.at(placed(0, 0.18, 0, -0.18, 0, 0.12), () => {
        for (const [x, y, t] of [[0, 0.07, 0], [0, -0.05, 1]] as const) k.add('leather', blade([[-0.13, 0.002], [0, 0.066], [0.13, 0.002]].map(([p, w]) => ({ x: p, y: y, nx: 0, ny: 1, a: w, b: w * (t ? 0.7 : 1), t: 0.004 }))), [x, 0, 0], { tint: t ? f.accent : f.wrap })
        metal(k, f, pole(0.0045, 0.3, 6), [0, 0, 0.007])
        for (const y of [0.07, -0.05]) k.add('timber', pole(0.004, 0.27, 6), placed(0, y, 0.007, 0, 0, Math.PI / 2))
        for (let i = 0; i < f.tier; i++) k.add('leather', block(0.03, 0.012, 0.003, 0.001), placed(0.02 * (i % 2 ? 1 : -1), -0.16 - i * 0.01, 0.01, 0, 0, i), { tint: f.accent })
        gem(k, f, 0, 0.07, 0.012, 0.012)
        if (f.runes) for (const s of [-1, 1]) k.add('glow', block(0.05, 0.005, 0.003, 0.001), placed(s * 0.06, 0.07, 0.0085, 0, 0, s * 0.3))
      })
      trim(k, f, turned([[0.05, 0], [0.05, 0.008], [0.022, 0.012], [0.022, 0.034], [0.05, 0.038], [0.05, 0.046], [0.001, 0.047]], 16))
    },
  },
}

export type GearFamily = 'weapon' | 'armor' | 'gadget'
export const FAMILY: Readonly<Record<SlotId, GearFamily>> = {
  'hero-weapon': 'weapon', 'army-melee': 'weapon', 'army-ranged': 'weapon', 'hero-armor': 'armor', 'army-armor': 'armor',
  'hero-bracers': 'gadget', 'gadget-strike': 'gadget', 'gadget-ward': 'gadget', 'gadget-field': 'gadget',
}

/** Puts a piece into `k`, at the origin of the kit's present frame. Tier 1 to 5. */
export function addGear(k: Kit, faction: FactionId, slot: SlotId, tier: number): void {
  const f = finish(faction, tier)
  const build: Build =
    slot === 'hero-weapon' ? WEAPONS[faction]
      : slot === 'army-melee' ? pair(POLEARMS[faction])
        : slot === 'army-ranged' ? RANGED[faction]
          : slot === 'hero-armor' ? HERO_ARMOR[faction]
            : slot === 'army-armor' ? ARMY_ARMOR[faction]
              : slot === 'hero-bracers' ? bracers(faction)
                : GADGETS[slot][faction]
  build(k, f)
}
