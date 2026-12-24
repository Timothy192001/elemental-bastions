// A straight run of fortress wall. In its own frame it runs along x with its middle at the origin; +z is outside.
import type { FactionId } from '../../core/index.ts'
import type { V2, Warp } from './kit.ts'
import { arrowLoop, banner, CAP, crack, CUT, grey, IRON, lantern, merlon, MERLON, rubble, smallDoor, solidBox, STONE, WOOD, type Site } from './parts.ts'

export const WALL = {
  height: 7,
  thickness: 3,
  /** How high the parapet stands over the walk, and its thickness; merlons stand on it. */
  parapet: 1.05,
  parapetDepth: MERLON.depth,
  kerb: 0.28,
  stairWidth: 1.5,
  minLength: 2,
  minHeight: 4,
  minThickness: 2,
} as const

export type StairSide = 'none' | 'start' | 'end'

export interface WallSpec {
  length: number
  /** From the yard to the wall walk; the battlements stand above it. */
  height: number
  thickness: number
  /** Which end of the wall the inner stair's foot is at. */
  stairs: StairSide
  /** Metres between buttresses. */
  buttressSpacing: number
  banners: boolean
}

/** Steps of a stair up `height`, or null where `length` is too short for one people can climb. */
export function stairPlan(height: number, length: number): { steps: number; tread: number; rise: number; run: number } | null {
  const steps = Math.ceil(height / 0.25)
  const tread = Math.min(0.34, (length - 2) / steps)
  if (tread < 0.25) return null
  return { steps, tread, rise: height / steps, run: steps * tread }
}

/** Shot-pocked stone: a few bites out of the outer face, broken stone paler, soot above. */
function battering(site: Site, spec: WallSpec): Warp {
  const { rnd } = site
  const n = Math.max(2, Math.round(spec.length / 4))
  const face = spec.thickness / 2
  const bites = Array.from({ length: n }, (_, i) => ({
    x: -spec.length / 2 + (spec.length * (i + 0.2 + rnd() * 0.6)) / n,
    y: 1.4 + rnd() * (spec.height - 3),
    r: 0.6 + rnd() * 0.8,
    deep: 0.16 + rnd() * 0.22,
  }))
  const edge = spec.length / 2 - 0.3
  return (x, y, z, out) => {
    let cut = 0
    let shade = 1
    if (z > face - 0.6 && y < spec.height + 0.2 && Math.abs(x) < edge) {
      for (const b of bites) {
        const d = Math.hypot(x - b.x, y - b.y) / b.r
        if (d < 1) cut = Math.max(cut, b.deep * (1 - d * d))
        const soot = Math.hypot(x - b.x, (y - b.y - b.r * 0.9) * 0.6) / (b.r * 1.7)
        if (soot < 1) shade = Math.min(shade, 0.42 + 0.58 * soot * soot)
      }
    }
    out.x = x
    out.y = y
    out.z = z - cut
    out.shade = shade
  }
}

/** A buttress against the outer face, standing out from z = `foot`. */
function buttress(site: Site, x: number, spec: WallSpec, foot: number, strong: boolean): void {
  const { kit, theme } = site
  const H = spec.height
  const up = foot - 0.3
  kit.at(x, 0, 0, 0, () => {
    if (theme.buttress === 'columns') {
      // three basalt columns of uneven height, hooped with iron
      const cols: readonly [number, number, number][] = [[-0.5, 0.72, 0.36], [0.5, 0.64, 0.36], [0, 0.86, 0.42]]
      cols.forEach(([cx, tall, r], i) => {
        const top = H * tall
        kit.at(cx, 0, up + 0.3 + (i === 2 ? 0.28 : 0), i * 0.3, () => kit.drum(STONE, [[r + 0.08, 0], [r, 0.7], [r, top], [r * 0.7, top + 0.16], [0, top + 0.26]], 6, 1.6))
      })
      for (const y of strong ? [0.18, 0.38, 0.57] : [0.24, 0.55]) kit.block(IRON, 0, H * y, up + 0.42, 1.82, 0.16, 1.3, 0.05)
      return
    }
    if (theme.buttress === 'rounded') {
      kit.at(0, 0, up, 0, () => {
        kit.drum(STONE, [[0.95, 0], [0.95, 0.8], [0.72, 1.15], [0.66, H - 1.5]], 14, 1.5)
        kit.drum(CUT, [[0.66, H * 0.5], [0.76, H * 0.5 + 0.06], [0.76, H * 0.5 + 0.2], [0.66, H * 0.5 + 0.26]], 14)
        kit.drum(CAP, [[0.66, H - 1.55], [0.82, H - 1.5], [0.82, H - 1.34], [0.5, H - 0.98], [0, H - 0.72]], 14)
      })
      return
    }
    const w = theme.buttress === 'fin' ? 0.62 : strong ? 1.5 : 1.25
    const steps: readonly V2[] =
      theme.buttress === 'fin'
        ? [[up - 0.1, 0], [foot + 1.05, 0], [foot + 0.92, H * 0.22], [up + 0.12, H - 1.15], [up - 0.1, H - 1.15]]
        : [
            [up - 0.1, 0], [foot + 0.95, 0], [foot + 0.95, 0.7], [foot + 0.82, 0.9], [foot + 0.8, H * 0.38], [foot + 0.42, H * 0.46],
            [foot + 0.4, H * 0.66], [up + 0.04, H - 1.2], [up - 0.1, H - 1.2],
          ]
    kit.sweep(STONE, steps, -w / 2, w / 2, 1.2)
    // weathered cut-stone slopes, and a string where the plinth ends
    if (theme.buttress === 'stepped') {
      kit.sweep(CAP, [[foot + 0.88, H * 0.38 - 0.06], [foot + 0.88, H * 0.38 + 0.03], [foot + 0.42, H * 0.46 + 0.1], [foot + 0.38, H * 0.46]], -w / 2 - 0.05, w / 2 + 0.05, 9)
      kit.sweep(CAP, [[foot + 0.48, H * 0.66 - 0.06], [foot + 0.48, H * 0.66 + 0.03], [up + 0.06, H - 1.1], [up, H - 1.2]], -w / 2 - 0.05, w / 2 + 0.05, 9)
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) kit.piece('quoin', s * (w / 2 - 0.12), 1.15 + i * 0.52, foot + 0.76, 0, [i % 2 ? 0.34 : 0.5, 0.42, 0.22], grey(site.rnd, 0.82, 1))
    } else {
      kit.block(CAP, 0, H * 0.22 - 0.05, foot + 0.46, w + 0.12, 0.12, 1.02, 0.03)
    }
  })
}

/** The timber fighting gallery of a fortified wall: brackets, a jettied floor, plank front with slots, pent roof. */
function hoarding(site: Site, x0: number, x1: number, spec: WallSpec): void {
  const { kit, rnd } = site
  const H = spec.height
  const face = spec.thickness / 2
  const out = face + 1.15
  const front = H + 2.25
  const bays = Math.max(2, Math.round((x1 - x0) / 1.7))
  for (let i = 0; i <= bays; i++) {
    const x = x0 + ((x1 - x0) * i) / bays
    kit.block(WOOD('z'), x, H - 0.34, face + 0.45, 0.2, 0.22, 1.7, 0.03)
    kit.bar(WOOD('y'), [[x, H - 1.35, face - 0.18], [x, H - 0.3, out - 0.15]], 0.1, 4)
    kit.block(WOOD('y'), x, H - 0.1, out, 0.18, 2.3, 0.18, 0.025)
    kit.bar(WOOD('z'), [[x, front + 0.98, face - 1.05], [x, front - 0.06, out + 0.42]], 0.09, 4)
    kit.block(WOOD('y'), x, H, face - 0.72, 0.16, 3.08, 0.16, 0.025)
  }
  kit.block(WOOD('x', 0xd8d0c8), (x0 + x1) / 2, H - 0.13, face + 0.62, x1 - x0 + 0.3, 0.09, 1.25, 0.02)
  const n = Math.round((x1 - x0) / 0.27)
  for (let i = 0; i < n; i++) {
    const x = x0 + ((i + 0.5) * (x1 - x0)) / n
    const w = (x1 - x0) / n - 0.014
    const c = grey(rnd, 0.72, 1)
    // every fourth pair of boards stops short: the shooting slots
    const low = i % 4 === 2 ? 1.05 : 1.98 + rnd() * 0.06
    kit.block(WOOD('y', c), x, H - 0.24 - rnd() * 0.08, out + 0.11, w, low, 0.05, 0.01)
  }
  // the pent roof's boards, lapped like clinker
  for (let i = 0; i < 6; i++) {
    const t = i / 6
    kit.at((x0 + x1) / 2, front - 0.02 + t * 1.08, out + 0.44 - t * 1.72, 0, () => kit.block(WOOD('x', grey(rnd, 0.7, 0.95)), 0, 0.05, -0.16, x1 - x0 + 0.5, 0.05, 0.42, 0.012), 0.5)
  }
}

export function drawWall(site: Site, spec: WallSpec): void {
  const { kit, rnd, tier } = site
  const { length: L, height: H, thickness: T } = spec
  const x0 = -L / 2
  const x1 = L / 2
  const hz = T / 2
  const up = hz - 0.3
  const top = H + WALL.parapet
  const inner = -hz
  const recess = inner + 0.26

  // The body: battered plinth, upright face, jettied parapet; within, a face set back behind piers and arches.
  const section: V2[] = [
    [inner, 0], [hz, 0], [hz, 0.75], [up + 0.04, 1.2], [up, H - 0.95], [hz, H - 0.4], [hz, top], [hz - WALL.parapetDepth, top], [hz - WALL.parapetDepth, H],
    [inner, H], [inner, H - 0.55], [recess, H - 0.6], [recess, 0.62], [inner, 0.5],
  ]
  kit.battered(tier === 'scuffed' ? battering(site, spec) : null, () => kit.sweep(STONE, section, x0, x1, tier === 'scuffed' ? 0.55 : 1.4))

  // String courses and copings.
  const string = (y: number, z: number, d: number): void =>
    kit.sweep(CUT, [[z - 0.1, y], [z + d * 0.6, y], [z + d, y + 0.07], [z + d, y + 0.15], [z, y + 0.24], [z - 0.1, y + 0.24]], x0, x1, 2)
  if (tier !== 'scuffed') string(H * 0.56, up, 0.11)
  string(1.12, up, 0.13)
  kit.sweep(CAP, [[hz - WALL.parapetDepth - 0.05, top - 0.02], [hz + 0.07, top - 0.02], [hz + 0.07, top + 0.06], [hz - 0.02, top + 0.11], [hz - WALL.parapetDepth + 0.02, top + 0.11], [hz - WALL.parapetDepth - 0.05, top + 0.06]], x0, x1, 2)
  kit.sweep(CUT, [[inner - 0.09, H - 0.5], [inner + 0.02, H - 0.5], [inner + 0.02, H - 0.02], [inner - 0.09, H - 0.02], [inner - 0.13, H - 0.12], [inner - 0.13, H - 0.3]], x0, x1, 2)

  // Corbels under the parapet.
  const nc = Math.max(2, Math.round(L / 1.05))
  for (let i = 0; i < nc; i++) kit.piece('corbel', x0 + ((i + 0.5) * L) / nc, H - 0.4, up - 0.02, 0, [1, 1, 1], grey(rnd, 0.82, 1))

  // Merlons: half a gap at each end, so the next wall carries on the rhythm.
  const nm = Math.max(1, Math.round(L / 1.95))
  const pitch = L / nm
  for (let i = 0; i < nm; i++) merlon(site, x0 + (i + 0.5) * pitch, top + 0.08, hz - WALL.parapetDepth / 2, 0, pitch / 1.95, i % 2 === 0)

  // Buttresses in the middle of their bays, arrow loops between them.
  const nb = Math.max(1, Math.round(L / (tier === 'fortified' ? spec.buttressSpacing * 0.7 : spec.buttressSpacing)))
  const bay = L / nb
  for (let i = 0; i < nb; i++) {
    const x = x0 + (i + 0.5) * bay
    if (L >= 4) {
      buttress(site, x, spec, hz, tier === 'fortified')
      solidBox(site, `buttress-${i + 1}`, 'buttress', [x - 0.95, x + 0.95], [0, H - 1], [hz, hz + 1.05])
    }
    for (const s of bay > 5 ? [-0.27, 0.27] : bay > 3 && i < nb - 1 ? [0.5] : []) kit.at(x + s * bay, H * 0.56 + 0.32, up + 0.005, 0, () => arrowLoop(kit, (i + (s > 0 ? 1 : 0)) % 2 === 0))
    // a few bonding stones left proud of the face
    for (let k = 0; k < 5; k++) {
      const bx = x + (rnd() - 0.5) * bay * 0.94
      const by = 1.7 + Math.floor(rnd() * (H - 3.4) * 2) / 2
      if (Math.abs(bx - x) < 1.1) continue
      kit.piece('quoin', bx, by, up, 0, [0.36 + rnd() * 0.36, 0.34, 0.12], grey(rnd, 0.74, 0.98))
    }
  }

  // The yard side: piers carrying blind arches, with lanterns, and banners in some of the bays.
  const na = Math.max(1, Math.round(L / 4))
  const arch = L / na
  const pier = 0.42
  const stair = spec.stairs === 'none' ? null : stairPlan(H, L)
  for (let i = 0; i < na; i++) {
    const cx = x0 + (i + 0.5) * arch
    const a = arch / 2 - pier
    const spring = H * 0.56
    const rise = Math.min(H - 0.75 - spring, a)
    const cuts = kit.lite ? 8 : 12
    const curve: V2[] = Array.from({ length: cuts + 1 }, (_, k) => [cx - Math.cos((Math.PI * k) / cuts) * a, spring + Math.sin((Math.PI * k) / cuts) * rise] as const)
    // drawn from behind, so x is mirrored
    kit.at(0, 0, recess, Math.PI, () => {
      const flip = (p: V2): V2 => [-p[0], p[1]]
      const l = cx - arch / 2
      const r = cx + arch / 2
      kit.slab(STONE, [[l, 0.55], [cx - a, 0.55], ...curve, [cx + a, 0.55], [r, 0.55], [r, H - 0.56], [l, H - 0.56]].map((p) => flip(p as unknown as V2)), -0.02, 0.26, 0.035, [], false)
      // the arch's ring of cut stones, and imposts
      for (let k = 0; k < cuts; k++) {
        const p = curve[k]
        const q = curve[k + 1]
        const grow = (v: V2): V2 => [cx + (v[0] - cx) * (1 + 0.3 / a), spring + (v[1] - spring) * (1 + 0.3 / rise)]
        kit.slab({ slot: 'dressed', color: k % 2 ? 0xffffff : 0xdedede }, [p, q, grow(q), grow(p)].map(flip), 0.2, k === cuts / 2 - 1 || k === cuts / 2 ? 0.33 : 0.3, 0.02, [], false)
      }
      for (const s of [-1, 1]) kit.block(CUT, -(cx + s * (a + pier / 2 - 0.02)), spring - 0.2, 0.15, pier + 0.06, 0.2, 0.34, 0.03)
    })
    const behindStair = stair !== null && (spec.stairs === 'start' ? cx - x0 < stair.run + 1.6 + a : x1 - cx < stair.run + 1.6 + a)
    if (behindStair) continue
    if (i > 0) kit.at(cx - arch / 2, 3, inner, Math.PI, () => lantern(kit))
    if (spec.banners && i % 2 === 1) kit.at(cx, H * 0.82, recess, Math.PI, () => banner(site, Math.min(1.3, a), H * 0.52))
  }

  // Kerb along the yard edge of the walk, left open at the head of the stair.
  const kerb = (a: number, b: number): void => {
    if (b - a > 0.2) kit.sweep(CUT, [[inner, H - 0.01], [inner + WALL.kerb, H - 0.01], [inner + WALL.kerb, H + 0.34], [inner + WALL.kerb - 0.05, H + 0.4], [inner + 0.05, H + 0.4], [inner, H + 0.34]], a, b, 2)
  }
  if (stair) {
    const from = spec.stairs === 'start' ? x0 + 0.35 : x1 - 0.35
    const s = spec.stairs === 'start' ? 1 : -1
    drawStair(site, from, s, stair, spec)
    const head = from + s * (stair.run + 0.65)
    kerb(x0, head - 0.65)
    kerb(head + 0.65, x1)
  } else kerb(x0, x1)

  if (tier === 'scuffed') {
    rubble(site, x0 + 0.3, x1 - 0.3, hz, Math.round(L * 1.3))
    for (let i = 0; i < Math.round(L / 6) + 1; i++) kit.at(x0 + 0.8 + rnd() * (L - 1.6), 1.4, up + 0.02, 0, () => crack(site, 1.4 + rnd() * (H - 4.4)))
  }
  if (tier === 'fortified') {
    for (const y of [H * 0.4, H * 0.78]) {
      kit.block(IRON, 0, y, up + 0.02, L, 0.2, 0.07, 0.02)
      const ns = Math.round(L / 0.8)
      for (let i = 0; i < ns; i++) kit.piece('stud', x0 + ((i + 0.5) * L) / ns, y + 0.1, up + 0.054, 0, [1.3, 1.3, 1.3], 0xffffff, Math.PI / 2)
    }
    if (L >= 6) hoarding(site, -Math.min(3.4, L * 0.3), Math.min(3.4, L * 0.3), spec)
  }

  solidBox(site, 'wall', 'wall', [x0, x1], [0, top], [inner, hz])
  site.walkways.push({ id: 'walk', kind: 'deck', from: { x: x0, y: H, z: (inner + WALL.kerb + hz - WALL.parapetDepth) / 2 }, to: { x: x1, y: H, z: (inner + WALL.kerb + hz - WALL.parapetDepth) / 2 }, width: T - WALL.kerb - WALL.parapetDepth })
}

/** The inner stair: a solid flight against the wall, climbing along x (`s` = 1 or -1), with a store under its head. */
function drawStair(site: Site, from: number, s: number, plan: NonNullable<ReturnType<typeof stairPlan>>, spec: WallSpec): void {
  const { kit } = site
  const { steps, tread, rise, run } = plan
  const H = spec.height
  const inner = -spec.thickness / 2
  const wide = WALL.stairWidth
  const landing = 1.3
  const end = run + landing
  // drawn facing the yard: x mirrored for flights climbing towards +x
  const X = (v: number): number => -(from + s * v)
  kit.at(0, 0, inner, Math.PI, () => {
    const outline: V2[] = [[0, -0.05]]
    outline.push([end, -0.05], [end, H - 0.06])
    for (let i = steps - 1; i >= 0; i--) outline.push([i * tread, (i + 1) * rise - 0.06], [i * tread, i === 0 ? -0.05 : i * rise - 0.06])
    outline.pop()
    kit.slab(STONE, outline.map(([x, y]) => [X(x), y] as const), -0.02, wide - 0.05, 0.02, [], false)
    for (let i = 0; i < steps; i++) kit.block({ slot: 'dressed', color: grey(site.rnd, 0.8, 1) }, X((i + 0.5) * tread - 0.02), (i + 1) * rise - 0.075, wide / 2, tread + 0.06, 0.08, wide + 0.02, 0.02)
    kit.block(CUT, X(run + landing / 2), H - 0.08, wide / 2, landing + 0.08, 0.09, wide + 0.06, 0.02)
    // rail: iron posts in the outer edge under a timber hand rail, ending in a newel
    const post = (x: number, y: number): void => kit.bar(IRON, [[X(x), y, wide - 0.1], [X(x), y + 0.92, wide - 0.1]], 0.02, 4)
    for (let i = 1; i < steps; i += 4) post((i + 0.5) * tread, (i + 1) * rise)
    for (const x of [run + 0.1, run + landing - 0.1]) post(x, H)
    kit.bar(WOOD('x'), [[X(tread), 2 * rise + 0.72, wide - 0.1], [X(run), H + 0.92, wide - 0.1], [X(end - 0.05), H + 0.92, wide - 0.1], [X(end - 0.05), H + 0.92, 0.05]], 0.045, 6)
    kit.block(CUT, X(0.12), -0.05, wide - 0.12, 0.3, 1.25, 0.3, 0.04)
    kit.block(CAP, X(0.12), 1.2, wide - 0.12, 0.38, 0.12, 0.38, 0.05)
    if (H > 4.5) kit.at(X(run - 0.5), 0, wide - 0.05, 0, () => smallDoor(kit, 1.15, 2.15))
    kit.at(X(run - 1.6), 2.5, wide - 0.05, 0, () => lantern(kit))
  })
  const a = Math.min(from, from + s * end)
  const b = Math.max(from, from + s * end)
  solidBox(site, 'stair', 'stair', [a, b], [0, H], [inner - wide, inner])
  const z = inner - wide / 2
  site.walkways.push({ id: 'stair', kind: 'stair', from: { x: from, y: 0, z }, to: { x: from + s * run, y: H, z }, width: wide })
}

export function checkWall(spec: WallSpec, faction: FactionId): void {
  const bad = (what: string, v: number, least: number): void => {
    if (!(v >= least) || !Number.isFinite(v)) throw new RangeError(`${faction} wall: ${what} must be at least ${least} m, not ${v}`)
  }
  bad('wallLength', spec.length, WALL.minLength)
  bad('height', spec.height, WALL.minHeight)
  bad('thickness', spec.thickness, WALL.minThickness)
  bad('buttressSpacing', spec.buttressSpacing, 3)
  if (spec.stairs !== 'none' && !stairPlan(spec.height, spec.length)) {
    throw new RangeError(`${faction} wall: ${spec.length} m is too short for a stair ${spec.height} m high`)
  }
}
