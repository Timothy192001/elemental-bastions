// The upper wall as numbers, and how a body moves about it (pure: no DOM, no three.js).
//
// One plan says where every deck, stair, parapet, merlon and bastion is. The masonry (`rampartVisuals.ts`), the player's
// feet, the soldiers' ways and the arcs of the shots all read that same plan, so what is seen is what is stood on.
//
// Metres in the base's own frame (`starterBaseLayout`): the War Gate faces +z. Two floors can lie over each other (the
// gate's passage under the gate deck), so a height is always asked for with the feet it is for: `floorAt(x, z, feet)`.
import type { BaseLayout } from '../../layout/index.ts'
import { type BaseCollider, type Shape, buildShapes, moveCircle, slideAlong, touching } from '../../walker/index.ts'

export const RAMPART = {
  /** the wall walk reaches this far over the yard, on corbels: room to run past the archers */
  overhang: 1,
  slab: 0.6,
  parapet: 0.55,
  rail: 0.3,
  railHeight: 1,
  /** the wall between two merlons, and a merlon, above the walk */
  sill: 1.05,
  merlon: 1.95,
  merlonWidth: 1.3,
  merlonPitch: 2.2,
  /** nothing but a shot goes over the outer parapet */
  keepIn: 40,
  bastion: { width: 5.2, depth: 3.2, sill: 0.75, corner: 0.5 },
  stair: { width: 3, run: 11.9, landing: 3, step: 0.2 },
  gate: { clear: 5.8, thickness: 0.3 },
  /** what a foot climbs without a jump, and how tall somebody is */
  step: 0.45,
  body: 1.8,
  /** in the air a wall pushes no faster than this (m a step): coming down beside a rail is a slide, never a snap */
  airPush: 0.1,
} as const

export type WallSide = 'front' | 'back' | 'left' | 'right'
/** Which way is out, as a yaw (0 looks along +z). */
export const SIDE_YAW: Readonly<Record<WallSide, number>> = { front: 0, right: Math.PI / 2, back: Math.PI, left: -Math.PI / 2 }

export interface Area {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** Ground above the ground: level at `y0`, or a ramp from `y0` (low side of `axis`) to `y1`. */
export interface Floor extends Area {
  id: string
  y0: number
  y1: number
  axis: 'x' | 'z' | null
}

/** Something solid. It stops a body between `y0` and `y1`; `top` is how high it really stands (for shots and cameras). */
export interface Block extends Area {
  id: string
  y0: number
  y1: number
  top: number
}

export interface Spot3 {
  x: number
  y: number
  z: number
  yaw: number
}

export interface RampartStair {
  id: string
  material: 'stone' | 'timber'
  side: WallSide
  /** which way it climbs, along x */
  climb: 1 | -1
  ramp: Area
  landing: Area
  /** a step before it in the yard, the middle of its landing, and where that meets the wall walk */
  foot: Spot3
  top: Spot3
  join: Spot3
}

export interface Bastion {
  id: string
  side: WallSide
  area: Area
  /** the middle of its platform, looking out */
  mount: Spot3
}

export interface RampartPlan {
  height: number
  layout: BaseLayout
  floors: readonly Floor[]
  blocks: readonly Block[]
  merlons: readonly (Area & { side: WallSide; y: number })[]
  /** every gap between two merlons: a place to shoot from, an arm's length behind it */
  embrasures: readonly (Spot3 & { side: WallSide })[]
  stairs: readonly RampartStair[]
  bastions: readonly Bastion[]
  /** the middle line of the wall walk: a rectangle with these half sizes */
  ring: { x: number; z: number }
  gate: Area
}

const sideOf = (yaw: number): [number, number] => [Math.round(Math.sin(yaw)), Math.round(Math.cos(yaw))]

/** A box given along a side (`u`) and out from the base's middle (`v`), as an area of the base. */
export function onSide(side: WallSide, u0: number, u1: number, v0: number, v1: number): Area {
  const [ox, oz] = sideOf(SIDE_YAW[side])
  const xs = [u0 * oz + v0 * ox, u1 * oz + v1 * ox]
  const zs = [-u0 * ox + v0 * oz, -u1 * ox + v1 * oz]
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

const spotOn = (side: WallSide, u: number, v: number, y: number, yaw = SIDE_YAW[side]): Spot3 => {
  const [ox, oz] = sideOf(SIDE_YAW[side])
  return { x: u * oz + v * ox, y, z: -u * ox + v * oz, yaw }
}

const has = (a: Area, x: number, z: number, r = 0): boolean => x >= a.minX - r && x <= a.maxX + r && z >= a.minZ - r && z <= a.maxZ + r

export function planRamparts(layout: BaseLayout): RampartPlan {
  const { inner, outer, height: H, gateOpening } = layout.walls
  const R = RAMPART
  const floors: Floor[] = []
  const blocks: Block[] = []
  const merlons: (Area & { side: WallSide; y: number })[] = []
  const embrasures: (Spot3 & { side: WallSide })[] = []
  const stairs: RampartStair[] = []
  const bastions: Bastion[] = []
  const floor = (id: string, a: Area, y0 = H, y1 = y0, axis: Floor['axis'] = null): void => void floors.push({ id, ...a, y0, y1, axis })
  const block = (id: string, a: Area, y0: number, y1: number, top = y1): void => void blocks.push({ id, ...a, y0, y1, top })

  // the walls themselves, whole but for the gate's passage
  for (const s of layout.walls.segments) {
    const xs = s.area.map((p) => p.x)
    const zs = s.area.map((p) => p.z)
    block(`wall-${s.id}`, { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }, 0, H)
  }
  block('gate-vault', gateOpening, R.gate.clear, H)

  const half = { front: outer.maxX, back: outer.maxX, left: outer.maxZ, right: outer.maxZ }
  const out = { front: outer.maxZ, back: -outer.minZ, left: -outer.minX, right: outer.maxX }
  const inn = { front: inner.maxZ, back: -inner.minZ, left: -inner.minX, right: inner.maxX }
  const B = R.bastion

  // where the bastions stand along each side: four look over the approach, two over each flank
  const places: Record<WallSide, number[]> = { front: [-26, -12, 12, 26], back: [], left: [-16, 14], right: [-14, 16] }
  const S = R.stair

  for (const side of ['front', 'back', 'left', 'right'] as const) {
    const long = side === 'front' || side === 'back'
    const edge = inn[side] - R.overhang
    // the long sides own the corners; the short ones run between them
    const u = long ? half[side] : (side === 'left' ? inn.front : inn.back) - R.overhang
    floor(`deck-${side}`, onSide(side, -u, u, edge, out[side]))
    block(`slab-${side}`, onSide(side, -u, u, edge, inn[side]), H - R.slab, H)

    // stairs: beside the War Gate in stone, behind the Citadel in timber
    const gaps: [number, number][] = []
    if (long) {
      for (const way of [-1, 1] as const) {
        const near = side === 'front' ? 11.5 : 13
        const from = way * near
        const to = way * (near + S.run)
        const end = way * (near + S.run + S.landing)
        const lo = Math.min
        const hi = Math.max
        const v0 = edge - S.width
        const id = `stair-${side}-${way < 0 ? 'a' : 'b'}`
        const ramp = onSide(side, lo(from, to), hi(from, to), v0, edge)
        const landing = onSide(side, lo(to, end), hi(to, end), v0, edge)
        // along x the ramp climbs towards larger x when its high end is there
        const climb: 1 | -1 = way * (side === 'front' ? 1 : -1) > 0 ? 1 : -1
        floor(id, ramp, climb > 0 ? 0 : H, climb > 0 ? H : 0, 'x')
        floor(`${id}-landing`, landing)
        block(`${id}-landing`, landing, 0, H)
        // solid under the wall walk, all along the stair
        block(`${id}-fill`, onSide(side, lo(from, end), hi(from, end), edge, inn[side]), 0, H)
        // the balustrade climbs with the steps: in pieces, each as high as its high end
        const n = 10
        for (let i = 0; i < n; i++) {
          const a = from + ((to - from) * i) / n
          const b = from + ((to - from) * (i + 1)) / n
          block(`${id}-side-${i}`, onSide(side, lo(a, b), hi(a, b), v0, v0 + R.rail), 0, (H * (i + 1)) / n + R.railHeight)
        }
        block(`${id}-rail`, onSide(side, lo(to, end), hi(to, end), v0, v0 + R.rail), 0, H + R.railHeight)
        block(`${id}-end`, onSide(side, lo(end, end - way * R.rail), hi(end, end - way * R.rail), v0, edge), 0, H + R.railHeight)
        gaps.push([lo(to, end - way * R.rail), hi(to, end - way * R.rail)])
        const midV = v0 + R.rail + (S.width - R.rail) / 2
        const walk = (edge + R.rail + out[side] - R.parapet) / 2
        const up = SIDE_YAW[side] + (way * Math.PI) / 2
        stairs.push({
          id,
          material: side === 'front' ? 'stone' : 'timber',
          side,
          climb,
          ramp,
          landing,
          foot: spotOn(side, from - way * 0.9, midV, 0, up),
          top: spotOn(side, (to + end) / 2, midV, H, SIDE_YAW[side]),
          join: spotOn(side, (to + end) / 2, walk, H, SIDE_YAW[side]),
        })
      }
    }
    // the rail over the yard, open at the landings (and at the corners, where the sides' own walk begins)
    const railEnd = long ? inn.right - R.overhang : u
    let at = -railEnd
    gaps.sort((a, b) => a[0] - b[0])
    for (const [a, b] of [...gaps, [railEnd, railEnd] as [number, number]]) {
      if (a - at > 0.01) block(`rail-${side}-${at.toFixed(1)}`, onSide(side, at, a, edge, edge + R.rail), H - R.slab, H + R.railHeight)
      at = b
    }

    // the outer parapet, open where a bastion joins
    const pu = long ? u : u + R.overhang + layout.walls.thickness - R.parapet
    let from = -pu
    const face = out[side]
    for (const c of [...places[side], Infinity]) {
      const to = Math.min(pu, c - B.width / 2)
      block(`parapet-${side}-${from.toFixed(1)}`, onSide(side, from, to, face - R.parapet, face), H, H + R.keepIn, H + R.sill)
      const n = Math.max(1, Math.round((to - from) / R.merlonPitch))
      const pitch = (to - from) / n
      for (let i = 0; i < n; i++) {
        const m = from + (i + 0.5) * pitch
        merlons.push({ side, y: H, ...onSide(side, m - R.merlonWidth / 2, m + R.merlonWidth / 2, face - R.parapet, face) })
        if (i > 0) embrasures.push({ side, ...spotOn(side, m - pitch / 2, face - R.parapet - 0.5, H) })
      }
      from = c + B.width / 2
    }

    places[side].forEach((c, i) => {
      const id = `bastion-${side}-${i + 1}`
      const a = c - B.width / 2
      const b = c + B.width / 2
      const v1 = face + B.depth
      const area = onSide(side, a, b, face, v1)
      floor(id, area)
      block(id, area, 0, H)
      const lip = (name: string, l: Area): void => block(`${id}-${name}`, l, H, H + R.keepIn, H + B.sill)
      lip('lip', onSide(side, a, b, v1 - R.parapet, v1))
      lip('lip-a', onSide(side, a, a + R.parapet, face, v1 - R.parapet))
      lip('lip-b', onSide(side, b - R.parapet, b, face, v1 - R.parapet))
      for (const [l, r] of [[a, a + B.corner], [b - B.corner, b]])
        merlons.push({ side, y: H, ...onSide(side, l, r, v1 - R.parapet, v1) })
      bastions.push({ id, side, area, mount: spotOn(side, c, face + 1.35, H) })
    })
  }

  return {
    height: H,
    layout,
    floors,
    blocks,
    merlons,
    embrasures,
    stairs,
    bastions,
    ring: {
      x: (inn.right - R.overhang + R.rail + out.right - R.parapet) / 2,
      z: (inn.front - R.overhang + R.rail + out.front - R.parapet) / 2,
    },
    gate: gateOpening,
  }
}

const rampHeight = (f: Floor, x: number, z: number): number => {
  if (!f.axis) return f.y0
  const k = f.axis === 'x' ? (x - f.minX) / (f.maxX - f.minX) : (z - f.minZ) / (f.maxZ - f.minZ)
  return f.y0 + (f.y1 - f.y0) * Math.max(0, Math.min(1, k))
}

type Solid = { shape: Shape; y0: number; y1: number; top: number }

export interface SpaceOptions {
  /** the ground outside and in the yard (left out: flat at 0) */
  ground?: (x: number, z: number) => number
  /** what else stands about: buildings of the base and other modules' boxes */
  colliders?: readonly BaseCollider[]
}

/** The place itself: heights, what is in the way at a height, and moving through it. */
export class RampartSpace {
  readonly plan: RampartPlan
  readonly ground: (x: number, z: number) => number
  private readonly own: Solid[]
  private extra: Solid[] = []
  private readonly gateShut: Solid
  private readonly gateLeaves: Solid[]
  /** 0 shut .. 1 wide open */
  gateOpen = 0
  /** open, or about to be: ways are planned through it */
  gateWay = false
  private readonly near: Shape[] = []
  private readonly all: Solid[] = []
  private seen: { feet: number; open: boolean; extra: Solid[]; list: Shape[] } | null = null

  constructor(plan: RampartPlan, o: SpaceOptions = {}) {
    this.plan = plan
    this.ground = o.ground ?? (() => 0)
    const solid = (b: Omit<Block, 'id'>): Solid => ({ shape: buildShapes([{ kind: 'box', ...b }])[0], y0: b.y0, y1: b.y1, top: b.top })
    this.own = plan.blocks.map(solid)
    const g = plan.gate
    const mid = (g.minZ + g.maxZ) / 2
    const leaf = g.maxX - g.minX
    const t = RAMPART.gate.thickness
    const clear = RAMPART.gate.clear
    this.gateShut = solid({ ...g, minZ: mid - t / 2, maxZ: mid + t / 2, y0: 0, y1: clear, top: clear })
    this.gateLeaves = [
      solid({ minX: g.minX, maxX: g.minX + t, minZ: mid - leaf / 2, maxZ: mid, y0: 0, y1: clear, top: clear }),
      solid({ minX: g.maxX - t, maxX: g.maxX, minZ: mid - leaf / 2, maxZ: mid, y0: 0, y1: clear, top: clear }),
    ]
    this.setColliders(o.colliders ?? [])
  }

  setColliders(colliders: readonly BaseCollider[]): void {
    this.extra = buildShapes(colliders).map((shape) => ({ shape, y0: -Infinity, y1: shape.height, top: shape.height }))
  }

  get gatePassable(): boolean {
    return this.gateOpen >= 0.7
  }

  /** The floor for somebody whose feet are at `feet`: the highest they could be standing on. */
  floorAt(x: number, z: number, feet: number): number {
    let best = this.ground(x, z)
    for (const f of this.plan.floors) {
      if (!has(f, x, z)) continue
      const y = rampHeight(f, x, z)
      if (y > best && y <= feet + RAMPART.step) best = y
    }
    return best
  }

  /** Up on the walk, a bastion or the upper half of a stair. */
  isUp(feet: number): boolean {
    return feet > this.plan.height * 0.5
  }

  /** Every solid as it stands, in one list used again by the next call: asked several times a frame, by every shot too. */
  private solids(open = this.gatePassable): readonly Solid[] {
    const { all } = this
    all.length = 0
    for (const s of this.own) all.push(s)
    for (const s of this.extra) all.push(s)
    if (open) for (const s of this.gateLeaves) all.push(s)
    else all.push(this.gateShut)
    return all
  }

  /** What stops a body whose feet are at `feet`. The list is used again by the next call. */
  shapesAt(feet: number, x?: number, z?: number, reach = 4, open = this.gatePassable): readonly Shape[] {
    this.near.length = 0
    for (const s of this.solids(open)) {
      if (feet + RAMPART.step >= s.y1 || feet + RAMPART.body <= s.y0) continue
      const b = s.shape
      if (x !== undefined && z !== undefined && (x < b.minX - reach || x > b.maxX + reach || z < b.minZ - reach || z > b.maxZ + reach)) continue
      this.near.push(b)
    }
    return this.near
  }

  /** The same solids for a camera behind somebody at `feet`: by how high they really stand, seen from there. */
  cameraShapes(feet: number): Shape[] {
    // (the same list while they stay as high as they were: along a walk it would be some hundred copies a frame)
    const { seen, extra, gatePassable: open } = this
    if (seen && seen.feet === feet && seen.open === open && seen.extra === extra) return seen.list
    const list: Shape[] = []
    for (const s of this.solids()) if (s.top > feet && s.y0 < feet + 2.2) list.push({ ...s.shape, height: s.top - feet })
    this.seen = { feet, open, extra, list }
    return list
  }

  /** Is a point inside masonry (merlons counted, the bodies' invisible limits not). */
  solidAt(x: number, y: number, z: number): boolean {
    for (const s of this.solids()) if (y >= s.y0 && y < s.top && has(s.shape, x, z)) return true
    for (const m of this.plan.merlons) if (y >= m.y && y < m.y + RAMPART.merlon && has(m, x, z)) return true
    return false
  }

  move(x: number, z: number, feet: number, dx: number, dz: number, r: number, inAir = false): { x: number; z: number } {
    const to = moveCircle(this.shapesAt(feet, x, z), x, z, dx, dz, r)
    if (!inAir) return to
    const px = to.x - x - dx
    const pz = to.z - z - dz
    const push = Math.hypot(px, pz)
    const most = RAMPART.airPush + Math.hypot(dx, dz)
    if (push <= most) return to
    return { x: x + dx + (px * most) / push, z: z + dz + (pz * most) / push }
  }

  /** `vx, vz` with what goes into the walls taken out. */
  slide(x: number, z: number, feet: number, vx: number, vz: number, r: number): [number, number] {
    return slideAlong(vx, vz, touching(this.shapesAt(feet, x, z), x, z, r))
  }

  /** The nearest point at which something on the ground is clear of the walls (an aim laid on the masonry). */
  clearGround(x: number, z: number, r: number, open = this.gatePassable): { x: number; z: number } {
    return moveCircle(this.shapesAt(this.ground(x, z), x, z, r + 4, open), x, z, 0, 0, r)
  }
}
