// One leaf of the great doors: planks in a heavy frame, strapped, studded and plated with iron. The two halves of the
// faction's sign meet in the middle.
import type { FactionId, Rng } from '../../bases/core/index.ts'
import { GATE_LOOKS, type GateLook } from './looks.ts'
import type { Sculptor, V2 } from './sculpt.ts'
import { roundel, stud } from './signs.ts'

/** Half of a strap's outline from the hinge (0) to its tip (1): [along, half its height], in shares. */
const STRAPS: Readonly<Record<GateLook['strap'], readonly V2[]>> = {
  barbed: [[0, 1.1], [0.36, 0.75], [0.4, 1.7], [0.47, 0.72], [0.74, 0.55], [0.78, 1.9], [0.87, 0.6], [1, 0]],
  scalloped: [[0, 1], [0.08, 1.25], [0.16, 0.8], [0.26, 1.2], [0.36, 0.75], [0.46, 1.15], [0.56, 0.7], [0.66, 1.05], [0.76, 0.5], [0.83, 0.85], [0.88, 1.35], [0.94, 1.2], [1, 0]],
  stepped: [[0, 1.35], [0.18, 1.35], [0.18, 0.95], [0.6, 0.95], [0.6, 1.45], [0.72, 1.45], [0.72, 0.95], [0.9, 0.95], [0.9, 1.5], [1, 1.5]],
  swallowtail: [[0, 1.1], [0.3, 0.7], [0.66, 0.5], [0.84, 0.75], [1, 1.9], [0.93, 0.6], [0.88, 0]],
}

export function strapOutline(kind: GateLook['strap'], long: number, half: number): V2[] {
  const top = STRAPS[kind].map(([a, h]): V2 => [a * long, h * half])
  const low = STRAPS[kind].filter(([, h]) => h > 0).map(([a, h]): V2 => [a * long, -h * half])
  return [...low, ...top.reverse()]
}

export interface Leaf { width: number; height: number }

/**
 * Hinge at the origin, the door reaching along +x, its outside +z. The other leaf is the same one mirrored, but for the
 * sign: `side` says which half of it this leaf bears.
 * Within 0.3 m of its edges nothing stands out past z = 0.17: there the leaf lies behind the arch.
 */
export function drawLeaf(s: Sculptor, faction: FactionId, side: 1 | -1, { width: w, height: h }: Leaf, rnd: Rng): void {
  const look = GATE_LOOKS[faction]
  const shade = (hex: number, k: number): number => ((hex >> 16) * k << 16) | (((hex >> 8) & 255) * k << 8) | ((hex & 255) * k)
  s.at([0, 0, 0], () => {
    // the planks, and a dark skin behind them so no daylight shows through the joints
    const n = Math.round(w / 0.4)
    for (let i = 0; i < n; i++) s.box('timber', w / n - 0.014, h - 0.1, 0.1 + rnd() * 0.025, [((i + 0.5) * w) / n, h / 2 + 0.03, 0], shade(look.plank, 0.72 + rnd() * 0.28), [0, 0, 0], 0.014)
    s.box('timber', w - 0.05, h - 0.16, 0.03, [w / 2, h / 2 + 0.03, 0], 0x2a2420)

    // the frame: stiles, and rails where the straps lie
    const rails = [0.36, h * 0.37, h * 0.68, h - 0.42]
    const frame = (z: number, d: number): void => {
      for (const x of [0.2, w - 0.21]) s.box('timber', 0.38, h - 0.1, d, [x, h / 2 + 0.03, z], shade(look.frame, 0.85 + rnd() * 0.12), [0, 0, 0], 0.025)
      for (const y of rails) s.box('timber', 0.46, w - 0.8, d * 0.94, [w / 2, y, z], shade(look.frame, 0.82 + rnd() * 0.15), [0, 0, Math.PI / 2], 0.025)
    }
    frame(0.08, 0.1)
    frame(-0.1, 0.12)
    // in the yard: braces, their feet at the hinge where the load goes
    for (let i = 0; i + 1 < rails.length; i++) s.beam('timber', 0.24, 0.1, [0.42, rails[i] + 0.2, -0.09], [w - 0.45, rails[i + 1] - 0.2, -0.09], shade(look.frame, 0.74))

    drawField(s, look, w, rails[0] + 0.24, rails[1] - 0.24)

    // iron over the rails, with studs along it
    const long = w * 0.93
    for (const [i, y] of rails.entries()) {
      s.at([0.02, y, 0.128], () => s.slab('metal', strapOutline(look.strap, i === 0 ? w * 0.97 : long, 0.13), 0, 0.034, look.iron, 0.01))
      const k = s.lite ? 5 : 9
      for (let j = 0; j < k; j++) stud(s, look, 0.052, [((j + 0.5) / k) * long * 0.78 + 0.08, y, 0.158], j % 2 ? look.iron : look.bronze)
      s.box('metal', w * 0.8, 0.13, 0.03, [w * 0.41, y, -0.172], look.iron)
      // the knuckle of the hinge
      s.turned('metal', [[0, -0.28], [0.13, -0.28], [0.15, -0.2], [0.13, -0.12], [0.13, 0.12], [0.15, 0.2], [0.13, 0.28], [0, 0.28]], look.iron, [0, y, 0], 8)
    }
    // great studs down both stiles and in rows over the planks
    for (const x of [0.2, w - 0.21]) for (let y = rails[0] + 0.45; y < h - 0.6; y += s.lite ? 0.9 : 0.45) stud(s, look, 0.045, [x, y, 0.13])
    for (const y of [(rails[1] + rails[2]) / 2 - 0.22, (rails[1] + rails[2]) / 2 + 0.22, (rails[2] + rails[3]) / 2]) {
      for (let i = 0; i < n; i++) if (!s.lite || i % 2) stud(s, look, 0.06, [((i + 0.5) * w) / n, y, 0.055])
    }

    // the kick plate, and the iron edges that meet
    s.box('metal', w - 0.1, 0.24, 0.03, [w / 2, 0.17, 0.142], shade(look.iron, 0.8), [0, 0, 0], 0.01)
    s.box('metal', 0.05, h - 0.1, 0.3, [w - 0.025, h / 2 + 0.03, 0.02], look.iron)
    // a ring to haul on in the yard
    s.tube('metal', Array.from({ length: 9 }, (_, i) => [w - 0.6 + Math.sin((i * Math.PI) / 4) * 0.19, 1.25 - Math.cos((i * Math.PI) / 4) * 0.19, -0.23] as const), 0.028, look.bronze, 16, 5)
  }, [0, 0, 0], side > 0)

  // The sign, whole when the doors are shut. (Drawn in the door's own frame unmirrored, so both halves fit.)
  // The leaf on the right (side 1) reaches to the left, and its half of the sign is the one over x = 0.
  const r = Math.min(1.5, h * 0.21)
  s.at([-side * w, h * 0.525, 0.12], () => roundel(s, faction, look, r, 0.17, side))
}

/** What lies over the planks of the lowest field, between y0 and y1. */
function drawField(s: Sculptor, look: GateLook, w: number, y0: number, y1: number): void {
  const [x0, x1] = [0.42, w - 0.42]
  const mid = (y0 + y1) / 2
  switch (look.field) {
    case 'chevron': {
      const n = 3
      for (let i = 0; i < n; i++) {
        const [a, b] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n]
        s.beam('timber', 0.16, 0.07, [a, y0, 0.08], [(a + b) / 2, y1 - 0.05, 0.08], look.frame)
        s.beam('timber', 0.16, 0.07, [b, y0, 0.08], [(a + b) / 2, y1 - 0.05, 0.08], look.frame)
        stud(s, look, 0.075, [(a + b) / 2, y1 - 0.12, 0.115], look.bronze)
      }
      return
    }
    case 'swell':
      for (const y of [mid - (y1 - y0) * 0.22, mid + (y1 - y0) * 0.22]) {
        s.tube('metal', Array.from({ length: 17 }, (_, i) => [x0 + ((x1 - x0) * i) / 16, y + Math.sin((i * Math.PI) / 2) * 0.12, 0.075] as const), 0.045, look.bronze, 40, 5)
      }
      return
    case 'plates': {
      const n = 5
      const size = Math.min((x1 - x0) / n - 0.14, y1 - y0 - 0.12)
      for (let i = 0; i < n; i++) {
        const x = x0 + ((x1 - x0) * (i + 0.5)) / n
        s.box('metal', size, size, 0.05, [x, mid, 0.075], look.iron, [0, 0, 0], 0.02)
        s.box('metal', size * 0.52, size * 0.52, 0.05, [x, mid, 0.115], look.bronze, [0, 0, 0], 0.02)
      }
      return
    }
    case 'lattice': {
      const n = 7
      const step = (x1 - x0) / n
      for (let i = 0; i < n; i++) {
        s.beam('timber', 0.08, 0.05, [x0 + step * i, y0, 0.07], [x0 + step * (i + 1), y1, 0.07], look.frame)
        s.beam('timber', 0.08, 0.05, [x0 + step * (i + 1), y0, 0.09], [x0 + step * i, y1, 0.09], look.frame)
        stud(s, look, 0.05, [x0 + step * (i + 0.5), mid, 0.112], look.bronze)
      }
    }
  }
}
