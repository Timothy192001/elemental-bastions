// The four crests, as flat outlines (pure, no three.js): Stone a hexagon with two peaks, Tide a curling crescent, Flame
// three tongues, Gale three crescents turning about the middle. Original shapes. Each crest is a list of outlines,
// counter-clockwise, inside a circle of radius 1; build.ts raises them off a boss.
import type { GearElement } from './rules.ts'

export type Outline = readonly (readonly [number, number])[]

const polar = (r: number, deg: number, cx = 0, cy = 0): [number, number] => {
  const a = (deg * Math.PI) / 180
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]
}

/** Signed area: > 0 counter-clockwise. */
export function area(o: Outline): number {
  let s = 0
  for (let i = 0; i < o.length; i++) {
    const a = o[i]
    const b = o[(i + 1) % o.length]
    s += a[0] * b[1] - b[0] * a[1]
  }
  return s / 2
}

const ccw = (o: [number, number][]): Outline => (area(o) < 0 ? o.reverse() : o)

function stone(): Outline[] {
  return [ccw([[-0.86, -0.5], [0, -0.98], [0.86, -0.5], [0.86, 0.3], [0.5, 0.06], [0.22, 0.72], [0.02, 0.4], [-0.26, 0.94], [-0.58, 0.26], [-0.86, 0.42]])]
}

function tide(): Outline[] {
  // the wave: an outer arc over the top, then back along an arc set lower and to the right, ending in a curl
  const o: [number, number][] = []
  for (let d = 200; d >= -30; d -= 10) o.push(polar(0.95, d))
  for (let d = -30; d <= 200; d += 10) o.push(polar(0.62, d + 8, 0.2, -0.18))
  return [ccw(o)]
}

function flame(): Outline[] {
  const right: [number, number][] = [[0, -0.95], [0.42, -0.86], [0.7, -0.55], [0.76, -0.12], [0.62, 0.28], [0.72, 0.66], [0.44, 0.36], [0.3, 0.16], [0.26, 0.5], [0.12, 0.74], [0.02, 0.98]]
  const left = right.slice(1, -1).reverse().map(([x, y]) => [-x * 0.92, y * (y > 0.5 ? 0.9 : 1)] as [number, number])
  return [ccw([...right, ...left])]
}

function gale(): Outline[] {
  const out: Outline[] = []
  for (let k = 0; k < 3; k++) {
    const base = 90 + k * 120
    const [cx, cy] = polar(0.34, base)
    const o: [number, number][] = []
    for (let d = -60; d <= 120; d += 15) o.push(polar(0.6, base + d, cx, cy))
    for (let d = 120; d >= -60; d -= 15) o.push(polar(0.4, base + d + 22, cx + Math.cos(((base + 120) * Math.PI) / 180) * 0.12, cy + Math.sin(((base + 120) * Math.PI) / 180) * 0.12))
    out.push(ccw(o))
  }
  return out
}

/** The Harmonist wears a plain ring of four dots: the four elements together. */
function harmony(): Outline[] {
  const out: Outline[] = []
  for (let k = 0; k < 4; k++) {
    const [cx, cy] = polar(0.55, 45 + k * 90)
    const o: [number, number][] = []
    for (let d = 0; d < 360; d += 40) o.push(polar(0.3, d, cx, cy))
    out.push(ccw(o))
  }
  return out
}

export function crestOf(el: GearElement): Outline[] {
  switch (el) {
    case 'earth': return stone()
    case 'water': return tide()
    case 'fire': return flame()
    case 'air': return gale()
    default: return harmony()
  }
}
