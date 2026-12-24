// The 24 props themselves. Metres, y = 0 on the paving, the front at +z. Each is built twice: `near`, and a plain one for far.
import type * as THREE from 'three'
import { MICRO_PROPS, MICRO_PROP_IDS, SPAN_INNER } from './catalog.ts'
import { MeshKit, type Paint, type V3 } from './mesh-kit.ts'
import type { MicroPropId } from './types.ts'

const TAU = Math.PI * 2
const arc = (n: number, f: (t: number) => V3): V3[] => Array.from({ length: n + 1 }, (_, i) => f(i / n))

/** Swings from a point `y` up, `k` metres for every metre below it. */
const swing = (y: number, k = 0.1) => (_x: number, py: number): number => -Math.max(0, y - py) * k

// ---------- Tide: white stone, clear ice, wet timber, blue cloth ----------

const T = {
  stone: { s: 'stone', c: 0xc6d6de, weather: 0.42 } as Paint,
  dark: { s: 'stone', c: 0x7f98a6, weather: 0.38 } as Paint,
  carved: { s: 'carved', c: 0xd3e2e9, fit: true, weather: 0.2 } as Paint,
  ice: { s: 'crystal', c: 0xbfeaff, glow: 0.22, weather: 0.12 } as Paint,
  lit: { s: 'crystal', c: 0x9fe6ff, glow: 1.9 } as Paint,
  wood: { s: 'wood', c: 0xb0937a, weather: 0.3 } as Paint,
  pale: { s: 'wood', c: 0xcdb497, weather: 0.34 } as Paint,
  iron: { s: 'metal', c: 0x7e909c, weather: 0.12 } as Paint,
  rope: { s: 'rope', c: 0xe0c793 } as Paint,
  water: { s: 'water', c: 0x3c5761 } as Paint,
}

function frostLantern(k: MeshKit): void {
  k.turned([[0.32, 0], [0.32, 0.1], [0.27, 0.16], [0.27, 0.22]], 4, T.stone, true)
  k.turned([[0.27, 0.22], [0, 0.22]], 4, T.stone, true)
  k.box(0.36, 0.66, 0.36, T.stone, { y: 0.22, bevel: 0.025, top: 0.86, front: T.carved })
  k.turned([[0.17, 0.88], [0.27, 0.95], [0.27, 1.01], [0.21, 1.01]], 4, T.stone, true)
  k.turned([[0.21, 1.01], [0, 1.01]], 4, T.stone, true)
  // The light: a rough column of ice in a cage of four pillars.
  k.turned([[0.1, 1.01], [0.135, 1.1], [0.125, 1.32], [0.08, 1.42]], 6, T.lit, true)
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2
    k.at(Math.sin(a) * 0.235, 1.01, Math.cos(a) * 0.235, () => k.box(0.055, 0.42, 0.055, T.stone, { bevel: 0.008 }), a)
  }
  k.turned([[0, 1.42], [0.3, 1.42], [0.33, 1.47], [0.22, 1.58], [0.1, 1.68], [0.06, 1.72]], 4, T.stone, true)
  k.turned([[0.055, 1.72], [0.085, 1.78], [0.02, 1.98], [0, 1.98]], 6, T.ice, true)
  if (!k.near) return
  // Icicles off the eaves.
  for (let i = 0; i < 12; i++) {
    const side = Math.floor(i / 3), t = ((i % 3) - 1) * 0.17 + k.between(-0.04, 0.04), l = k.between(0.05, 0.13)
    k.at(0, 0, 0, () => k.at(t, 1.43 - l, 0.3, () => k.turned([[0, 0], [0.014, l]], 4, T.ice)), (side * Math.PI) / 2)
  }
}

function dockRope(k: MeshKit): void {
  // A mooring post with a turn of rope on it, and the rest laid down in a coil.
  k.at(-0.5, 0, 0, () => {
    k.turned([[0.2, 0], [0.2, 0.06], [0.13, 0.1], [0.115, 0.5], [0.18, 0.58], [0.19, 0.66], [0.13, 0.74], [0, 0.75]], k.lod(14, 8), T.iron)
    k.box(0.44, 0.05, 0.07, T.iron, { y: 0.4, bevel: 0.015 })
    if (k.near) k.tube(arc(40, (t) => [Math.sin(t * TAU * 2.5) * 0.15, 0.2 + t * 0.13, Math.cos(t * TAU * 2.5) * 0.15]), 0.03, 6, T.rope)
  })
  const turns = 4, r = 0.034
  k.at(0.3, 0, 0, () => {
    if (!k.near) {
      k.turned([[0.42, 0], [0.42, 0.1], [0.36, 0.22], [0.2, 0.22], [0.2, 0.02]], 12, { ...T.rope, tile: 0.2 })
      return
    }
    for (let layer = 0; layer < 3; layer++) {
      const out = 0.42 - layer * 0.03, wob = k.between(0, TAU)
      // Only the top layer is seen all the way in.
      const n = layer === 2 ? turns : 1.2
      k.tube(arc(Math.round(17 * n), (t) => {
        const a = t * TAU * n, q = out - (t * n * 0.24) / turns
        return [Math.sin(a) * q * (1 + 0.03 * Math.sin(a * 2.3 + wob)), r + layer * r * 1.8 + 0.006 * Math.sin(a * 3 + wob), Math.cos(a) * q]
      }), r, 6, T.rope)
    }
  })
  // The end that runs back to the post.
  k.tube([[-0.38, 0.22, 0.02], [-0.3, 0.06, 0.18], [-0.14, 0.035, 0.32], [0.08, 0.04, 0.4], [0.3, 0.05, 0.42]], r, k.lod(6, 3), T.rope)
}

function iceCistern(k: MeshKit): void {
  k.turned([[0.95, 0], [0.95, 0.1], [0.84, 0.16]], 8, T.dark, true)
  k.turned([[0.84, 0.16], [0.78, 0.16]], 8, T.dark, true)
  k.turned([[0.78, 0.16], [0.78, 0.72]], 8, T.carved, true)
  k.turned([[0.78, 0.72], [0.9, 0.78], [0.9, 0.9], [0.86, 0.93], [0.7, 0.93], [0.66, 0.9], [0.64, 0.8]], 8, T.stone, true)
  // Skinned over with ice, open in the middle, with crystals grown up through it.
  k.turned([[0.65, 0.84], [0.3, 0.86], [0, 0.82]], k.lod(16, 8), { ...T.ice, glow: 0.35 })
  const n = k.lod(9, 4)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + k.between(-0.2, 0.2), r = i === 0 ? 0 : k.between(0.2, 0.46)
    const h = i === 0 ? 0.92 : k.between(0.28, 0.62), w = 0.05 + h * 0.09
    k.at(Math.sin(a) * r, 0.78, Math.cos(a) * r, () => {
      k.turned([[w * 0.8, 0], [w, h * 0.62], [w * 0.25, h], [0, h * 1.01]], 6, { ...T.ice, glow: 0.6 }, true)
    }, a, i === 0 ? 0 : k.between(0.12, 0.42))
  }
  if (!k.near) return
  for (let i = 0; i < 16; i++) {
    const side = Math.floor(i / 2), t = k.between(-0.3, 0.3), l = k.between(0.06, 0.2)
    k.at(0, 0, 0, () => k.at(t, 0.79 - l, 0.87, () => k.turned([[0, 0], [0.018, l]], 4, T.ice)), (side * TAU) / 8)
  }
}

function cobblePuddle(k: MeshKit): void {
  // Still water between cobbles: a dark mirror with the tops of the stones coming through, thickest round the edge.
  const w = [k.between(0, TAU), k.between(0, TAU)]
  const edge = (a: number): number => 0.8 + 0.1 * Math.sin(a * 2 + w[0]) + 0.07 * Math.sin(a * 3 + w[1])
  const n = k.lod(28, 12)
  const at = (a: number, r: number, y: number): V3 => [Math.sin(a) * r * edge(a), y, Math.cos(a) * r * edge(a) * 0.8]
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, b = ((i + 1) / n) * TAU
    k.quad([0, 0.012, 0], at(a, 1, 0.012), at(b, 1, 0.012), [0, 0.012, 0], T.water, [0, 1, 0])
  }
  const stone = (a: number, r: number, size: number, up: number): void => {
    const p = at(a, r, 0.004)
    const wet: Paint = { s: 'stone', c: [0x6f858f, 0x5e737d, 0x82959c][Math.floor(k.rng() * 3)], weather: 0 }
    k.at(p[0], p[1], p[2], () => k.lump(size, up, size * k.between(0.7, 0.95), k.lod(9, 5), wet, 0.12, true), k.between(0, TAU))
  }
  const ring = k.lod(22, 12)
  for (let i = 0; i < ring; i++) stone((i / ring) * TAU + k.between(-0.06, 0.06), k.between(0.96, 1.03), k.between(0.1, 0.135), 0.034)
  for (let i = 0; i < k.lod(13, 5); i++) stone(k.between(0, TAU), Math.sqrt(k.between(0.03, 0.72)), k.between(0.07, 0.11), k.between(0.018, 0.026))
}

function dyedBanner(k: MeshKit): void {
  const cloth: Paint = { s: 'dyed', c: 0x2a72bb, fit: true, sway: (_x, y) => Math.max(0, 3.2 - y) * 0.06 }
  k.turned([[0.24, 0], [0.24, 0.16], [0.18, 0.24], [0.1, 0.26]], 8, T.stone, true)
  k.tube([[0, 0.2, 0], [0, 3.62, 0]], 0.055, k.lod(10, 5), T.pale)
  k.at(0, 3.6, 0, () => k.turned([[0.06, 0], [0.085, 0.03], [0.05, 0.07], [0.07, 0.11], [0, 0.2]], k.lod(10, 5), T.iron))
  // The yard, lashed to the front of the mast.
  k.tube([[-0.68, 3.26, 0.08], [0.68, 3.26, 0.08]], 0.034, k.lod(8, 4), T.pale)
  const len = 2.05
  k.sheet((u, v) => [
    (u - 0.5) * 1.16,
    3.2 - (1 - v) * len - (1 - v) * (0.5 - Math.abs(u - 0.5)) * 0.18,
    0.12 + Math.sin(u * 9 + v * 2) * 0.035 * (1 - v * 0.6) + (1 - v) * 0.05,
  ], k.lod(12, 3), k.lod(14, 4), cloth)
  if (!k.near) return
  for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) k.tube(arc(8, (t) => [x, 3.255 + Math.cos(t * TAU) * 0.055, 0.09 + Math.sin(t * TAU) * 0.048]), 0.009, 4, T.rope, true)
  for (const x of [-1, 1]) {
    k.tube([[x * 0.66, 3.28, 0.08], [0, 3.6, 0.02]], 0.01, 4, T.rope)
    k.at(x * 0.7, 3.26, 0.08, () => k.lump(0.045, 0.045, 0.045, 8, T.iron, 0.02))
  }
  for (let i = 0; i < 3; i++) k.tube(arc(8, (t) => [Math.cos(t * TAU) * 0.066, 3.2 + i * 0.03, 0.03 + Math.sin(t * TAU) * 0.085]), 0.013, 5, T.rope, true)
}

function crate(k: MeshKit, w: number, h: number, d: number, paint: Paint, lid: boolean): void {
  if (!k.near) {
    k.box(w, h, d, paint)
    return
  }
  const t = 0.032
  k.box(w - t * 2, h - 0.02, d - t * 2, paint, { y: 0.01, bevel: 0 })
  const boards = 4
  for (const z of [-1, 1]) for (let i = 0; i < boards; i++) {
    const bh = (h - 0.02) / boards
    k.at(0, 0.01 + i * bh, z * (d / 2 - t * 0.8), () => k.box(w - 0.02, bh - 0.012, t * 0.8, paint, { bevel: 0 }), 0, k.between(-0.012, 0.012))
  }
  for (const x of [-1, 1]) {
    for (let i = 0; i < boards; i++) {
      const bh = (h - 0.02) / boards
      k.at(x * (w / 2 - t * 0.8), 0.01 + i * bh, 0, () => k.box(t * 0.8, bh - 0.012, d - 0.02, paint, { bevel: 0 }))
    }
    // Corner battens with nail heads, and one across.
    for (const z of [-1, 1]) {
      k.at(x * (w / 2 - 0.045), 0, z * (d / 2), () => {
        k.box(0.09, h, 0.024, T.pale, { bevel: 0.006 })
        for (const y of [0.12, 0.88]) k.at(0, h * y, z * 0.012, () => k.box(0.018, 0.018, 0.008, T.iron, { bevel: 0 }))
      })
    }
  }
  for (const z of [-1, 1]) {
    const run = w - 0.18, rise = h - 0.04
    k.at(0, h / 2, z * (d / 2 + 0.001), () => k.at(0, -Math.hypot(run, rise) / 2, 0, () => k.box(0.07, Math.hypot(run, rise), 0.02, T.pale, { bevel: 0.005 })), 0, 0, Math.atan2(run, rise) * z)
  }
  if (lid) for (let i = 0; i < 4; i++) k.at(0, h, ((i + 0.5) / 4 - 0.5) * d, () => k.box(w + 0.03, 0.026, d / 4 - 0.012, T.pale, { bevel: 0 }), k.between(-0.012, 0.012))
}

function woodenCrates(k: MeshKit): void {
  const other = k.rng() < 0.5 ? -1 : 1
  k.at(-0.36 * other, 0, -0.04, () => crate(k, 0.78, 0.7, 0.78, T.wood, true), 0.05)
  k.at(0.44 * other, 0, 0.05, () => crate(k, 0.62, 0.52, 0.66, T.wood, false), -0.1)
  k.at(-0.32 * other, 0.73, -0.06, () => crate(k, 0.52, 0.44, 0.52, T.pale, true), 0.32)
  // The open one is packed with ice and fish.
  k.at(0.44 * other, 0.51, 0.05, () => {
    for (let i = 0; i < k.lod(16, 5); i++) k.at(k.between(-0.21, 0.21), 0.01, k.between(-0.22, 0.22), () => k.lump(0.07, 0.05, 0.06, k.lod(6, 4), T.ice, 0.3), k.between(0, TAU))
    if (!k.near) return
    for (let i = 0; i < 4; i++) {
      k.at(-0.15 + i * 0.1, 0.055, k.between(-0.04, 0.04), () => {
        const skin: Paint = { s: 'metal', c: 0xa7bccb, tile: 0.12 }
        k.tube(arc(8, (t) => [0, Math.sin(t * Math.PI) * 0.01, (t - 0.5) * 0.4]), (t) => 0.004 + Math.sin(Math.pow(t, 0.75) * Math.PI) * 0.036, 6, skin)
        k.sheet((u, v) => [0, (v - 0.5) * 0.09 * u, 0.19 + u * 0.05], 1, 1, skin)
      }, k.between(-0.25, 0.25))
    }
  }, -0.1)
  // A cargo net's line hung over the stack.
  if (k.near) k.tube([[-0.62 * other, 1.2, 0.18], [-0.34 * other, 1.215, 0.19], [-0.07 * other, 1.19, 0.2], [-0.04 * other, 0.95, 0.24], [-0.02 * other, 0.78, 0.3], [-0.05 * other, 0.76, 0.42], [-0.08 * other, 0.5, 0.42]], 0.014, 5, T.rope)
}

// ---------- Stone: moss, granite, black iron, bronze ----------

const S = {
  granite: { s: 'granite', c: 0xaaa99d, weather: 0.5 } as Paint,
  dark: { s: 'granite', c: 0x75766f, weather: 0.55 } as Paint,
  fresh: { s: 'granite', c: 0xc9c5b6, weather: 0.16 } as Paint,
  carved: { s: 'carved', c: 0xb0afa2, fit: true, weather: 0.36 } as Paint,
  iron: { s: 'metal', c: 0x55534f } as Paint,
  bronze: { s: 'metal', c: 0xd29a52, tile: 0.7 } as Paint,
  wood: { s: 'wood', c: 0x94714e, weather: 0.22 } as Paint,
  coal: { s: 'coal', c: 0xffa060, glow: 2.2 } as Paint,
  soil: { s: 'granite', c: 0x4a3a29, weather: 0.3 } as Paint,
  rope: { s: 'rope', c: 0xb79c6c } as Paint,
  moss: { s: 'leaf', c: 0x5d7a30, tile: 0.1 } as Paint,
}

/** Tufts of moss on a ledge. */
function moss(k: MeshKit, n: number, at: () => V3): void {
  if (!k.near) return
  for (let i = 0; i < n; i++) {
    const p = at(), r = k.between(0.025, 0.06)
    k.at(p[0], p[1] - 0.006, p[2], () => k.lump(r, r * 0.45, r * k.between(0.7, 1), 6, S.moss, 0.35, true), k.between(0, TAU))
  }
}

function monolith(k: MeshKit): void {
  k.box(0.62, 0.14, 0.62, S.dark, { bevel: 0.03 })
  k.box(0.46, 0.94, 0.46, S.granite, { y: 0.14, bevel: 0.035, top: 0.8, front: S.carved })
  k.at(0, 1.08, 0, () => {
    k.box(0.44, 0.08, 0.44, S.dark, { bevel: 0.02 })
    k.turned([[0.18, 0.08], [0.19, 0.13], [0.1, 0.26], [0, 0.3]], 4, S.granite, true)
  }, k.between(-0.03, 0.03))
  // An iron band, for tying up beasts.
  k.turned([[0.224, 0.8], [0.224, 0.86]], 4, S.iron, true)
  if (!k.near) return
  k.turned([[0.196, 0.86], [0.224, 0.86]], 4, { ...S.iron }, true)
  k.tube(arc(12, (t) => [Math.sin(t * TAU) * 0.075, 0.76 + Math.cos(t * TAU) * 0.075, 0.245]), 0.012, 6, S.iron, true)
  moss(k, 16, () => {
    const a = k.between(0, 4), s = Math.floor(a), t = (a - s - 0.5) * 0.5
    return s === 0 ? [t, 0.145, 0.27] : s === 1 ? [0.27, 0.145, t] : s === 2 ? [t, 0.145, -0.27] : [-0.27, 0.145, t]
  })
  moss(k, 5, () => [k.between(-0.17, 0.17), 1.165, k.between(0, 1) < 0.5 ? 0.2 : -0.2])
}

function barrow(k: MeshKit): void {
  // Wheel at the front (+z), handles at the back.
  const wheelR = 0.24
  k.at(0, wheelR, 0.72, () => k.at(0, 0, 0, () => {
    k.turned([[wheelR - 0.035, -0.035], [wheelR, -0.035], [wheelR, 0.035], [wheelR - 0.035, 0.035]], k.lod(20, 10), S.iron)
    k.turned([[0, -0.03], [wheelR - 0.02, -0.03]], k.lod(20, 10), S.wood)
    k.turned([[wheelR - 0.02, 0.03], [0, 0.03]], k.lod(20, 10), S.wood)
    k.turned([[0.05, -0.09], [0.05, 0.09]], 8, S.iron)
  }, 0, 0, Math.PI / 2))
  for (const x of [-1, 1]) {
    k.tube([[x * 0.12, 0.25, 0.74], [x * 0.24, 0.38, 0.1], [x * 0.33, 0.52, -0.6], [x * 0.35, 0.58, -0.96]], (t) => (t > 0.9 ? 0.024 : 0.032), k.lod(8, 4), S.wood)
    k.tube([[x * 0.29, 0.44, -0.34], [x * 0.33, 0, -0.4]], 0.028, k.lod(6, 4), S.wood)
  }
  // The tray: boards on a slope, sides leaning out.
  k.at(0, 0.42, 0.06, () => {
    k.box(0.5, 0.035, 0.92, S.wood, { bevel: 0.008 })
    for (const x of [-1, 1]) k.at(x * 0.26, 0.02, 0, () => k.box(0.03, 0.26, 0.94, S.wood, { bevel: 0.008 }), 0, 0, -x * 0.32)
    k.at(0, 0.02, 0.46, () => k.box(0.56, 0.24, 0.03, S.wood, { bevel: 0.008 }), 0, 0.35)
    k.at(0, 0.02, -0.44, () => k.box(0.56, 0.2, 0.03, S.wood, { bevel: 0.008 }), 0, -0.2)
    // Its load: rubble, and one squared block with the mason's marks.
    for (let i = 0; i < k.lod(13, 5); i++) {
      const r = k.between(0.07, 0.13)
      k.at(k.between(-0.17, 0.17), k.between(0.16, 0.3), k.between(-0.34, 0.36), () => k.lump(r, r * 0.8, r * 0.9, k.lod(7, 5), { ...S.fresh, c: k.rng() < 0.5 ? 0xbcb8a8 : 0x908f84 }, 0.34), k.between(0, TAU))
    }
    k.at(0.03, 0.33, -0.12, () => k.box(0.3, 0.17, 0.22, S.fresh, { bevel: 0.012 }), 0.5, 0.1)
  }, 0, -0.13)
  if (!k.near) return
  k.at(0.02, 0.8, 0.3, () => {
    // A mallet left on top.
    k.at(0, 0, 0, () => k.turned([[0.055, 0], [0.065, 0.03], [0.065, 0.14], [0.055, 0.17]], 10, S.wood), 0.6, Math.PI / 2)
    k.tube([[0.02, 0.02, 0.08], [-0.14, 0.05, 0.3]], 0.014, 6, S.wood)
  })
}

function graniteStack(k: MeshKit): void {
  const block = (x: number, y: number, z: number, w: number, h: number, d: number, turn: number, paint = S.granite): void => {
    k.at(x, y, z, () => {
      k.box(w, h, d, paint, { bevel: 0.022 })
      if (!k.near) return
      // Holes along the edge, where the wedges went in.
      const n = Math.floor(w / 0.16)
      for (let i = 0; i < n; i++) k.at((i + 0.5 - n / 2) * 0.16, h - 0.06, d / 2 + 0.001, () => k.box(0.022, 0.07, 0.006, { ...S.dark, c: 0x34342f, weather: 0 }, { bevel: 0 }))
    }, turn)
  }
  // Timber under the lowest course, to get the slings through.
  for (const x of [-0.52, 0.5]) k.at(x, 0, 0, () => k.box(0.13, 0.1, 1.12, S.wood, { bevel: 0.012 }), k.between(-0.05, 0.05))
  block(-0.44, 0.1, -0.02, 0.84, 0.36, 0.98, k.between(-0.02, 0.02))
  block(0.45, 0.1, 0, 0.82, 0.34, 0.92, k.between(-0.03, 0.03), S.fresh)
  block(-0.25, 0.46, 0, 1.02, 0.34, 0.84, k.between(-0.05, 0.05), S.fresh)
  block(0.52, 0.44, -0.08, 0.44, 0.3, 0.72, k.between(-0.08, 0.08), S.dark)
  block(-0.2, 0.8, -0.04, 0.72, 0.3, 0.62, k.between(-0.18, 0.18))
  if (!k.near) return
  // The sling still round the top one, and a wedge and chips on the ground.
  k.tube([[0.02, 0.98, 0.5], [0.02, 1.115, 0.34], [0.02, 1.12, -0.3], [0.02, 0.98, -0.42]], 0.02, 6, S.rope)
  for (let i = 0; i < 9; i++) k.at(k.between(-0.8, 0.8), 0, k.between(0.5, 0.56), () => k.lump(0.045, 0.03, 0.035, 5, S.fresh, 0.4, true), k.between(0, TAU))
  moss(k, 14, () => [k.between(-0.82, -0.05), 0.465, k.between(0, 1) < 0.5 ? 0.45 : -0.46])
}

function coals(k: MeshKit, r: number, y: number, paint: Paint, n: number): void {
  k.turned([[r, y - 0.03], [r * 0.5, y + 0.02], [0, y + 0.04]], k.lod(14, 8), paint)
  for (let i = 0; i < n; i++) {
    const a = k.between(0, TAU), q = Math.sqrt(k.rng()) * r * 0.85, s = k.between(0.05, 0.09) * (r / 0.4 + 0.4)
    k.at(Math.sin(a) * q, y + 0.03 + (1 - q / r) * 0.06, Math.cos(a) * q, () => k.lump(s, s * 0.75, s * 0.85, k.lod(7, 5), i % 3 ? paint : { ...paint, glow: (paint.glow ?? 1) * 0.35 }, 0.35), a)
  }
}

function ironBrazier(k: MeshKit): void {
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU
    const at = (r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r]
    k.tube([at(0.42, 0.02), at(0.36, 0.05), at(0.24, 0.3), at(0.17, 0.6), at(0.24, 0.86), at(0.37, 1.06), at(0.41, 1.2), at(0.36, 1.26)], 0.024, k.lod(8, 4), S.iron)
    if (k.near) k.at(Math.sin(a) * 0.41, 0, Math.cos(a) * 0.41, () => k.lump(0.045, 0.045, 0.045, 7, S.iron, 0.05, true))
  }
  k.tube(arc(k.lod(18, 9), (t) => [Math.sin(t * TAU) * 0.19, 0.5, Math.cos(t * TAU) * 0.19]), 0.016, k.lod(6, 3), S.iron, true)
  // The basket: a bowl, bars and two hoops.
  k.turned([[0.06, 0.78], [0.24, 0.84], [0.32, 0.95]], k.lod(18, 9), S.iron)
  k.turned([[0.3, 0.95], [0.2, 0.86], [0, 0.82]], k.lod(18, 9), S.iron)
  for (const [y, r] of [[0.98, 0.33], [1.18, 0.385]]) k.turned([[r - 0.012, y], [r + 0.012, y], [r + 0.012, y + 0.045], [r - 0.012, y + 0.045], [r - 0.012, y]], k.lod(20, 10), S.iron)
  if (k.near) for (let i = 0; i < 15; i++) {
    const a = ((i + 0.5) / 15) * TAU
    k.tube([[Math.sin(a) * 0.325, 0.93, Math.cos(a) * 0.325], [Math.sin(a) * 0.385, 1.23, Math.cos(a) * 0.385], [Math.sin(a) * 0.4, 1.3, Math.cos(a) * 0.4]], (t) => (t > 0.99 ? 0.003 : 0.011), 4, S.iron)
  }
  coals(k, 0.34, 1.08, S.coal, k.lod(16, 5))
}

function plant(k: MeshKit, h: number, kind: number): void {
  const green = [0x5f8a3c, 0x7a9a48, 0x49713a][kind]
  const paint: Paint = { s: 'leaf', c: green, fit: true, sway: (_x, y) => Math.max(0, y - 0.6) * 0.05 }
  const n = k.near ? 13 : 5
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU * 2.4 + k.between(-0.3, 0.3), out = k.between(0.35, 1) * h * 0.62, up = h * k.between(0.55, 1), w = h * (k.near ? 0.12 : 0.2)
    const s = Math.sin(a), c = Math.cos(a)
    k.sheet((u, v) => {
      const q = (u - 0.5) * 2 * w * Math.sin(Math.PI * Math.min(1, v * 0.86 + 0.14))
      return [s * out * v * v + c * q, up * Math.sin(v * 1.9) / Math.sin(1.57), c * out * v * v - s * q]
    }, 1, k.lod(3, 1), paint)
  }
  if (!k.near || kind === 2) return
  // A few small flowers.
  for (let i = 0; i < 4; i++) {
    const a = k.between(0, TAU), r = k.between(0.05, 0.4) * h
    k.at(Math.sin(a) * r, h * k.between(0.8, 1.02), Math.cos(a) * r, () => k.lump(0.022, 0.018, 0.022, 6, { s: 'leaf', c: kind ? 0xf0e6c8 : 0xd9b04a }, 0.2))
  }
}

function planter(k: MeshKit): void {
  // Two steps of stone boxes, the back one higher.
  const trough = (w: number, h: number, d: number): void => {
    const t = 0.09
    for (const z of [-1, 1]) k.at(0, 0, z * (d / 2 - t / 2), () => k.box(w, h, t, S.granite, { bevel: 0.016 }))
    for (const x of [-1, 1]) k.at(x * (w / 2 - t / 2), 0, 0, () => k.box(t, h, d - t * 2, S.granite, { bevel: 0.01 }))
    k.at(0, h - 0.1, 0, () => k.box(w - t * 2, 0.05, d - t * 2, S.soil, { bevel: 0 }))
  }
  k.at(0, 0, -0.26, () => trough(2.2, 0.74, 0.62))
  k.at(0, 0, 0.32, () => trough(2.28, 0.4, 0.56))
  if (k.near) for (let i = 0; i < 4; i++) k.at(-0.84 + i * 0.56, 0.43, 0.061, () => k.quad([-0.14, 0, 0], [0.14, 0, 0], [0.14, 0.28, 0], [-0.14, 0.28, 0], S.carved, [0, 0, 1]))
  const n = k.lod(6, 4)
  for (let i = 0; i < n; i++) {
    const x = -0.88 + (i / (n - 1)) * 1.76
    k.at(x + k.between(-0.05, 0.05), 0.66, -0.26, () => plant(k, k.between(0.42, 0.58), Math.floor(k.rng() * 3)))
    k.at(x * 0.96 + k.between(-0.05, 0.05), 0.32, 0.32, () => plant(k, k.between(0.26, 0.38), Math.floor(k.rng() * 3)))
  }
  moss(k, 12, () => [k.between(-1.1, 1.1), 0.405, 0.555])
}

function bronzeBell(k: MeshKit): void {
  for (const x of [-1, 1]) {
    k.at(x * 0.78, 0, 0, () => {
      k.box(0.32, 0.18, 0.8, S.granite, { bevel: 0.03 })
      k.box(0.17, 1.95, 0.17, S.wood, { y: 0.18, bevel: 0.018 })
      if (k.near) for (const z of [-1, 1]) k.tube([[0, 0.72, z * 0.07], [0, 0.2, z * 0.31]], 0.04, 6, S.wood)
    })
  }
  k.at(0, 2.02, 0, () => k.box(2.08, 0.17, 0.2, S.wood, { bevel: 0.018 }))
  // A little roof over it, turned up at the ends.
  for (const z of [-1, 1]) {
    k.sheet((u, v) => {
      const x = (u - 0.5) * 2.16
      return [x, 2.24 + v * 0.27 + Math.pow(Math.abs(u - 0.5) * 2, 3) * 0.07 * (1 - v * 0.4), z * (0.48 - v * 0.47)]
    }, k.lod(12, 4), k.lod(3, 1), { s: 'wood', c: 0x5b5247, weather: 0.52, tile: 0.4 })
  }
  k.tube([[-1.06, 2.52, 0], [-0.5, 2.5, 0], [0.5, 2.5, 0], [1.06, 2.52, 0]], 0.045, k.lod(8, 4), S.wood)
  const hang: Paint = { ...S.bronze, sway: swing(2.02, 0.02) }
  k.at(0, 0.92, 0, () => {
    const seg = k.lod(26, 12)
    k.turned([[0.3, 0.03], [0.375, 0], [0.4, 0.03], [0.39, 0.07], [0.335, 0.2], [0.3, 0.42], [0.275, 0.62], [0.2, 0.75], [0.07, 0.81], [0, 0.82]], seg, hang)
    k.turned([[0, 0.7], [0.18, 0.66], [0.25, 0.5], [0.28, 0.25], [0.3, 0.03]].reverse() as [number, number][], seg, { ...hang, c: 0x5c4426 })
    if (!k.near) return
    for (const [y, r] of [[0.24, 0.327], [0.29, 0.32], [0.58, 0.284]]) k.tube(arc(24, (t) => [Math.sin(t * TAU) * r, y, Math.cos(t * TAU) * r]), 0.011, 5, hang, true)
    for (let j = 0; j < 2; j++) for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU, r = 0.31 - j * 0.014
      k.at(Math.sin(a) * r, 0.42 + j * 0.08, Math.cos(a) * r, () => k.lump(0.018, 0.018, 0.018, 5, hang, 0))
    }
    k.tube(arc(8, (t) => [Math.cos(t * Math.PI) * 0.07, 0.8 + Math.sin(t * Math.PI) * 0.12, 0]), 0.022, 6, hang)
  })
  k.chain([0, 2.04, 0], [0, 1.82, 0], 0, 0.05, S.iron)
  if (!k.near) return
  // The striking beam, on two ropes.
  k.tube([[0.48, 1.24, 0], [0.7, 1.24, 0]], 0.045, 8, { ...S.wood })
  k.tube([[0.6, 2.02, 0], [0.6, 1.27, 0]], 0.012, 5, S.rope)
}

// ---------- Flame: basalt, volcanic glass, black iron, crimson silk ----------

const F = {
  basalt: { s: 'basalt', c: 0x6b6464, weather: 0.38 } as Paint,
  carved: { s: 'carved', c: 0x77706f, fit: true, weather: 0.2 } as Paint,
  glass: { s: 'crystal', c: 0x26212b } as Paint,
  iron: { s: 'metal', c: 0x4a4546, weather: 0.1 } as Paint,
  steel: { s: 'metal', c: 0x9a9290 } as Paint,
  gilt: { s: 'metal', c: 0xc98a3c } as Paint,
  coal: { s: 'coal', c: 0xff8a48, glow: 3 } as Paint,
  seam: { s: 'coal', c: 0xff7434, glow: 2.4 } as Paint,
  wood: { s: 'wood', c: 0x4d3c36 } as Paint,
}

function obsidianChain(k: MeshKit): void {
  for (const x of [-1, 1]) {
    k.at(x * 1.15, 0, 0, () => {
      k.turned([[0.19, 0], [0.19, 0.09], [0.14, 0.14]], 6, F.basalt, true)
      k.turned([[0.14, 0.14], [0.11, 0.14]], 6, F.basalt, true)
      // Broken glass, not turned: every flat side stands a little differently.
      k.at(0, 0.14, 0, () => k.turned([[0.115, 0], [0.13, 0.42], [0.1, 0.72], [0.045, 0.92], [0, 0.96]], 5, F.glass, true), k.between(0, TAU), k.between(-0.03, 0.03))
      k.turned([[0.142, 0.66], [0.152, 0.68], [0.152, 0.75], [0.142, 0.77]], k.lod(12, 6), F.iron)
      k.turned([[0.1, 0.77], [0.142, 0.77]], k.lod(12, 6), F.iron)
      if (k.near) k.tube(arc(10, (t) => [-x * 0.185 + Math.sin(t * TAU) * 0.045, 0.7 + Math.cos(t * TAU) * 0.045, 0]), 0.012, 5, F.iron, true)
    })
  }
  k.chain([-0.94, 0.68, 0], [0.94, 0.68, 0], 0.3, 0.075, F.iron)
}

function cauldron(k: MeshKit): void {
  const seg = k.lod(24, 11)
  k.turned([[0.12, 0.2], [0.32, 0.26], [0.47, 0.44], [0.5, 0.62], [0.45, 0.78], [0.42, 0.84], [0.5, 0.9], [0.5, 0.95], [0.43, 0.95], [0.4, 0.86]], seg, F.iron)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5, s = Math.sin(a), c = Math.cos(a)
    // Clawed feet.
    k.tube([[s * 0.36, 0.36, c * 0.36], [s * 0.47, 0.24, c * 0.47], [s * 0.42, 0.1, c * 0.42], [s * 0.49, 0.025, c * 0.49]], (t) => 0.05 - t * 0.022, k.lod(8, 4), F.iron)
  }
  coals(k, 0.4, 0.9, F.coal, k.lod(20, 6))
  if (!k.near) return
  k.turned([[0.505, 0.56], [0.52, 0.58], [0.52, 0.64], [0.503, 0.66]], seg, F.iron)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU
    k.at(Math.sin(a) * 0.52, 0.61, Math.cos(a) * 0.52, () => k.lump(0.022, 0.022, 0.022, 6, F.gilt, 0))
  }
  for (const x of [-1, 1]) {
    k.tube(arc(14, (t) => [x * (0.535 + 0.008), 0.68 + Math.cos(t * TAU) * 0.085 - 0.06, Math.sin(t * TAU) * 0.085]), 0.013, 6, F.iron, true)
  }
  // Slots low in the bowl where the fire shows.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.15
    k.at(0, 0, 0, () => k.at(0, 0.37, 0.418, () => k.quad([-0.045, -0.04, -0.03], [0.045, -0.04, -0.03], [0.02, 0.05, 0.047], [-0.02, 0.05, 0.047], F.seam), 0), a)
  }
}

function obelisk(k: MeshKit): void {
  k.box(1.08, 0.16, 1.08, F.basalt, { bevel: 0.03 })
  k.box(0.86, 0.14, 0.86, F.basalt, { y: 0.16, bevel: 0.025 })
  k.box(0.62, 0.62, 0.62, F.basalt, { y: 0.3, bevel: 0.03, front: F.carved })
  k.box(0.72, 0.09, 0.72, F.basalt, { y: 0.92, bevel: 0.02 })
  k.at(0, 1.01, 0, () => {
    k.box(0.5, 1.82, 0.5, F.basalt, { bevel: 0.03, top: 0.64 })
    // Seams where the fire inside has cracked it, on all four sides.
    for (let side = 0; side < 4; side++) k.at(0, 0, 0, () => {
      let x = k.between(-0.05, 0.05), y = 0.12
      for (let i = 0; i < k.lod(7, 3); i++) {
        const y1 = y + k.between(0.16, 0.26) * k.lod(1, 2), x1 = Math.max(-0.1, Math.min(0.1, x + k.between(-0.1, 0.1)))
        if (y1 > 1.7) break
        const z = (h: number): number => 0.252 - (h / 1.82) * 0.09 + 0.002, w = k.between(0.008, 0.017)
        k.quad([x - w, y, z(y)], [x + w, y, z(y)], [x1 + w * 0.7, y1, z(y1)], [x1 - w * 0.7, y1, z(y1)], F.seam)
        x = x1; y = y1
      }
    }, (side * Math.PI) / 2)
    k.at(0, 1.82, 0, () => k.turned([[0.16, 0], [0.175, 0.04], [0, 0.42]], 4, F.glass, true))
  })
  for (const y of [1.25, 2.5]) k.at(0, y, 0, () => {
    const r = 0.258 - ((y - 1.01) / 1.82) * 0.09
    k.turned([[r - 0.01, 0], [r + 0.012, 0.01], [r + 0.01, 0.07], [r - 0.012, 0.08]], 4, F.iron, true)
  })
}

function weaponRack(k: MeshKit): void {
  for (const x of [-1, 1]) {
    k.at(x * 0.86, 0, 0, () => {
      k.box(0.1, 0.09, 0.78, F.wood, { bevel: 0.014 })
      k.at(0, 0.07, 0, () => k.box(0.085, 1.42, 0.085, F.wood, { bevel: 0.012 }))
      k.at(0, 1.49, 0, () => k.turned([[0.06, 0], [0.065, 0.03], [0, 0.15]], 4, F.iron, true))
      if (k.near) k.tube([[0, 0.5, 0.03], [0, 0.08, 0.32]], 0.03, 6, F.wood)
    })
  }
  for (const [y, z] of [[0.36, 0.05], [1.22, -0.02]]) {
    k.at(0, y, z, () => k.box(1.84, 0.075, 0.12, F.wood, { bevel: 0.012 }))
    if (k.near) for (const x of [-0.72, 0, 0.72]) k.at(x, y - 0.004, z, () => k.box(0.05, 0.083, 0.13, F.iron, { bevel: 0.006 }))
  }
  // Leaning on the rails: spears, swords, an axe. Each stands on the foot board.
  k.at(0, 0.05, 0.2, () => k.box(1.7, 0.05, 0.12, F.wood, { bevel: 0.01 }))
  const n = k.lod(6, 4)
  for (let i = 0; i < n; i++) {
    const x = -0.66 + (i / (n - 1)) * 1.32, kind = k.near ? [0, 1, 2, 1, 3, 0][i] : i % 2
    k.at(x, 0.1, 0.2, () => {
      if (kind === 0) {
        k.tube([[0, 0, 0], [0, 1.55, 0]], 0.017, k.lod(7, 4), F.wood)
        k.turned([[0.024, 1.5], [0.024, 1.6]], 6, F.gilt)
        k.at(0, 1.6, 0, () => { k.turned([[0.012, 0], [0.045, 0.1], [0, 0.36]], 4, F.steel, true) })
      } else if (kind === 1) {
        k.box(0.062, 0.86, 0.014, F.steel, { bevel: 0.006, top: 0.96 })
        k.at(0, 0.86, 0, () => k.box(0.24, 0.035, 0.045, F.gilt, { bevel: 0.01 }))
        k.tube([[0, 0.89, 0], [0, 1.09, 0]], 0.019, 6, { s: 'cloth', c: 0x6a1518, tile: 0.1 })
        k.at(0, 1.11, 0, () => k.lump(0.032, 0.032, 0.032, 7, F.gilt, 0.02))
      } else if (kind === 2) {
        k.tube([[0, 0, 0], [0, 1.4, 0]], 0.02, 7, F.wood)
        for (const s of [-1, 1]) k.sheet((u, v) => [s * (0.02 + u * 0.19), 1.16 + (v - 0.5) * (0.1 + u * u * 0.32), 0.012 * (1 - u)], 5, 4, F.steel)
        k.turned([[0.03, 1.08], [0.032, 1.24]], 8, F.iron)
      } else {
        // A mace.
        k.tube([[0, 0, 0], [0, 1.02, 0]], 0.02, 7, F.wood)
        k.at(0, 1.1, 0, () => {
          k.lump(0.07, 0.08, 0.07, 9, F.iron, 0.03)
          for (let j = 0; j < 6; j++) k.at(0, 0, 0, () => k.at(0, 0, 0.06, () => k.turned([[0.022, 0], [0, 0.07]], 4, F.steel), 0, Math.PI / 2), (j / 6) * TAU)
        })
      }
    }, 0, -0.17, k.between(-0.03, 0.03))
  }
}

function silkPennant(k: MeshKit): void {
  k.turned([[0.27, 0], [0.27, 0.12], [0.2, 0.2], [0.17, 0.42], [0.08, 0.46]], 6, F.basalt, true)
  k.tube([[0, 0.4, 0], [0, 4.02, 0]], 0.042, k.lod(10, 5), F.iron)
  k.at(0, 4, 0, () => {
    k.turned([[0.05, 0], [0.075, 0.03], [0.03, 0.08]], k.lod(10, 5), F.gilt)
    k.turned([[0.012, 0.06], [0.05, 0.14], [0, 0.3]], 4, F.gilt, true)
  })
  // Two swallowtails flying to +x, the lower one shorter.
  for (const [top, len, h, c] of [[3.88, 1.55, 0.72, 0xb01822], [3.08, 1.1, 0.5, 0x7d1018]] as const) {
    const silk: Paint = { s: 'cloth', c, sway: (x) => Math.max(0, x) * 0.12 }
    for (const half of [0, 1]) {
      k.sheet((u, v) => {
        // Each half runs out to its own point; between them is the notch.
        const w = h * (1 - u * 0.42), along = 0.045 + u * (len * (half ? v : 1 - v) + len * 0.68 * (half ? 1 - v : v))
        const y = top - h / 2 + (half ? v / 2 : v / 2 - 0.5) * w
        return [along, y - u * u * 0.1, Math.sin(u * 7 + y * 2) * 0.1 * u]
      }, k.lod(12, 4), k.lod(4, 1), silk)
    }
    if (!k.near) continue
    k.tube(arc(12, (t) => [0.045 + t * len, top - t * h * 0.21 - t * t * 0.1, Math.sin(t * 7 + (top - t * h * 0.21) * 2) * 0.1 * t]), 0.01, 4, { ...F.gilt, s: 'cloth', sway: silk.sway })
    for (const y of [top - 0.02, top - h + 0.02]) k.turned([[0.05, y - 0.02], [0.056, y - 0.015], [0.056, y + 0.015], [0.05, y + 0.02]], 8, F.gilt)
  }
}

function ironGrate(k: MeshKit): void {
  const w = 1.5, d = 1
  // The glow below, a stone kerb round it, bars over it.
  k.quad([-w / 2 + 0.08, 0.004, d / 2 - 0.08], [w / 2 - 0.08, 0.004, d / 2 - 0.08], [w / 2 - 0.08, 0.004, -d / 2 + 0.08], [-w / 2 + 0.08, 0.004, -d / 2 + 0.08], { ...F.coal, glow: 1.5, tile: 0.55 }, [0, 1, 0])
  for (const z of [-1, 1]) k.at(0, 0, z * (d / 2 - 0.05), () => k.box(w, 0.032, 0.11, F.basalt, { bevel: 0.01 }))
  for (const x of [-1, 1]) k.at(x * (w / 2 - 0.055), 0, 0, () => k.box(0.11, 0.032, d - 0.21, F.basalt, { bevel: 0.01 }))
  const bars = k.lod(13, 7)
  for (let i = 0; i < bars; i++) k.at(-w / 2 + 0.15 + (i / (bars - 1)) * (w - 0.3), 0.006, 0, () => k.box(k.lod(0.036, 0.06), 0.026, d - 0.2, F.iron, { bevel: 0.007 }))
  for (const z of [-0.18, 0.18]) k.at(0, 0.01, z, () => k.box(w - 0.22, 0.027, 0.045, F.iron, { bevel: 0.007 }))
  if (!k.near) return
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.at(x * (w / 2 - 0.055), 0.03, z * (d / 2 - 0.055), () => k.lump(0.022, 0.01, 0.022, 7, F.iron, 0, true))
}

// ---------- Gale: limestone, cedar, brass, thin silk ----------

const G = {
  lime: { s: 'stone', c: 0xe6dfcd, weather: 0.26 } as Paint,
  sand: { s: 'stone', c: 0xd9bd92, weather: 0.24 } as Paint,
  carved: { s: 'carved', c: 0xdfc79f, fit: true, weather: 0.1 } as Paint,
  limeCut: { s: 'carved', c: 0xece6d6, fit: true, weather: 0.1 } as Paint,
  cedar: { s: 'wood', c: 0xb08a66, weather: 0.12 } as Paint,
  brass: { s: 'metal', c: 0xe6bb62, tile: 0.8 } as Paint,
  rope: { s: 'rope', c: 0xe6d9ba } as Paint,
  lit: { s: 'crystal', c: 0xffd48a, glow: 1.8 } as Paint,
}
const RIBBONS = [0xf1ead6, 0x8fb7c9, 0xd9a441, 0xc4684e, 0x9fae7c]

function balustrade(k: MeshKit): void {
  k.box(2.5, 0.14, 0.4, G.lime, { bevel: 0.02 })
  k.at(0, 0.86, 0, () => k.box(2.42, 0.1, 0.32, G.lime, { bevel: 0.028 }))
  for (const x of [-1, 1]) k.at(x * 1.13, 0.1, 0, () => {
    k.box(0.32, 0.86, 0.34, G.lime, { bevel: 0.02, front: G.limeCut })
    k.at(0, 0.86, 0, () => k.box(0.36, 0.06, 0.4, G.lime, { bevel: 0.018 }))
    k.at(0, 0.92, 0, () => k.lump(0.1, 0.12, 0.1, k.lod(12, 6), G.lime, 0.02, true))
  })
  const n = 7
  for (let i = 0; i < n; i++) k.at(-0.81 + (i / (n - 1)) * 1.62, 0.14, 0, () => {
    k.turned(k.near
      ? [[0.085, 0], [0.085, 0.05], [0.05, 0.08], [0.075, 0.2], [0.085, 0.29], [0.06, 0.42], [0.04, 0.54], [0.055, 0.6], [0.04, 0.63], [0.08, 0.68], [0.08, 0.72]]
      : [[0.07, 0], [0.085, 0.28], [0.045, 0.55], [0.08, 0.72]], k.lod(10, 5), G.lime)
  })
}

function chimeArch(k: MeshKit): void {
  const half = SPAN_INNER / 2 + 0.2
  for (const x of [-1, 1]) {
    k.at(x * half, 0, 0, () => {
      k.box(0.36, 0.34, 0.56, G.lime, { bevel: 0.03 })
      k.at(0, 0.34, 0, () => k.box(0.2, 3.1, 0.24, G.cedar, { bevel: 0.02, top: 0.9 }), 0, 0, x * 0.012)
      if (k.near) k.turned([[0.14, 0.34], [0.15, 0.36], [0.15, 0.46], [0.13, 0.48]], 4, G.brass, true)
    })
    // A brace up to the beam, well above anybody's head.
    k.tube([[x * (half - 0.1), 2.55, 0], [x * (half - 0.35), 2.92, 0], [x * (half - 0.75), 3.12, 0]], 0.05, k.lod(7, 4), G.cedar)
  }
  // The lower beam is straight, the upper one bows up and past the posts.
  k.at(0, 3.08, 0, () => k.box(SPAN_INNER + 0.9, 0.16, 0.14, G.cedar, { bevel: 0.018 }))
  const n = k.lod(14, 6)
  const top = (t: number): V3 => { const x = (t - 0.5) * 6.6; return [x, 3.42 + 0.03 * x * x * 0.9 - 0.02, 0] }
  for (let i = 0; i < n; i++) {
    const a = top(i / n), b = top((i + 1) / n)
    const q = (p: V3, y: number, z: number): V3 => [p[0], p[1] + y, z]
    k.quad(q(a, 0.13, 0.19), q(a, 0.13, -0.19), q(b, 0.13, -0.19), q(b, 0.13, 0.19), G.cedar, [0, 1, 0])
    k.quad(q(a, 0, -0.15), q(a, 0, 0.15), q(b, 0, 0.15), q(b, 0, -0.15), G.cedar, [0, -1, 0])
    k.quad(q(a, 0, 0.15), q(a, 0.13, 0.19), q(b, 0.13, 0.19), q(b, 0, 0.15), G.cedar, [0, -0.29, 0.957])
    k.quad(q(a, 0, -0.15), q(a, 0.13, -0.19), q(b, 0.13, -0.19), q(b, 0, -0.15), G.cedar, [0, -0.29, -0.957])
  }
  for (const t of [0, 1]) {
    const e = top(t), y0 = e[1], s = t ? 1 : -1
    k.quad([e[0], y0, -0.15 * s], [e[0], y0, 0.15 * s], [e[0], y0 + 0.13, 0.19 * s], [e[0], y0 + 0.13, -0.19 * s], G.cedar, [s, 0, 0])
  }
  k.at(0, 3.2, 0.0, () => k.box(0.42, 0.24, 0.1, G.cedar, { bevel: 0.012 }))
  if (k.near) for (const z of [-1, 1]) k.quad([-0.1 * z, 3.225, z * 0.052], [0.1 * z, 3.225, z * 0.052], [0.1 * z, 3.415, z * 0.052], [-0.1 * z, 3.415, z * 0.052], { ...G.limeCut, c: 0xe6bb62 }, [0, 0, z])
  // Chimes: brass tubes of many lengths on cords, none hanging below 2.35 m.
  const chimes = k.lod(17, 7)
  for (let i = 0; i < chimes; i++) {
    const t = i / (chimes - 1), x = (t - 0.5) * 3.5
    const len = 0.2 + 0.22 * Math.abs(Math.sin(t * Math.PI * 2.5)), y = 3.0 - 0.06 * (i % 3)
    const hung = { sway: swing(3.1, 0.13) }
    if (k.near) k.tube([[x, 3.09, 0], [x, y, 0]], 0.004, 3, { ...G.rope, ...hung })
    k.tube([[x, y, 0], [x, y - len, 0]], 0.019, k.lod(7, 3), { ...G.brass, ...hung })
    if (k.near && i % 4 === 2) k.sheet((u, v) => [x + (u - 0.5) * 0.06, y - len - 0.13 + v * 0.13, 0.01], 1, 1, { s: 'cloth', c: RIBBONS[i % 5], ...hung })
  }
}

function ribbonPole(k: MeshKit): void {
  k.turned([[0.31, 0], [0.31, 0.1], [0.24, 0.16], [0.22, 0.34], [0.12, 0.38]], 8, G.lime, true)
  k.tube([[0, 0.34, 0], [0, 3.72, 0]], (t) => 0.06 - t * 0.02, k.lod(10, 5), G.cedar)
  k.at(0, 3.7, 0, () => {
    k.turned([[0.05, 0], [0.09, 0.03], [0.09, 0.05], [0.03, 0.08]], k.lod(12, 6), G.brass)
    k.lump(0.02, 0.02, 0.02, 4, G.brass)
    k.tube(arc(k.lod(16, 8), (t) => [Math.sin(t * TAU) * 0.075, 0.17 + Math.cos(t * TAU) * 0.075, 0]), 0.014, k.lod(6, 3), G.brass, true)
  })
  // Long ribbons flying from under the top, all above head height.
  const n = k.lod(11, 5)
  for (let i = 0; i < n; i++) {
    const a = 0.75 + k.between(-0.75, 0.75), len = k.between(0.75, 1.2), y0 = 3.62 - (i / n) * 0.62, drop = k.between(0.05, 0.4), w = k.between(0.05, 0.085), ph = k.between(0, TAU)
    const s = Math.cos(a - 0.75), c = Math.sin(a - 0.75)
    k.sheet((u, v) => {
      const r = 0.045 + v * len
      return [s * r, y0 + (u - 0.5) * w * 2 - drop * v * v + Math.sin(v * 8 + ph) * 0.05 * v, c * r * 0.62 + Math.sin(v * 6 + ph) * 0.06 * v]
    }, 1, k.lod(9, 3), { s: 'cloth', c: RIBBONS[i % 5], sway: (x, _y, z) => Math.hypot(x, z) * 0.14 })
  }
  if (!k.near) return
  // Prayers tied round the pole, their ends hanging.
  for (let i = 0; i < 12; i++) {
    const y = 0.72 + i * 0.13, a = i * 2.4
    const c = RIBBONS[(i * 2 + 1) % 5]
    k.turned([[0.062, y - 0.028], [0.07, y], [0.06, y + 0.028]], 8, { s: 'cloth', c })
    k.at(0, 0, 0, () => k.sheet((u, v) => [(u - 0.5) * 0.042 + 0.01, y - 0.22 + v * 0.22, 0.072 + (1 - v) * 0.045], 1, 2, { s: 'cloth', c, sway: (_x, py) => Math.max(0, y - py) * 0.12 }), a)
  }
}

function sandstoneBench(k: MeshKit): void {
  k.at(0, 0.42, 0, () => k.box(1.92, 0.13, 0.6, G.sand, { bevel: 0.03 }))
  for (const x of [-1, 1]) k.at(x * 0.66, 0, 0, () => {
    k.box(0.36, 0.09, 0.54, G.sand, { bevel: 0.02 })
    k.at(0, 0.09, 0, () => k.box(0.27, 0.33, 0.44, G.sand, { bevel: 0.02, front: G.carved }))
  })
  // A carved rail between the legs.
  k.at(0, 0.2, 0, () => k.box(1.06, 0.22, 0.12, G.sand, { bevel: 0.01 }))
  if (!k.near) return
  for (const z of [-1, 1]) for (let i = 0; i < 5; i++) {
    const x = -0.42 + i * 0.21
    k.quad([x - 0.095 * z, 0.215, z * 0.0615], [x + 0.095 * z, 0.215, z * 0.0615], [x + 0.095 * z, 0.405, z * 0.0615], [x - 0.095 * z, 0.405, z * 0.0615], G.carved, [0, 0, z])
  }
  // Someone's folded cloth.
  k.at(0.6, 0.55, 0.02, () => {
    k.box(0.36, 0.035, 0.34, { s: 'cloth', c: 0x8fb7c9 }, { bevel: 0.014 })
    k.at(0.01, 0.034, 0, () => k.box(0.33, 0.03, 0.3, { s: 'cloth', c: 0xe9dfc4 }, { bevel: 0.013 }), 0.08)
  }, 0.12)
}

function brassLantern(k: MeshKit): void {
  k.at(-0.36, 0, 0, () => {
    k.turned([[0.24, 0], [0.24, 0.1], [0.17, 0.17], [0.15, 0.34], [0.07, 0.38]], 8, G.lime, true)
    k.tube([[0, 0.34, 0], [0, 2.45, 0]], 0.04, k.lod(10, 5), G.cedar)
    k.turned([[0.045, 2.36], [0.056, 2.38], [0.056, 2.46], [0.03, 2.5]], k.lod(10, 5), G.brass)
    // The crook.
    k.tube(arc(k.lod(16, 7), (t) => {
      const a = Math.PI * (1 - t * 1.12)
      return [0.32 + Math.cos(a) * 0.32, 2.48 + Math.sin(a) * 0.34, 0]
    }), (t) => 0.026 - t * 0.01, k.lod(8, 4), G.brass)
    if (k.near) k.tube(arc(14, (t) => { const a = t * TAU * 1.1; return [0.13 + Math.cos(a) * 0.09 * (1 - t * 0.6), 2.52 + Math.sin(a) * 0.09 * (1 - t * 0.6), 0] }), 0.009, 5, G.brass)
  })
  const x = 0.28, hung = { sway: swing(2.4, 0.09) }
  const brass: Paint = { ...G.brass, ...hung }
  k.at(x, 1.72, 0, () => {
    const seg = 6
    k.turned([[0, -0.03], [0.09, 0], [0.145, 0.03], [0.145, 0.06], [0.11, 0.07]], seg, brass, true)
    k.turned([[0.1, 0.06], [0.112, 0.2], [0.1, 0.36]], seg, { ...G.lit, ...hung }, true)
    k.turned([[0.11, 0.36], [0.17, 0.37], [0.165, 0.4], [0.09, 0.48], [0.04, 0.52], [0.05, 0.55], [0, 0.58]], seg, brass, true)
    if (k.near) {
      for (let i = 0; i < seg; i++) {
        const a = ((i + 0.5) / seg) * TAU, r = 0.133
        k.tube([[Math.sin(a) * r, 0.05, Math.cos(a) * r], [Math.sin(a) * (r + 0.012), 0.2, Math.cos(a) * (r + 0.012)], [Math.sin(a) * r, 0.37, Math.cos(a) * r]], 0.008, 5, brass)
      }
      k.tube([[0, -0.03, 0], [0, -0.1, 0]], 0.006, 4, { ...G.rope, ...hung })
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; k.tube([[0, -0.1, 0], [Math.sin(a) * 0.02, -0.24, Math.cos(a) * 0.02]], 0.006, 3, { s: 'cloth', c: 0xc4684e, ...hung }) }
    }
  })
  k.tube([[x - 0.03, 2.38, 0], [x, 2.29, 0]], 0.006, 4, { ...G.brass, ...hung })
}

function silkSail(k: MeshKit): void {
  const posts: readonly V3[] = [[-2, 3.3, -1.6], [2, 2.95, -1.6], [0, 3.15, 1.7]]
  for (const [x, h, z] of posts) {
    k.at(x, 0, z, () => {
      k.turned([[0.16, 0], [0.16, 0.1], [0.1, 0.16]], 8, G.lime, true)
      k.tube([[0, 0.1, 0], [0, h + 0.12, 0]], (t) => 0.052 - t * 0.012, k.lod(9, 5), G.cedar)
      k.at(0, h + 0.1, 0, () => k.turned([[0.045, 0], [0.065, 0.03], [0, 0.16]], k.lod(8, 5), G.brass))
      if (k.near) for (let i = 0; i < 3; i++) k.tube(arc(8, (t) => [Math.sin(t * TAU) * 0.05, h - 0.03 + i * 0.022, Math.cos(t * TAU) * 0.05]), 0.011, 4, G.rope, true)
    })
  }
  const mid: V3 = [0, 3.1, -0.5]
  // Pulled tight between the three, its edges cut in and its middle hanging a little.
  const corner = (i: number): V3 => { const p = posts[i]; return [p[0] + (mid[0] - p[0]) * 0.1, p[1] + (mid[1] - p[1]) * 0.1, p[2] + (mid[2] - p[2]) * 0.1] }
  const A = corner(0), B = corner(1), C = corner(2)
  const free = (x: number, _y: number, z: number): number => {
    const d = Math.min(...[A, B, C].map((p) => Math.hypot(x - p[0], z - p[2])))
    return Math.min(1, d / 1.4) * 0.085
  }
  k.sheet((u, v) => {
    // u goes across from A's side to B's, v from their edge to C.
    const a = (1 - u) * (1 - v), b = u * (1 - v), c = v
    // How much it is drawn in: most at the middle of an edge.
    const e = 1 - 0.23 * Math.pow(1 - 4 * Math.min(a * b, b * c, c * a), 6) * 4 * Math.max(a * b, b * c, c * a)
    const x = a * A[0] + b * B[0] + c * C[0], y = a * A[1] + b * B[1] + c * C[1], z = a * A[2] + b * B[2] + c * C[2]
    const sag = 27 * a * b * c * 0.34 + 0.12 * (1 - e)
    return [mid[0] + (x - mid[0]) * e, y - sag, mid[2] + (z - mid[2]) * e]
  }, k.lod(14, 5), k.lod(14, 5), { s: 'cloth', c: 0xe9e2cf, sway: free })
  if (!k.near) return
  for (const [i, p] of [A, B, C].entries()) k.tube([[posts[i][0], posts[i][1], posts[i][2]], p], 0.011, 5, G.rope)
  // Pennons along the ropes.
  for (let j = 0; j < 3; j++) {
    const a = posts[j], b = posts[(j + 1) % 3]
    const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.5 * t * (1 - t) + 0.1, a[2] + (b[2] - a[2]) * t]
    k.tube(arc(12, at), 0.007, 4, G.rope)
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / l, uz = (b[2] - a[2]) / l
    for (let i = 1; i < 9; i++) {
      const p = at(i / 9)
      k.sheet((u, v) => [p[0] + ux * (u - 0.5) * 0.16 * v, p[1] - 0.2 * (1 - v), p[2] + uz * (u - 0.5) * 0.16 * v], 1, 2, { s: 'cloth', c: RIBBONS[(i + j) % 5], sway: (_x, y) => Math.max(0, p[1] - y) * 0.25 })
    }
  }
}

const BUILD: Readonly<Record<MicroPropId, (k: MeshKit) => void>> = {
  'frost-lantern': frostLantern, 'dock-rope': dockRope, 'ice-cistern': iceCistern, 'cobble-puddle': cobblePuddle, 'dyed-banner': dyedBanner, 'wooden-crates': woodenCrates,
  'monolith-bollard': monolith, 'quarry-barrow': barrow, 'granite-stack': graniteStack, 'iron-brazier': ironBrazier, 'terraced-planter': planter, 'bronze-bell': bronzeBell,
  'obsidian-chain': obsidianChain, 'ember-cauldron': cauldron, 'basalt-obelisk': obelisk, 'weapon-rack': weaponRack, 'silk-pennant': silkPennant, 'iron-grate': ironGrate,
  'limestone-balustrade': balustrade, 'chime-arch': chimeArch, 'ribbon-pole': ribbonPole, 'sandstone-bench': sandstoneBench, 'brass-lantern': brassLantern, 'silk-sail': silkSail,
}

/** One prop's geometry. The same prop, variant and level always come out the same. */
export function microGeometry(prop: MicroPropId, variant: number, near: boolean): THREE.BufferGeometry {
  const k = new MeshKit(MICRO_PROPS[prop].faction, MICRO_PROP_IDS.indexOf(prop) * 101 + variant * 13 + 7, near)
  BUILD[prop](k)
  return k.geometry()
}
