// Where every piece of a fortification stands, as plain numbers. Pure: nothing here draws.
// Metres; the War Gate looks out along +z, and yaw 0 is +z (yaw = atan2(x, z)), as in `src/bases/layout/`.
// A piece's own frame: x along the wall, z outward from the wall's inner face, y up.
import { FACTION_IDS, makeRng, type FactionId } from '../../core/index.ts'
import { getFortificationSpecs, type FortTier, type FortificationSpecs } from './specs.ts'

export interface FortPlanOptions {
  tier: number
  faction: FactionId
  /** Whole number: the same one always gives the same ring. */
  seed: number
  /** The clear ground inside, middle to inner face. Walls only ever grow outward from it. */
  halfWidth?: number
  halfDepth?: number
}

export const FORT_PLAN = {
  /** The starter base's own clear ground. */
  halfWidth: 37,
  halfDepth: 40,
  /** Smaller than this and a tier 5 gatehouse leaves no whole bays beside it. */
  least: 34,
  bay: 8,
  bayVariants: 3,
} as const

export type SideId = 'front' | 'right' | 'back' | 'left'

export interface Placed {
  x: number
  z: number
  yaw: number
}

export interface BayPlace extends Placed {
  side: SideId
  variant: number
  /** Stretch along the wall, so whole bays fill a run. */
  stretch: number
  /** Brightness of its stone, about 1. */
  tone: number
}

export type TowerRole = 'watch' | 'battery' | 'corner'

export interface TowerPlace extends Placed {
  id: string
  role: TowerRole
  half: number
  platform: number
  tone: number
}

export interface Hardpoint extends Placed {
  id: string
  /** Height of the turret's foot. */
  y: number
}

export interface BannerPlace extends Placed {
  /** Its top edge, and its size. */
  y: number
  width: number
  height: number
  /** Where in its sway it starts. */
  phase: number
}

export interface FortSolid {
  id: string
  kind: 'wall' | 'tower' | 'gatehouse' | 'gate'
  /** A convex outline. */
  area: readonly { x: number; z: number }[]
  height: number
}

/** A stretch of wall walk defenders can stand on. */
export interface WallWalk {
  side: SideId
  from: { x: number; z: number }
  to: { x: number; z: number }
  y: number
  width: number
}

export interface FortificationPlan {
  specs: FortificationSpecs
  seed: number
  halfWidth: number
  halfDepth: number
  /** The furthest any part reaches from the middle, along x and z. */
  outer: { x: number; z: number }
  gate: Placed
  bays: readonly BayPlace[]
  towers: readonly TowerPlace[]
  hardpoints: readonly Hardpoint[]
  banners: readonly BannerPlace[]
  walks: readonly WallWalk[]
  /** The gate's own opening is the one of kind 'gate': it only stops anyone while the gate is shut. */
  solids: readonly FortSolid[]
}

interface Side extends Placed {
  id: SideId
  runs: [number, number][]
}

/** A point of a side's own frame, in the ring's. */
function out(s: Placed, along: number, away: number): { x: number; z: number } {
  const c = Math.cos(s.yaw)
  const n = Math.sin(s.yaw)
  return { x: s.x + along * c + away * n, z: s.z - along * n + away * c }
}

/** How far a tower's middle stands out from the wall's inner face: its spread foot never reaches the ground inside. */
export function towerOffset(half: number): number {
  return half * 1.14
}

/** The same for a corner, along both walls: a round one may reach in behind them, a square one may not. */
export function cornerOffset(half: number, sides: number): number {
  return half * (sides === 4 ? 1.14 : 0.86)
}

function ringOutline(x: number, z: number, half: number, sides: number, yaw: number): { x: number; z: number }[] {
  const n = Math.min(sides, 8)
  const r = half / Math.cos(Math.PI / n)
  return Array.from({ length: n }, (_, i) => {
    const a = yaw + ((i + 0.5) / n) * Math.PI * 2
    return { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r }
  })
}

export function planFortification(o: FortPlanOptions): FortificationPlan {
  const specs = getFortificationSpecs(o.tier, o.faction)
  const tier: FortTier = specs.tier
  const W = Math.max(FORT_PLAN.least, o.halfWidth ?? FORT_PLAN.halfWidth)
  const D = Math.max(FORT_PLAN.least, o.halfDepth ?? FORT_PLAN.halfDepth)
  const rnd = makeRng(Math.imul(o.seed | 0, 2654435761) + FACTION_IDS.indexOf(o.faction) * 97 + tier * 13)
  const { wall, gate, tower, corner } = specs
  const { sides } = specs.style
  const co = cornerOffset(corner.half, sides)

  // Every run stops at the inner corner; a pier there, part of the corner tower's shape, joins it to the next.
  const frames: Side[] = [
    { id: 'front', x: 0, z: D, yaw: 0, runs: [[-W, -gate.half], [gate.half, W]] },
    { id: 'right', x: W, z: 0, yaw: Math.PI / 2, runs: [[-D, D]] },
    { id: 'back', x: 0, z: -D, yaw: Math.PI, runs: [[-W, W]] },
    { id: 'left', x: -W, z: 0, yaw: -Math.PI / 2, runs: [[-D, D]] },
  ]

  const bays: BayPlace[] = []
  const towers: TowerPlace[] = []
  const hardpoints: Hardpoint[] = []
  const banners: BannerPlace[] = []
  const walks: WallWalk[] = []
  const solids: FortSolid[] = []
  const tone = (): number => 0.93 + rnd() * 0.12

  const addTower = (id: string, role: TowerRole, x: number, z: number, yaw: number, half: number, platform: number): void => {
    towers.push({ id, role, x, z, yaw, half, platform, tone: tone() })
    solids.push({ id, kind: 'tower', area: ringOutline(x, z, half * 1.1, sides, yaw), height: platform })
    if (specs.turrets && role !== 'watch') hardpoints.push({ id: `hardpoint-${id}`, x, z, yaw: role === 'corner' ? yaw + Math.PI / 4 : yaw, y: platform })
  }

  const hang = (s: Side, along: number, away: number, top: number, width: number, height: number): void => {
    banners.push({ ...out(s, along, away), yaw: s.yaw, y: top, width, height, phase: rnd() * 6.28 })
  }

  let battery = rnd() < 0.5
  for (const s of frames) {
    for (const [from, to] of s.runs) {
      const length = to - from
      const count = Math.max(1, Math.round(length / FORT_PLAN.bay))
      const step = length / count
      let last = -1
      for (let i = 0; i < count; i++) {
        let variant = Math.floor(rnd() * FORT_PLAN.bayVariants)
        if (variant === last) variant = (variant + 1) % FORT_PLAN.bayVariants
        last = variant
        bays.push({ ...out(s, from + (i + 0.5) * step, 0), yaw: s.yaw, side: s.id, variant, stretch: step / FORT_PLAN.bay, tone: tone() })
      }
      // Towers stand where two bays meet, clear of the corners and the gatehouse.
      const room = Math.floor(length / tower.spacing)
      const taken = new Set<number>()
      for (let k = 1; k <= room; k++) {
        const jitter = count > 6 ? Math.floor(rnd() * 3) - 1 : 0
        const at = Math.round((k * count) / (room + 1)) + jitter
        const along = from + at * step
        const clear = tower.half * 1.2 + corner.half * 2
        if (along - from < clear || to - along < clear || taken.has(at) || taken.has(at - 1) || taken.has(at + 1)) continue
        taken.add(at)
        const p = out(s, along, towerOffset(tower.half))
        battery = !battery
        addTower(`${s.id}-tower-${towers.length + 1}`, specs.turrets && battery ? 'battery' : 'watch', p.x, p.z, s.yaw, tower.half, tower.platform)
      }
      if (specs.banners) {
        for (let i = 0; i < count; i++) {
          if (taken.has(i) && taken.has(i + 1)) continue
          const along = from + (i + 0.5) * step
          if (Math.min(along - from, to - along) < corner.half * 1.4 && s.id !== 'front') continue
          if (i % 2 === (s.id === 'front' ? 0 : 1)) continue
          const face = wall.lowWalk ? wall.upperThickness : wall.thickness
          const drop = wall.walk - (wall.lowWalk ? wall.lowWalk + wall.parapet : wall.walk * 0.36)
          hang(s, along, face + 0.42, wall.walk - 0.75, 1.5 + tier * 0.12, Math.max(2.4, drop - 0.9))
        }
      }
      const mid = wall.upperThickness / 2
      walks.push({ side: s.id, from: out(s, from, mid), to: out(s, to, mid), y: wall.walk, width: wall.upperThickness - 1 })
      if (wall.lowWalk) {
        const low = (wall.upperThickness + wall.thickness) / 2
        walks.push({ side: s.id, from: out(s, from, low), to: out(s, to, low), y: wall.lowWalk, width: wall.thickness - wall.upperThickness - 0.7 })
      }
      const away = wall.thickness + wall.batter
      solids.push({
        id: `${s.id}-wall-${from < 0 ? 'a' : 'b'}`, kind: 'wall', height: wall.walk + wall.parapet,
        area: [out(s, from, 0), out(s, to, 0), out(s, to, away), out(s, from, away)],
      })
    }
  }

  const cx = W + co
  const cz = D + co
  for (const [id, x, z, yaw] of [
    ['corner-front-right', cx, cz, 0], ['corner-back-right', cx, -cz, Math.PI / 2],
    ['corner-back-left', -cx, -cz, Math.PI], ['corner-front-left', -cx, cz, -Math.PI / 2],
  ] as const) {
    // Turned so that its two walls always come from its own -x and -z.
    addTower(id, 'corner', x, z, yaw, corner.half, corner.platform)
    const [ix, iz] = [Math.sign(x) * W, Math.sign(z) * D]
    solids.push({ id: `pier-${id}`, kind: 'wall', area: [{ x: ix, z: iz }, { x, z: iz }, { x, z }, { x: ix, z }], height: wall.walk })
  }

  // The gatehouse: its two towers belong to its own shape, so only their turrets and outlines are listed here.
  const front = frames[0]
  const gx = gate.half - gate.towerHalf
  const gz = gateTowerOffset(specs)
  for (const side of [-1, 1]) {
    const p = out(front, side * gx, gz)
    solids.push({ id: `gate-tower-${side < 0 ? 'left' : 'right'}`, kind: 'gatehouse', area: ringOutline(p.x, p.z, gate.towerHalf * 1.1, sides, 0), height: gate.towerPlatform })
    solids.push({
      id: `gate-pier-${side < 0 ? 'left' : 'right'}`, kind: 'gatehouse', height: gate.height,
      area: [out(front, side * gate.open, 0), out(front, side * gate.half, 0), out(front, side * gate.half, gate.depth), out(front, side * gate.open, gate.depth)],
    })
    if (specs.turrets) hardpoints.push({ id: `hardpoint-gate-${side < 0 ? 'left' : 'right'}`, x: p.x, z: p.z, yaw: 0, y: gate.towerPlatform })
    if (specs.banners) {
      const long = gate.towerPlatform * 0.46
      hang(front, side * gx, gz + gate.towerHalf + 0.4, gate.towerPlatform - 2, gate.towerHalf * 0.72, long)
    }
  }
  // The city's great banner, over the arch.
  if (specs.turrets) hang(front, 0, gate.depth + 0.4, gate.height - 1.3, gate.open * 0.62, gate.height - gate.crown - 3)
  solids.push({
    id: 'war-gate', kind: 'gate', height: gate.crown,
    area: [out(front, -gate.open, 0), out(front, gate.open, 0), out(front, gate.open, gate.depth), out(front, -gate.open, gate.depth)],
  })

  let ox = 0
  let oz = 0
  for (const s of solids) for (const p of s.area) {
    ox = Math.max(ox, Math.abs(p.x))
    oz = Math.max(oz, Math.abs(p.z))
  }
  return {
    specs, seed: o.seed, halfWidth: W, halfDepth: D, outer: { x: ox, z: oz },
    gate: { x: 0, z: D, yaw: 0 }, bays, towers, hardpoints, banners, walks, solids,
  }
}

/** How far the gate's towers stand out: past the arch, so they flank whoever comes to it. */
export function gateTowerOffset(specs: FortificationSpecs): number {
  const g = specs.gate
  return Math.max(towerOffset(g.towerHalf), g.depth - g.towerHalf * 0.55)
}
