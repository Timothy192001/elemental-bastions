// Where props stand (pure): a market street and a forge yard laid out from a seed, plus what a walker cannot walk
// through. Placements know nothing of factions: hand the same list to another theme and the district is re-skinned.
import { makeRng } from '../../core/index.ts'
import { polygonsOverlap, type Point } from '../../layout/index.ts'
import type { PolyCollider } from '../../walker/index.ts'
import type { PropPlacement } from './cluster.ts'
import { PROPS, type PropKind } from './props.ts'

/** The ground a placed prop covers: four corners, `pad` metres wider all round. */
export function propFootprint(p: PropPlacement, pad = 0): Point[] {
  const i = PROPS[p.kind]
  const s = p.scale ?? 1
  const yaw = p.yaw ?? 0
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const cx = (i.cx ?? 0) * s
  const cz = (i.cz ?? 0) * s
  const hx = i.hx * s + pad
  const hz = i.hz * s + pad
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => {
    const x = cx + a * hx
    const z = cz + b * hz
    return { x: p.x + x * cos + z * sin, z: p.z - x * sin + z * cos }
  })
}

/** The props as solids for `../../walker/` (`buildShapes`). */
export function propColliders(placements: readonly PropPlacement[]): PolyCollider[] {
  return placements.map((p) => ({
    kind: 'poly',
    points: propFootprint(p).map((c) => [c.x, c.z] as const),
    height: PROPS[p.kind].height * (p.scale ?? 1),
  }))
}

/** Takes only what does not stand in something else. */
class Ground {
  readonly placed: PropPlacement[] = []
  private readonly shapes: Point[][] = []

  add(p: PropPlacement, inside: (c: Point) => boolean, pad = 0.06): boolean {
    const shape = propFootprint(p, pad)
    if (!shape.every(inside) || this.shapes.some((s) => polygonsOverlap(s, shape))) return false
    this.placed.push(p)
    this.shapes.push(shape)
    return true
  }
}

export interface MarketStreetOptions {
  seed: number
  /** along z (40 m), centred on the origin */
  length?: number
  /** between the two rows' backs, along x (12 m) */
  width?: number
  /** always left clear down the middle (4.4 m) */
  lane?: number
  /** how much stands between the stalls, 0..1 (0.8) */
  clutter?: number
}

/** Stalls down both sides of a street, facing it, with goods, benches and lanterns between them. */
export function layoutMarketStreet(opts: MarketStreetOptions): PropPlacement[] {
  const length = opts.length ?? 40
  const width = opts.width ?? 12
  const lane = opts.lane ?? 4.4
  const clutter = opts.clutter ?? 0.8
  if (width < lane + 4.6) throw new Error('the street is too narrow for stalls and its lane')
  const rng = makeRng(opts.seed * 6151 + 3)
  const ground = new Ground()
  const inside = (c: Point): boolean => Math.abs(c.z) <= length / 2 && Math.abs(c.x) <= width / 2 && Math.abs(c.x) >= lane / 2
  const between = (a: number, b: number): number => a + (b - a) * rng()
  const small: readonly PropKind[] = ['barrel', 'barrel', 'crates', 'pottery', 'produce', 'produce', 'bench']
  // the stalls first, so a gap is only ever filled round them
  const pitch = 5
  const n = Math.max(1, Math.floor(length / pitch))
  const gaps: { side: number; z: number }[] = []
  for (const side of [-1, 1]) {
    const face = side < 0 ? Math.PI / 2 : -Math.PI / 2
    const shift = side > 0 ? 0.6 : -0.6
    for (let i = 0; i < n; i++) {
      const z = (i + 0.5) * (length / n) - length / 2 + shift
      if (rng() < 0.88) ground.add({ kind: 'market-stall', x: side * (width / 2 - 1.12), z, yaw: face + between(-0.04, 0.04), variant: Math.floor(rng() * 3) }, inside)
      else gaps.push({ side, z })
      gaps.push({ side, z: z + length / n / 2 })
    }
  }
  gaps.forEach(({ side, z }, i) => {
    if (i % 2 === 0) ground.add({ kind: 'street-lantern', x: side * (lane / 2 + 0.45), z, yaw: side < 0 ? 0 : Math.PI, variant: 0 }, inside)
  })
  for (const s of [-1, 1]) ground.add({ kind: 'signpost', x: s * (lane / 2 + 0.6), z: s * (length / 2 - 0.5), yaw: between(-0.4, 0.4), variant: s > 0 ? 1 : 0 }, inside)
  for (const { side, z } of gaps) {
    const face = side < 0 ? Math.PI / 2 : -Math.PI / 2
    for (let k = 0; k < 9; k++) {
      if (rng() > clutter) continue
      const kind = small[Math.floor(rng() * small.length)]
      ground.add({ kind, x: side * between(lane / 2 + 0.5, width / 2 - 0.4), z: z + between(-1, 1), yaw: face + between(-0.35, 0.35), variant: Math.floor(rng() * 4), scale: kind === 'barrel' ? between(0.9, 1.06) : 1 }, inside)
    }
  }
  return ground.placed
}

/** A smith's yard, 9 x 7 m round the origin, open toward +z: hearth, anvil and trough within reach, racks at the back. */
export function layoutForgeYard(opts: { seed: number }): PropPlacement[] {
  const rng = makeRng(opts.seed * 4447 + 11)
  const ground = new Ground()
  const inside = (c: Point): boolean => Math.abs(c.x) <= 4.5 && Math.abs(c.z) <= 3.5
  const between = (a: number, b: number): number => a + (b - a) * rng()
  // the seed mirrors the yard and turns its pieces a little
  const m = rng() < 0.5 ? -1 : 1
  const put = (kind: PropKind, x: number, z: number, yaw = 0, variant = 0): boolean =>
    ground.add({ kind, x: x * m + between(-0.05, 0.05), z: z + between(-0.05, 0.05), yaw: yaw * m + between(-0.05, 0.05), variant }, inside)
  put('coal-hearth', 0, -2.7)
  put('anvil', 0.1, -0.75, 0.25)
  put('quench-trough', 2.2, -1.1, -Math.PI / 2 + 0.1)
  put('weapon-rack', -2.95, -2.7, 0, Math.floor(rng() * 2))
  put('armor-rack', 2.3, -2.95, -0.1)
  put('armor-rack', 3.4, -2.8, -0.3)
  put('street-lantern', -4.1, 2.9, 0, 0)
  put('bench', -3.9, 0, Math.PI / 2, 0)
  for (let k = 0; k < 16; k++) {
    const kind = (['barrel', 'crates', 'barrel'] as const)[Math.floor(rng() * 3)]
    const side = rng() < 0.6 ? 1 : -1
    ground.add({ kind, x: side * m * between(3, 4.1), z: between(-2.4, 3), yaw: between(-0.5, 0.5), variant: Math.floor(rng() * 3) }, inside)
  }
  return ground.placed
}

/** A small square round the well: benches facing it, lanterns at the corners. About 9 m across. */
export function layoutWellSquare(opts: { seed: number }): PropPlacement[] {
  const rng = makeRng(opts.seed * 2221 + 19)
  const out: PropPlacement[] = [{ kind: 'well', x: 0, z: 0, yaw: (rng() - 0.5) * 0.5 }]
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2
    out.push({ kind: 'bench', x: Math.sin(a) * 3.6, z: Math.cos(a) * 3.6, yaw: a + Math.PI, variant: (i + Math.floor(rng() * 2)) % 2 })
    const b = a + Math.PI / 4
    out.push({ kind: 'street-lantern', x: Math.sin(b) * 4.6, z: Math.cos(b) * 4.6, yaw: b + Math.PI / 2, variant: 0 })
  }
  return out
}

/** Move a district: turned by `yaw` about the origin, then set down at (x, z). */
export function movePlacements(list: readonly PropPlacement[], x: number, z: number, yaw = 0, y = 0): PropPlacement[] {
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  return list.map((p) => ({ ...p, x: x + p.x * cos + p.z * sin, z: z - p.x * sin + p.z * cos, y: (p.y ?? 0) + y, yaw: (p.yaw ?? 0) + yaw }))
}
