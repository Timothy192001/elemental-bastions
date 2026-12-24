// The four crowns, each drawn on the starter base's War Gate: opening 10 m wide, arch springing at 3.78 m and topping
// out at 6.72, fighting deck at 10.5. `index.ts` fits them to any other gate. The wall's face is z = 0 and the parapet
// stands out to z = 0.5, so whatever rises past y = 9.3 has its front well clear of that.
//
// `low` draws what stands beside or round the opening. The yard side leaves it out, for the doors swing there, their
// tops at 6.94 m: nothing on that side hangs lower than `YARD_FOOT`.
import type { FactionId } from '../../core/index.ts'
import type { Rng } from '../../core/index.ts'
import { mix, type Carver, type Finish, type SlotId, type V2, type V3 } from './carving.ts'
import { carveEmblem, carveReliefPanel, PANEL } from './factionReliefMeshes.ts'

/** The gate the crowns are drawn on. */
export const DRAWN = { half: 5, spring: 3.78, crown: 6.72, deck: 10.5 } as const

/** The piers either side, metres from the middle of the gate: what a walker can bump into. */
export const PIER = { inner: 5.02, outer: 6.52, depth: 1.36, height: DRAWN.spring } as const

/** On the yard's side everything stays above this, clear of the doors. */
export const YARD_FOOT = 7.02

export interface Work {
  c: Carver
  rnd: Rng
  outer: boolean
  /** Runs its drawing only on the outer face. */
  low: (draw: () => void) => void
}

const RISE = DRAWN.crown - DRAWN.spring

/** A point on the arch, `g` metres outside its edge; t runs from 0 on the right over the top to pi. */
export const onArch = (t: number, g: number): V2 => [Math.cos(t) * (DRAWN.half + g), DRAWN.spring + Math.sin(t) * (RISE + g)]

const arc = (t0: number, t1: number, g: number, n: number): V2[] => Array.from({ length: n + 1 }, (_, i) => onArch(mix(t0, t1, i / n), g))

interface PierLook {
  frame: Finish
  panel: SlotId
  bevel: number
  /** How much wider the foot is than the shaft. */
  spread: number
  capital: (c: Carver) => void
}

/** One pier: a plinth, a framed panel in relief, and the faction's own capital. */
function pier(w: Work, faction: FactionId, look: PierLook): void {
  const { c } = w
  const { inner: x0, outer: x1 } = PIER
  const [y0, y1] = [0.66, 0.66 + 0.12 + PANEL.height]
  const o = { ...look.frame, bevel: look.bevel }
  const mid = (x0 + x1) / 2
  const niche = mid - PANEL.width / 2
  c.slab('body', [[x0, -0.1], [x1 + look.spread, -0.1], [x1 + look.spread, 0.42], [x1 + 0.04, 0.66], [x0, 0.66]], -0.1, PIER.depth, o)
  c.block('body', x0 + 0.02, x1 - 0.02, y0, y1 + 0.1, -0.1, 1.0, { ...o, tint: 0.8 })
  // the frame, mitred at its corners
  const fx0 = x0 + 0.03
  const fx1 = x1 - 0.03
  const ix1 = niche + PANEL.width
  c.slab('body', [[fx0, y0], [niche, y0 + 0.12], [niche, y1], [fx0, y1 + 0.1]], 0.9, 1.22, o)
  c.slab('body', [[ix1, y0 + 0.12], [fx1, y0], [fx1, y1 + 0.1], [ix1, y1]], 0.9, 1.22, o)
  c.slab('body', [[fx0, y0], [fx1, y0], [ix1, y0 + 0.12], [niche, y0 + 0.12]], 0.9, 1.22, o)
  c.slab('body', [[niche, y1], [ix1, y1], [fx1, y1 + 0.1], [fx0, y1 + 0.1]], 0.9, 1.22, o)
  c.at(niche, y0 + 0.12, 1.01, 0, () => carveReliefPanel(c, look.panel, faction))
  look.capital(c)
}

/** A cut disc carrying the faction's sign. */
function boss(c: Carver, y: number, r: number, z0: number, z1: number, rim: SlotId, field: SlotId, sides: number): void {
  const ring = (k: number): V2[] => Array.from({ length: sides }, (_, i): V2 => [Math.cos((i / sides) * Math.PI * 2) * k, y + Math.sin((i / sides) * Math.PI * 2) * k])
  c.slab(rim, ring(r), z0, z1, { bevel: 0.09, wear: 0 })
  c.slab(field, ring(r * 0.86), z1 - 0.05, z1 + 0.05, { bevel: 0.03, wear: 0, tint: 0.55 })
}

/** The bracket a boss sits on: it takes in the plain keystone the wall was built with. */
function bracket(c: Carver): void {
  c.slab('body', [[-0.6, 6.32], [0.6, 6.32], [0.98, 7.5], [-0.98, 7.5]], 0, 0.9, { bevel: 0.1, wear: 0 })
}

// ---------- Stone: an interlocking lintel of quarried granite ----------

function stone(w: Work): void {
  const { c, rnd, low } = w
  const foot = w.outer ? 6.5 : YARD_FOOT
  const tint = (): number => 0.72 + rnd() * 0.48
  const big = (outline: readonly V2[], z: number, o: Finish = {}): void => c.slab('body', outline, 0, z + rnd() * 0.05, { bevel: 0.1, wear: 0.028, tint: tint(), ...o })

  low(() => {
    c.both(() => {
      pier(w, 'stone', {
        frame: {},
        panel: 'body',
        bevel: 0.06,
        spread: 0.22,
        capital: () => {
          c.slab('accent', [[4.98, 3.24], [6.6, 3.24], [6.72, 3.5], [6.72, 3.78], [4.98, 3.78]], -0.1, 1.42, { bevel: 0.07, wear: 0.02 })
          // stepped keys under the capital
          for (let i = 0; i < 4; i++) c.block('accent', 5.12 + i * 0.36, 5.34 + i * 0.36, 3.12, 3.28, 0.9, 1.34, { bevel: 0.03 })
        },
      })
    })
    // eleven voussoirs, every joint stepped so that each one hangs on its neighbour
    const n = 11
    const joint = (i: number): V2[] => {
      const t = (Math.PI * i) / n
      if (i === 0 || i === n) return [onArch(t, -0.05), onArch(t, 1.24)]
      const s = i <= n / 2 ? 0.062 : -0.062
      return [onArch(t, -0.05), onArch(t, 0.56), onArch(t + s, 0.56), onArch(t + s, 1.24)]
    }
    for (let i = 0; i < n; i++) {
      if (i === (n - 1) / 2) continue
      const right = joint(i)
      const left = joint(i + 1)
      const t0 = (Math.PI * i) / n
      const t1 = (Math.PI * (i + 1)) / n
      const [r, l] = [right[right.length - 1], left[left.length - 1]]
      const tr = Math.atan2((r[1] - DRAWN.spring) / (RISE + 1.24), r[0] / (DRAWN.half + 1.24))
      const tl = Math.atan2((l[1] - DRAWN.spring) / (RISE + 1.24), l[0] / (DRAWN.half + 1.24))
      const proud = i % 2 ? 1.16 : 1.02
      big([...right, ...arc(tr, tl, 1.24, 4).slice(1, -1), ...[...left].reverse(), ...arc(t1, t0, -0.05, 4).slice(1, -1)], proud, { tint: (i % 2 ? 1.08 : 0.78) + rnd() * 0.14 })
    }
  })

  // the lintel: long stones joggled into each other and dovetailed into the keystone
  c.both(() => {
    big([[0.86, 7.5], [2.62, 7.5], [2.62, 8.2], [2.9, 8.2], [2.9, 9.14], [1.2, 9.14]], 0.86)
    big([[2.64, 7.5], [4.94, 7.5], [4.94, 9.14], [2.92, 9.14], [2.92, 8.18], [2.64, 8.18]], 0.78)
    // second course, set forward over the parapet
    big([[1.2, 9.18], [2.1, 9.18], [2.1, 9.78], [2.44, 9.78], [2.44, 10.92], [1.5, 10.92]], 1.02)
    big([[2.12, 9.18], [4.3, 9.18], [4.3, 10.92], [2.46, 10.92], [2.46, 9.76], [2.12, 9.76]], 0.94)
    c.slab('accent', [[2.36, 10.94], [4.42, 10.94], [4.42, 11.22], [2.36, 11.22]], 0, 1.12, { bevel: 0.05 })
    // third course, stepping in
    big([[1.0, 10.96], [2.34, 10.96], [2.34, 12.1], [1.0, 12.1]], 0.98)
    c.slab('accent', [[1.2, 12.12], [2.46, 12.12], [2.46, 12.38], [1.2, 12.38]], 0, 1.12, { bevel: 0.05 })
    // little stepped mounts raised along the lintel
    for (const x of [1.5, 2.36, 3.22, 4.08]) for (let k = 0; k < 3; k++) c.block('accent', x + k * 0.11, x + 0.66 - k * 0.11, 7.84 + k * 0.17, 8.0 + k * 0.17, 0.7, 0.97, { bevel: 0.03, wear: 0.006 })
  })
  // the keystone, one tall stone waisted so nothing can draw it out, in a hood of darker stone
  c.slab('body', [[-0.62, foot], [0.62, foot], [1.24, 9.16], [1.0, 9.5], [1.42, 11], [1.02, 12.2], [-1.02, 12.2], [-1.42, 11], [-1.0, 9.5], [-1.24, 9.16]], 0, 1.3, { bevel: 0.11, wear: 0.02, tint: 1.06 })
  c.slab('accent', [[-1.36, 12.22], [1.36, 12.22], [1.36, 12.62], [0.86, 12.62], [0.86, 12.98], [0.42, 12.98], [0.42, 13.3], [-0.42, 13.3], [-0.42, 12.98], [-0.86, 12.98], [-0.86, 12.62], [-1.36, 12.62]], 0, 1.42, { bevel: 0.08, wear: 0.02 })
  c.at(0, 10.35, 1.3, 0, () => carveEmblem(c, 'metal', 'stone', 1.0, 0.13))
  // three worn steps cut below the sign, and pins of bronze where the great stones meet
  for (let i = 0; i < 3; i++) c.block('accent', -0.62 + i * 0.13, 0.62 - i * 0.13, 7.3 + i * 0.42, 7.52 + i * 0.42, 1.2, 1.4, { bevel: 0.03, wear: 0.008 })
  c.both(() => {
    for (const [x, y, z] of [[2.77, 8.6, 0.88], [2.28, 9.98, 1.0], [3.98, 10.4, 0.96]]) c.at(x, y, z - 0.1, Math.PI / 4, () => c.block('metal', -0.1, 0.1, -0.1, 0.1, 0, 0.18, { bevel: 0.05, wear: 0 }))
  })
}

// ---------- Tide: two frozen crests breaking away from each other ----------

/** Flutes running the length of a wave: rounded swells between sharp cuts, fading where it thins. */
const flutes = (n: number, deep: number) => (phi: number, s: number): number => 1 - deep * Math.pow(1 - Math.abs(Math.sin(phi * n * 0.5 + s * 2.2)), 2.2)

function tide(w: Work): void {
  const { c, rnd, low } = w
  low(() => {
    c.both(() => {
      pier(w, 'tide', {
        frame: {},
        panel: 'body',
        bevel: 0.05,
        spread: 0.16,
        capital: () => {
          c.block('body', 5.0, 6.56, 3.2, 3.42, -0.1, 1.28, { bevel: 0.08, wear: 0 })
          c.block('body', 4.98, 6.66, 3.44, 3.78, -0.1, 1.4, { bevel: 0.12, wear: 0 })
          c.block('metal', 5.02, 6.6, 3.4, 3.46, 0, 1.34, { bevel: 0.02, wear: 0 })
        },
      })
    })
    // a smooth moulded band of sea-marble round the opening, a bronze bead in its hollow
    const line = arc(0, Math.PI, 0, c.lite ? 28 : 64)
    c.moulding('body', line, [[-0.05, 0], [-0.05, 0.5], [0.02, 0.6], [0.24, 0.6], [0.3, 0.5], [0.46, 0.44], [0.6, 0.5], [0.66, 0.66], [0.86, 0.66], [0.94, 0.56], [0.94, 0]], { shade: (k) => (k > 3 && k < 6 ? 0.7 : 1) })
    c.sweep('metal', arc(0.01, Math.PI - 0.01, 0.46, 24).map(([x, y]): V3 => [x, y, 0.47]), { width: [0.05], depth: [0.05], ring: 14, steps: 60 })
  })

  c.both(() => {
    // the great crest: up out of the pier, over the arch, away and down into its own coil
    const rise: V3[] = [[5.75, 3.7, 0.72], [5.72, 5.0, 0.76], [5.05, 6.42, 0.8]]
    const crest: V3[] = [[3.9, 7.62, 0.84], [2.5, 8.62, 0.9], [1.35, 9.7, 0.98], [1.0, 11.0, 1.04], [1.55, 12.35, 1.06], [2.75, 12.9, 1.04], [3.72, 12.35, 1.02], [3.92, 11.4, 1.0], [3.3, 10.86, 0.98], [2.72, 11.2, 0.98]]
    const whole = { width: [0.5, 0.56, 0.64, 0.74, 0.82, 0.84, 0.8, 0.74, 0.64, 0.52, 0.38, 0.24, 0.05], depth: [0.44, 0.46, 0.5, 0.54, 0.58, 0.58, 0.54, 0.5, 0.44, 0.36, 0.28, 0.18, 0.05], shape: flutes(7, 0.26), ring: 46, steps: 72 }
    low(() => c.sweep('accent', [...rise, ...crest], whole))
    if (!w.outer) c.sweep('accent', [[4.85, 7.7, 0.4], ...crest], { ...whole, width: [0.12, ...whole.width.slice(3)], depth: [0.1, ...whole.depth.slice(3)] })
    // the second breaker peels off its back, the third off the haunch
    c.sweep('accent', [[2.6, 8.4, 0.78], [3.5, 8.9, 0.86], [4.25, 9.85, 0.92], [4.95, 10.3, 0.94], [5.5, 9.85, 0.98], [5.36, 9.25, 0.98], [4.95, 9.32, 0.96]], { width: [0.5, 0.52, 0.44, 0.34, 0.24, 0.14, 0.03], depth: [0.4, 0.42, 0.36, 0.28, 0.2, 0.12, 0.03], shape: flutes(5, 0.26), ring: 32, steps: 40, tint: 1.08 })
    // the lip breaks into fingers of foam all the way round, and again on the breaker and the haunch
    const foam: [number, number, number, number, number][] = [[4.5, 10.42, 0.1, 0.55, 0.62], [5.0, 10.56, 0.42, 0.42, 0.62], [5.5, 10.2, 0.55, 0.1, 0.5]]
    for (let i = 0; i < 9; i++) {
      const a = 2.35 - i * 0.36
      foam.push([2.55 + Math.cos(a) * 1.72, 11.75 + Math.sin(a) * 1.6, Math.cos(a - 0.5) * 0.8, Math.sin(a - 0.5) * 0.8, 0.75 + (i % 2) * 0.3 + Math.sin((i / 8) * Math.PI) * 0.25])
    }
    if (w.outer) foam.push([5.9, 5.3, 0.62, 0.42, 0.7], [5.6, 6.35, 0.6, 0.5, 0.95], [4.95, 7.2, 0.45, 0.62, 0.8])
    for (const [x, y, dx, dy, k] of foam) {
      c.sweep('accent', [[x - dx * 0.5, y - dy * 0.5 - 0.1, 1.04], [x, y, 1.1], [x + dx * 0.62 * k, y + dy * 0.5 * k, 1.16], [x + dx * k * 1.05, y + dy * 0.5 * k - 0.24, 1.18]], { width: [0.24, 0.19, 0.11, 0.015], depth: [0.24, 0.18, 0.1, 0.015], ring: 10, steps: 7, growth: 0.3, tint: 1.1 })
    }
    // icicles off the undersides of the coils
    for (const [x, y, z, long] of [[3.0, 10.62, 0.98, 0.7], [3.42, 10.62, 0.96, 1.0], [3.78, 10.86, 1.0, 0.62], [5.02, 9.1, 0.96, 0.44], [5.32, 9.1, 0.98, 0.6]]) {
      c.sweep('accent', [[x, y + 0.16, z], [x + 0.01, y - long * 0.4, z], [x, y - long, z]], { width: [0.1, 0.06, 0.006], depth: [0.1, 0.06, 0.006], ring: 9, steps: 6, growth: -0.4 })
    }
    // spray, frozen as it flew
    for (let i = 0; i < (c.lite ? 5 : 11); i++) {
      const a = 0.25 + rnd() * 1.5
      const r = 1.75 + rnd() * 0.75
      const s = 0.05 + rnd() * 0.09
      const [x, y, z] = [2.5 + Math.cos(a) * r, 12.0 + Math.sin(a) * r, 0.9 + rnd() * 0.4]
      c.sweep('accent', [[x, y - s, z], [x, y, z], [x, y + s, z]], { width: [0.01, s * 0.9, 0.01], depth: [0.01, s * 0.9, 0.01], ring: 9, steps: 5, growth: 0.2 })
    }
  })

  // between the crests: the marble boss with the Twin Crests, and the drop they threw up, held in bronze
  const [by, br] = w.outer ? [7.72, 1.36] : [8.24, 1.2]
  low(() => bracket(c))
  boss(c, by, br, 0, 1.2, 'body', 'accent', c.lite ? 20 : 40)
  c.at(0, by, 1.25, 0, () => carveEmblem(c, 'metal', 'tide', br * 0.72, 0.12))
  c.slab('body', [[-0.7, 8.95], [0.7, 8.95], [0.34, 10.5], [0.42, 11.5], [-0.42, 11.5], [-0.34, 10.5]], 0, 0.95, { bevel: 0.12, wear: 0 })
  c.sweep('accent', [[0, 10.85, 1.0], [0, 11.15, 1.0], [0, 11.75, 1.0], [0, 12.5, 1.0], [0, 13.3, 1.0], [0, 14.0, 1.0]], { width: [0.05, 0.46, 0.66, 0.46, 0.17, 0.01], depth: [0.05, 0.36, 0.5, 0.36, 0.14, 0.01], shape: flutes(6, 0.12), ring: 36, steps: 24, growth: -0.35 })
  c.both(() => c.sweep('metal', [[0.1, 10.5, 1.06], [0.5, 10.9, 1.1], [0.82, 11.6, 1.08], [0.66, 12.3, 1.04]], { width: [0.13, 0.12, 0.09, 0.02], depth: [0.13, 0.12, 0.09, 0.02], ring: 14, steps: 18 }))
}

// ---------- Flame: a horned arch of split obsidian round a live forge ----------

function flame(w: Work): void {
  const { c, rnd, low } = w
  const foot = w.outer ? 6.5 : YARD_FOOT
  const j = (k: number): number => (rnd() - 0.5) * k
  low(() => {
    c.both(() => {
      pier(w, 'flame', {
        frame: {},
        panel: 'body',
        bevel: 0.045,
        spread: 0.3,
        capital: () => {
          c.slab('body', [[4.98, 3.2], [6.56, 3.2], [6.8, 3.56], [6.62, 3.78], [4.98, 3.78]], -0.1, 1.38, { bevel: 0.1, wear: 0.01 })
          c.block('metal', 5.0, 6.62, 3.3, 3.44, 0.2, 1.44, { bevel: 0.03, wear: 0 })
          for (let i = 0; i < 4; i++) c.at(5.24 + i * 0.38, 3.37, 1.42, Math.PI / 4, () => c.block('metal', -0.06, 0.06, -0.06, 0.06, 0, 0.08, { bevel: 0.03, wear: 0 }))
        },
      })
    })
    // the melt behind the shards, seen only through the cracks between them
    c.moulding('glow', arc(0.02, Math.PI - 0.02, 0, 48), [[0.04, 0.3], [0.1, 0.46], [0.86, 0.46], [0.92, 0.3]])
    c.moulding('body', arc(0, Math.PI, 0, 48), [[-0.05, 0], [-0.05, 0.62], [0.05, 0.7], [0.15, 0.62], [0.15, 0.2]])
    // shards of obsidian driven into it, the longer ones towards the top
    const n = 19
    for (let i = 0; i < n; i++) {
      const t0 = (Math.PI * (i + 0.07)) / n
      const t1 = (Math.PI * (i + 0.93)) / n
      const tm = (t0 + t1) / 2 + j(0.03)
      const long = 1.05 + Math.sin(tm) * 0.55 + (i % 2 ? 0.42 : 0) + rnd() * 0.12
      const p = (t: number, g: number, z: number): V3 => {
        const [x, y] = onArch(t, g)
        return [x + j(0.05), y + j(0.05), z + j(0.08)]
      }
      c.shard('accent', [p(t0, 0.16, 0.2), p(t1, 0.16, 0.2), p(t0, 0.2, 0.68), p(t1, 0.2, 0.68), p(tm, 0.26, 0.92), p(t0, 0.72, 0.3), p(t1, 0.72, 0.3), p(t0 + 0.02, 0.74, 0.76), p(t1 - 0.02, 0.7, 0.72), p(tm, 0.8, 1.08), p(tm, long, 0.55), p(tm + 0.01, long * 0.97, 0.3)], { tint: 0.8 + rnd() * 0.5 })
    }
  })

  // the brow: an anvil's outline in basalt, banded with ember brass, its beaks under the horns
  c.slab('body', [[-1.5, 8.55], [1.5, 8.55], [2.3, 8.95], [3.5, 9.12], [4.92, 9.72], [4.7, 10.1], [3.3, 10.05], [2.4, 10.5], [-2.4, 10.5], [-3.3, 10.05], [-4.7, 10.1], [-4.92, 9.72], [-3.5, 9.12], [-2.3, 8.95]], 0, 0.98, { bevel: 0.12, wear: 0.015 })
  c.slab('metal', [[-2.34, 10.3], [2.34, 10.3], [2.2, 10.62], [-2.2, 10.62]], 0.2, 1.1, { bevel: 0.05, wear: 0 })
  c.both(() => {
    // the great horns, in rings like a ram's, tipped with glass
    const ringed = (phi: number, s: number): number => 1 - 0.16 * Math.pow(Math.abs(Math.sin(s * Math.PI * 15)), 6) * (1 - s) + 0.04 * Math.cos(phi * 7)
    c.sweep('accent', [[2.5, 9.55, 0.86], [3.6, 9.7, 1.0], [4.6, 10.4, 1.1], [5.1, 11.6, 1.12], [4.95, 12.9, 1.05], [4.3, 13.95, 0.94], [3.35, 14.6, 0.84]], { width: [0.62, 0.62, 0.57, 0.47, 0.36, 0.22, 0.01], depth: [0.52, 0.54, 0.5, 0.42, 0.32, 0.2, 0.01], shape: ringed, facets: true, ring: c.lite ? 9 : 14, steps: 90 })
    for (const [x, y, z, a, r] of [[3.15, 9.6, 0.94, 0.12, 0.68], [4.72, 10.56, 1.11, 0.95, 0.6]]) {
      const [dx, dy] = [Math.cos(a) * 0.13, Math.sin(a) * 0.13]
      c.sweep('metal', [[x - dx, y - dy, z], [x, y, z], [x + dx, y + dy, z]], { width: [r, r * 1.04, r], depth: [r * 0.88, r * 0.92, r * 0.88], ring: 28, steps: 4 })
    }
    // a second, smaller pair, thrown forward off the brow
    c.sweep('accent', [[1.72, 10.3, 0.6], [2.2, 11.0, 0.86], [2.5, 11.9, 1.08], [2.3, 12.7, 1.2]], { width: [0.36, 0.3, 0.19, 0.01], depth: [0.32, 0.28, 0.18, 0.01], shape: ringed, facets: true, ring: c.lite ? 7 : 11, steps: 40 })
    // slag glass splintered up behind the hood
    for (const [x, y, wide, tall, lean] of [[0.62, 11.6, 0.36, 2.0, 0.2], [1.16, 11.0, 0.34, 1.7, 0.5]]) {
      c.shard('accent', [[x - wide, y, 0.15], [x + wide, y, 0.15], [x - wide * 0.8, y, 0.85], [x + wide * 0.8, y, 0.8], [x - wide * 0.7 + lean * 0.4, y + tall * 0.55, 0.9], [x + wide * 0.75 + lean * 0.5, y + tall * 0.5, 0.75], [x + wide * 0.6 + lean * 0.5, y + tall * 0.55, 0.2], [x + lean + 0.04, y + tall, 0.5]])
    }
    // seams of melt running down the brow
    c.slab('glow', [[2.62, 9.98], [2.78, 9.98], [2.6, 9.5], [2.72, 9.16], [2.6, 9.2], [2.46, 9.52]], 0.8, 0.99, { bevel: 0.01, wear: 0 })
    c.slab('glow', [[3.62, 9.9], [3.76, 9.9], [3.7, 9.6], [3.84, 9.36], [3.74, 9.34], [3.56, 9.62]], 0.8, 0.99, { bevel: 0.01, wear: 0 })
  })
  // the hood: a forge mouth of basalt, lit from within, the Forge Spark hung before it
  c.slab('body', [[-1.02, foot], [1.02, foot], [1.62, 8.9], [1.62, 10.6], [0.98, 12.3], [-0.98, 12.3], [-1.62, 10.6], [-1.62, 8.9]], 0, 1.12, { bevel: 0.16, wear: 0.015 })
  c.slab('glow', [[-0.84, 8.62], [0.84, 8.62], [1.18, 9.3], [1.18, 10.4], [0.68, 11.5], [-0.68, 11.5], [-1.18, 10.4], [-1.18, 9.3]], 1.0, 1.14, { bevel: 0.02, wear: 0 })
  c.both(() => {
    c.moulding('metal', [[0, 8.5], [0.92, 8.5], [1.31, 9.27], [1.31, 10.44], [0.76, 11.64], [0, 11.64]], [[-0.13, 1.0], [-0.13, 1.24], [-0.05, 1.3], [0.05, 1.3], [0.13, 1.24], [0.13, 1.0]])
  })
  // (its crucible cast solid, so the sign reads as a bowl of fire)
  const k = 1.02
  c.slab('metal', [[-0.9, -0.13], [0.9, -0.13], [0.6, -0.56], [0.2, -0.76], [0, -0.96], [-0.2, -0.76], [-0.6, -0.56]].map(([x, y]): V2 => [x * k, 10.1 + y * k]), 1.1, 1.27, { bevel: 0.05, wear: 0, tint: 0.7 })
  c.at(0, 10.1, 1.14, 0, () => carveEmblem(c, 'metal', 'flame', 1.04, 0.2))
  // below it the keystone's own beak of glass
  c.shard('accent', [[-0.7, 8.3, 1.0], [0.7, 8.3, 1.0], [-0.8, 7.85, 1.05], [0.8, 7.85, 1.05], [0, 8.0, 1.5], [-0.36, 7.35, 1.1], [0.36, 7.35, 1.1], [0, 7.1, 1.0], [0, 7.5, 1.38]])
  c.shard('accent', [[-0.44, 12.2, 0.3], [0.44, 12.2, 0.3], [-0.4, 12.2, 1.0], [0.4, 12.2, 1.0], [0.24, 13.3, 0.9], [-0.28, 13.1, 0.86], [0.2, 13.3, 0.4], [0.03, 14.5, 0.6]])
}

// ---------- Gale: three tiers of cedar riding on pale limestone ----------

function gale(w: Work): void {
  const { c, low } = w
  low(() => {
    c.both(() => {
      pier(w, 'gale', {
        frame: {},
        panel: 'body',
        bevel: 0.05,
        spread: 0.12,
        capital: () => {
          c.block('body', 5.0, 6.56, 3.2, 3.4, -0.1, 1.26, { bevel: 0.07, wear: 0.006 })
          c.moulding('timber', [[4.96, 3.6], [6.74, 3.6]], beam(0.18, -0.05, 1.42), { ends: true, tint: 0.95 })
          for (let i = 0; i < 4; i++) c.moulding('timber', [[5.1 + i * 0.4, 3.34], [5.26 + i * 0.4, 3.34]], beam(0.08, 1.0, 1.38), { ends: true, tint: 0.8 })
        },
      })
    })
    // three plain fasciae round the opening, each a hand further out: stone worn by nothing but wind
    const line = arc(0, Math.PI, 0, c.lite ? 28 : 64)
    c.moulding('body', line, [[-0.05, 0], [-0.05, 0.44], [0.2, 0.44], [0.23, 0.56], [0.48, 0.56], [0.52, 0.7], [0.78, 0.7], [0.88, 0.82], [0.98, 0.82], [0.98, 0]], { shade: (k) => (k % 2 ? 1 : 0.75) })
  })
  c.both(() => {
    // ribbons of wind lifting off the arch and winding up under the eaves
    const ribbon = (phi: number): number => 1 - 0.34 * Math.pow(Math.abs(Math.cos(phi * 3)), 8)
    low(() => c.sweep('body', [[5.6, 4.3, 0.6], [5.42, 5.5, 0.72], [4.7, 6.6, 0.8], [3.5, 7.35, 0.86], [2.35, 7.62, 0.9], [1.75, 8.02, 0.94], [2.0, 8.48, 0.96], [2.42, 8.34, 0.96], [2.28, 8.06, 0.96]], { width: [0.05, 0.22, 0.32, 0.36, 0.32, 0.25, 0.18, 0.12, 0.03], depth: [0.05, 0.2, 0.28, 0.3, 0.28, 0.24, 0.18, 0.13, 0.04], shape: ribbon, ring: 36, steps: 90 }))
    c.sweep('body', [[4.98, 7.3, 0.5], [4.4, 7.5, 0.66], [3.6, 7.95, 0.78], [3.1, 8.32, 0.8], [3.32, 8.66, 0.82], [3.68, 8.52, 0.82], [3.56, 8.3, 0.82]], { width: [0.04, 0.22, 0.27, 0.22, 0.16, 0.1, 0.03], depth: [0.04, 0.2, 0.25, 0.22, 0.16, 0.1, 0.03], shape: ribbon, ring: 32, steps: 56 })
  })

  // the tiers: a cedar beam with lifted ends, an eave board over it, rafter ends under it
  const tier = (y: number, half: number, front: number, lift: number): void => {
    const at = (x: number): number => y + lift * Math.pow(Math.abs(x) / half, 3.2)
    const n = c.lite ? 14 : 30
    const line: V2[] = Array.from({ length: n + 1 }, (_, i) => {
      const x = mix(-half, half, i / n)
      return [x, at(x)] as const
    })
    c.moulding('timber', line, beam(0.17, 0, front), { ends: true })
    // (across is to the right of the way: minus is up)
    c.moulding('timber', line.map(([x, v]): V2 => [x * 1.035, v]), [[-0.46, 0], [-0.46, front * 0.4], [-0.25, front + 0.26], [-0.16, front + 0.26], [-0.16, 0]], { ends: true, tint: 0.78 })
    c.moulding('metal', line.map(([x, v]): V2 => [x * 1.04, v]), [[-0.28, front + 0.2], [-0.28, front + 0.29], [-0.14, front + 0.29], [-0.14, front + 0.2]], { ends: true })
    const rafters = Math.round((half * 2) / 0.52)
    for (let i = 0; i < rafters; i++) {
      const x = mix(-half + 0.3, half - 0.3, i / (rafters - 1))
      const v = at(x) - 0.27
      c.moulding('timber', [[x - 0.085, v], [x + 0.085, v]], beam(0.095, 0.1, front + 0.13), { ends: true, tint: 0.86 })
    }
    // the tips are shod in bronze and curl a little further
    c.both(() => c.sweep('metal', [[half - 0.1, at(half - 0.1), front * 0.7], [half + 0.16, at(half) + 0.06, front * 0.72], [half + 0.36, at(half) + 0.32, front * 0.74], [half + 0.34, at(half) + 0.58, front * 0.74]], { width: [0.2, 0.17, 0.09, 0.01], depth: [front * 0.34, 0.22, 0.1, 0.01], ring: 16, steps: 16 }))
  }
  /** A pierced screen of limestone between two tiers: slim posts with wind slots between their pointed heads. */
  const screen = (y0: number, y1: number, half: number, front: number, slots: number): void => {
    const wide = (half * 2) / slots
    c.block('accent', -half, half, y0, y1, 0, front - 0.34, { bevel: 0.02, tint: 0.5 })
    for (let i = 0; i <= slots; i++) c.block('body', -half + i * wide - 0.13, -half + i * wide + 0.13, y0, y1, 0, front, { bevel: 0.05, wear: 0.008 })
    for (let i = 0; i < slots; i++) {
      const x = -half + (i + 0.5) * wide
      const e = wide / 2 - 0.12
      c.slab('body', [[x - e, y1 - 0.5], [x - e * 0.55, y1 - 0.27], [x, y1 - 0.14], [x + e * 0.55, y1 - 0.27], [x + e, y1 - 0.5], [x + e, y1], [x - e, y1]], 0, front - 0.06, { bevel: 0.04, wear: 0 })
    }
    c.block('body', -half - 0.12, half + 0.12, y0, y0 + 0.17, 0, front + 0.07, { bevel: 0.05, wear: 0.006 })
  }
  tier(9.05, 4.72, 1.02, 0.34)
  screen(9.45, 10.75, 3.3, 0.96, 8)
  tier(10.98, 3.72, 1.02, 0.36)
  screen(11.38, 12.4, 2.0, 0.92, 6)
  tier(12.62, 2.42, 1.0, 0.36)

  // the boss: a round of pale stone with the Feather Kite, ringed in bronze, wings of cut feathers to either side
  const [by, br] = w.outer ? [7.62, 1.26] : [7.94, 0.9]
  low(() => bracket(c))
  boss(c, by, br, 0, 1.12, 'body', 'accent', c.lite ? 20 : 40)
  c.at(0, by, 1.17, 0, () => carveEmblem(c, 'metal', 'gale', br * 0.77, 0.11))
  // and over the ridge the kite itself, flown in bronze on a cedar spar
  c.block('timber', -0.1, 0.1, 12.6, 14.1, 0.5, 0.7, { bevel: 0.03, wear: 0 })
  c.at(0, 14.2, 0.6, 0, () => carveEmblem(c, 'metal', 'gale', 1.05, 0.12))
  c.at(0, 14.2, 0.6, 0, () => carveEmblem(c, 'metal', 'gale', 1.05, 0.02))
}

/** A squared beam's outline for a moulding that runs to the right: `half` high either way, from z0 out to z1. */
const beam = (half: number, z0: number, z1: number): V2[] => [[-half, z0], [-half, z1 - 0.04], [-half + 0.04, z1], [half - 0.04, z1], [half, z1 - 0.04], [half, z0], [-half, z0]]

const CROWNS: Readonly<Record<FactionId, (w: Work) => void>> = { stone, tide, flame, gale }

/** Draws a faction's crown. `outer` is the side facing the road, with its piers and the stones round the opening. */
export function drawCrown(c: Carver, rnd: Rng, faction: FactionId, outer: boolean): void {
  CROWNS[faction]({ c, rnd, outer, low: (draw) => { if (outer) draw() } })
}
