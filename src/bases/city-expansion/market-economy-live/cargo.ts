// What lies on the wagons and on the tailgate: one shape a kind, placed many times.
import { makeRng, type FactionId } from '../../core/index.ts'
import { cargoOf, type CargoKind } from './goods.ts'
import { WAGON } from './route.ts'
import { Workshop, type Parts } from './shapes.ts'
import { CARAVAN_THEMES } from './theme.ts'

/** Half its width, its height, half its depth. */
export const CARGO_SIZE: Readonly<Record<CargoKind, readonly [number, number, number]>> = {
  crate: [0.24, 0.36, 0.2], sack: [0.2, 0.44, 0.17], barrel: [0.18, 0.5, 0.18], jar: [0.15, 0.46, 0.15],
  chest: [0.27, 0.34, 0.18], ingots: [0.23, 0.2, 0.17], bale: [0.26, 0.32, 0.2], flasks: [0.22, 0.32, 0.15],
}

export function cargo(kind: CargoKind, faction: FactionId, seed: number): Parts {
  const t = CARAVAN_THEMES[faction]
  const w = new Workshop(seed)
  const [hw, h, hd] = CARGO_SIZE[kind]
  if (kind === 'crate') {
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
      const y = 0.03 + (i + 0.5) * ((h - 0.06) / 3)
      w.box('wood', t.wood, [hw * 2 - 0.03, 0.09, 0.018], [0, y, s * (hd - 0.016)], { vary: 0.2 })
      w.box('wood', t.wood, [0.018, 0.09, hd * 2 - 0.05], [s * (hw - 0.02), y, 0], { vary: 0.2 })
    }
    for (let i = 0; i < 4; i++) w.box('wood', t.wood, [hw / 2 - 0.006, 0.018, hd * 2], [-hw + (i + 0.5) * (hw / 2), h - 0.012, 0], { vary: 0.2, grain: 'z' })
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      w.box('wood', t.woodDark, [0.04, h - 0.02, 0.04], [x * (hw - 0.03), h / 2 - 0.01, z * (hd - 0.022)])
      w.box('metal', t.metal, [0.055, 0.045, 0.055], [x * (hw - 0.024), 0.03, z * (hd - 0.022)], { edge: 0.004 })
    }
    w.box('wood', t.woodDark, [0.045, 0.46, 0.014], [0, h / 2, hd], { turn: [0, 0, 0.92] })
  } else if (kind === 'sack') {
    const canvas = 0xa8946c
    w.sheet('cloth', 16, 12, (u, k) => {
      const a = -u * Math.PI * 2, y = k * h
      // full below, slumped, gathered under the cord, a ruffed mouth
      const full = k < 0.78 ? Math.sin(Math.min(1, k / 0.2 + 0.35) * Math.PI / 2) * (1 - 0.1 * (k / 0.78) ** 3) : k < 0.86 ? 0.34 : 0.34 + (k - 0.86) * 1.7
      const fold = 1 + (0.025 + (k > 0.55 ? (k - 0.55) * 0.28 : 0)) * Math.sin(u * Math.PI * 2 * 7 + k * 3) + 0.05 * Math.sin(u * Math.PI * 2 * 2 + 1)
      const base = k === 0 ? 0.55 : 1
      return [Math.cos(a) * hw * full * fold * base, y * (1 - 0.04 * Math.cos(a + 1)), Math.sin(a) * hd * full * fold * base + 0.03 * k]
    }, (_, k) => (k > 0.42 && k < 0.52 ? t.clothB : canvas), { closed: true, uv: (u, k) => [u * 1.2, k * 0.5], vary: 0.12 })
    w.tube('ware', 0x6f5a38, Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return [Math.cos(a) * 0.076, h * 0.815, Math.sin(a) * 0.066 + 0.025] as const }), 0.012, 6)
  } else if (kind === 'barrel') {
    const p: [number, number][] = [[0.001, 0.03], [0.13, 0.03], [0.14, 0], [0.152, 0], [0.17, 0.12], [0.18, 0.25], [0.17, 0.38], [0.152, 0.5], [0.14, 0.5], [0.13, 0.47], [0.001, 0.47]]
    w.lathe('wood', t.wood, p, [0, 0, 0], 18)
    for (const [y, r] of [[0.03, 0.157], [0.13, 0.172], [0.34, 0.176], [0.44, 0.161]] as const) w.lathe('metal', t.metal, [[r - 0.006, y - 0.002], [r + 0.003, y], [r + 0.005, y + 0.035], [r - 0.004, y + 0.037]], [0, 0, 0], 18)
    w.lathe('wood', t.woodDark, [[0.001, 0.02], [0.02, 0.018], [0.024, 0]], [0.05, 0.468, 0.03], 8)
  } else if (kind === 'jar') {
    const clay = faction === 'tide' ? 0x8fa6ab : faction === 'gale' ? 0xc2a679 : faction === 'flame' ? 0x8a4a34 : 0x9a7a58
    const p: [number, number][] = [[0.001, 0], [0.08, 0], [0.095, 0.02], [0.14, 0.13], [0.15, 0.22], [0.135, 0.3], [0.09, 0.355], [0.07, 0.38], [0.068, 0.405], [0.085, 0.42], [0.085, 0.432], [0.06, 0.435]]
    w.lathe('ware', clay, p, [0, 0, 0], 18, { vary: 0.16 })
    w.lathe('ware', 0xb89e6a, [[0.074, 0.405], [0.092, 0.425], [0.075, 0.452], [0.03, 0.462], [0.001, 0.462]], [0, 0, 0], 14)
    for (const y of [0.17, 0.24]) w.lathe('ware', t.trim, [[0.1475, y], [0.151, y + 0.004], [0.151, y + 0.012], [0.1475, y + 0.016]], [0, 0, 0], 18)
    for (const s of [-1, 1]) w.tube('ware', clay, arcOf(8, (a) => [s * (0.085 + Math.sin(a) * 0.065), 0.345 + Math.cos(a) * 0.045, 0]), 0.012, 6)
  } else if (kind === 'chest') {
    w.box('wood', t.wood, [hw * 2 - 0.02, 0.21, hd * 2 - 0.02], [0, 0.115, 0], { grain: 'x' })
    w.sheet('wood', 10, 1, (u, k) => { const a = (1 - u) * Math.PI; return [(k - 0.5) * (hw * 2 - 0.01) , 0.222 + Math.sin(a) * 0.115, -Math.cos(a) * (hd - 0.004)] }, () => t.wood, { uv: (u, k) => [u * 0.5, k * 0.5] })
    for (const s of [-1, 1]) w.sheet('wood', 10, 1, (u, k) => { const a = (s > 0 ? 1 - u : u) * Math.PI; return [s * (hw - 0.005), 0.222 + Math.sin(a) * 0.115 * k, -Math.cos(a) * (hd - 0.004) * (0.2 + 0.8 * k)] }, () => t.woodDark, { uv: (u, k) => [u * 0.4, k * 0.2] })
    for (const x of [-0.17, 0.17]) {
      w.tube('metal', t.bright, arcOf(11, (a) => [x, 0.222 + Math.sin(a) * 0.119, Math.cos(a) * hd]), 0.02, 6, { flat: 0.3 })
      for (const z of [-1, 1]) w.box('metal', t.bright, [0.04, 0.2, 0.008], [x, 0.115, z * (hd - 0.007)], { edge: 0.003 })
    }
    w.box('metal', t.metal, [0.07, 0.09, 0.016], [0, 0.205, hd], { edge: 0.006 })
    for (const s of [-1, 1]) w.tube('ware', 0x6f5a38, arcOf(8, (a) => [s * (hw + 0.004 + Math.sin(a) * 0.03), 0.16 - Math.sin(a) * 0.05, Math.cos(a) * 0.06]), 0.009, 5)
  } else if (kind === 'ingots') {
    w.box('wood', t.woodDark, [hw * 2, 0.03, 0.05], [0, 0.015, -0.1])
    w.box('wood', t.woodDark, [hw * 2, 0.03, 0.05], [0, 0.015, 0.1])
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) {
      const at = (i - (3 - row) / 2) * 0.112, y = 0.032 + row * 0.056
      // cast bars: narrower on top
      if (row % 2) bar(w, 0xb3b5b6, [0, y, at * 0.78], 0.36, 0.08, 0.052, true)
      else bar(w, 0xb3b5b6, [at, y, 0], 0.3, 0.095, 0.052, false)
    }
  } else if (kind === 'bale') {
    w.sheet('cloth', 24, 10, (u, k) => {
      const a = -u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = 0.42
      const x = Math.sign(c) * Math.abs(c) ** q, z = Math.sign(s) * Math.abs(s) ** q
      const pinch = 1 - 0.05 * Math.max(Math.exp(-(((x * hw - 0.12) / 0.025) ** 2)), Math.exp(-(((x * hw + 0.12) / 0.025) ** 2)))
      const lid = k === 0 || k === 1 ? 0.02 : k < 0.12 || k > 0.88 ? 0.93 : 1
      const y = (k < 0.12 ? k * 0.4 : k > 0.88 ? 1 - (1 - k) * 0.4 : k) * h
      return [x * hw * lid, 0.004 + y * (0.97 + 0.03 * Math.cos(x * 5)), z * hd * lid * pinch]
    }, (_, k) => (Math.floor(k * 10) % 3 === 1 ? t.clothB : t.clothA), { closed: true, crisp: true, uv: (u, k) => [u * 1.6, k * 0.5], vary: 0.1 })
    for (const x of [-0.12, 0.12]) w.tube('ware', 0x7c6540, [[x, 0.0, hd - 0.02], [x, 0.03, hd], [x, h - 0.03, hd], [x, h + 0.004, hd - 0.03], [x, h + 0.004, 0.03 - hd], [x, h - 0.03, -hd], [x, 0.03, -hd], [x, 0, 0.02 - hd]], 0.01, 6)
  } else {
    // flasks of essence stood in a slatted case
    w.box('wood', t.wood, [hw * 2, 0.02, hd * 2], [0, 0.012, 0], { grain: 'x' })
    for (const s of [-1, 1]) for (const y of [0.05, 0.15]) {
      w.box('wood', t.wood, [hw * 2, 0.055, 0.014], [0, y, s * hd], { vary: 0.16 })
      w.box('wood', t.wood, [0.014, 0.055, hd * 2], [s * hw, y, 0], { vary: 0.16 })
    }
    for (const x of [-1, 1]) for (const z of [-1, 1]) w.box('wood', t.woodDark, [0.03, 0.2, 0.03], [x * (hw - 0.006), 0.1, z * (hd - 0.006)])
    for (let i = 0; i < 6; i++) {
      const x = ((i % 3) - 1) * 0.135, z = i < 3 ? -0.066 : 0.066
      w.lathe('glow', t.glow, [[0.001, 0.024], [0.045, 0.026], [0.054, 0.05], [0.054, 0.13], [0.04, 0.17], [0.018, 0.2], [0.016, 0.245]], [x, 0, z], 10, { vary: 0.14 })
      w.lathe('ware', 0x9b7a4e, [[0.014, 0.235], [0.021, 0.24], [0.021, 0.272], [0.001, 0.278]], [x, 0, z], 8)
      w.lathe('metal', t.bright, [[0.018, 0.2], [0.0225, 0.203], [0.0225, 0.212], [0.018, 0.215]], [x, 0, z], 8)
    }
  }
  return w.build()
}

const arcOf = (n: number, at: (a: number) => readonly [number, number, number]): (readonly [number, number, number])[] =>
  Array.from({ length: n }, (_, i) => at((i / (n - 1)) * Math.PI))

/** A cast bar, narrower on top, each face flat. */
function bar(w: Workshop, hex: number, at: readonly [number, number, number], long: number, wide: number, tall: number, across: boolean): void {
  const P = (x: number, y: number, z: number): readonly [number, number, number] => {
    const k = 1 - 0.26 * y, l = 1 - 0.07 * y
    const px = x * (wide / 2) * k, pz = z * (long / 2) * l
    return across ? [at[0] + pz, at[1] + y * tall, at[2] - px] : [at[0] + px, at[1] + y * tall, at[2] + pz]
  }
  const uv = (u: number, k: number): readonly [number, number] => [u * 0.2 + at[0], k * long + at[1] * 3]
  const face = (f: (u: number, k: number) => readonly [number, number, number]): void => { w.sheet('metal', 1, 1, f, () => hex, { vary: 0.16, uv }) }
  face((u, k) => P(1 - u * 2, 1, 1 - k * 2))
  for (const s of [1, -1]) {
    face((u, k) => P(s, k, s * (1 - u * 2)))
    face((u, k) => P(s * (u * 2 - 1), k, s))
  }
}

export interface CargoPlace { readonly kind: CargoKind; readonly x: number; readonly y: number; readonly z: number; readonly yaw: number }

/** How wagon `i` of a visit is loaded: two rows along the bed, some of it stacked, and a clear end to serve from. */
export function loadOf(visitor: FactionId, seed: number, i: number): CargoPlace[] {
  const rng = makeRng((seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0)
  const kinds = cargoOf(visitor)
  const out: CargoPlace[] = []
  const flat = (k: CargoKind): boolean => k === 'crate' || k === 'chest' || k === 'bale'
  for (const s of [-1, 1]) {
    let z = WAGON.back + 0.18 + rng() * 0.08
    let kind = Math.floor(rng() * kinds.length)
    while (true) {
      const k = kinds[kind++ % kinds.length]
      const [hw, h, hd] = CARGO_SIZE[k]
      if (z + hd * 2 > WAGON.front - 0.42) break
      const x = s * (WAGON.half - hw - 0.05 - rng() * 0.03)
      const at = z + hd
      out.push({ kind: k, x, y: WAGON.floor, z: at, yaw: (rng() - 0.5) * 0.14 + (rng() < 0.5 ? Math.PI : 0) })
      if (flat(k) && rng() < 0.7) {
        const on = kinds.find((n) => n !== k && CARGO_SIZE[n][0] <= hw + 0.02 && CARGO_SIZE[n][2] <= hd + 0.02) ?? k
        if (h + CARGO_SIZE[on][1] < 0.86) out.push({ kind: on, x, y: WAGON.floor + (k === 'chest' ? h - 0.012 : h), z: at, yaw: (rng() - 0.5) * 0.3 })
      }
      z += hd * 2 + 0.03 + rng() * 0.05
    }
  }
  return out
}

/** The samples set out on the lowered tailgate: metres behind the hinge, and across. */
export function samplesOf(visitor: FactionId): CargoPlace[] {
  const kinds = cargoOf(visitor).filter((k) => CARGO_SIZE[k][1] < 0.4)
  return [-0.36, 0.34].flatMap((x, i) => (kinds.length ? [{ kind: kinds[i % kinds.length], x, y: 0.05, z: -0.24, yaw: Math.PI + (i ? -0.2 : 0.15) }] : []))
}
