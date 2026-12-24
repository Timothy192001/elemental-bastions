// Watchtowers with their roofs, beacons and the cannons of the wall walk.
import { BoxGeometry, CylinderGeometry, IcosahedronGeometry, SphereGeometry, TorusGeometry } from 'three'
import type { TowerSpot, FortPlan, Spot } from './fortPlan.ts'
import { turned, type Mason, type Outline } from './mason.ts'
import type { FactionId } from '../../core/index.ts'
import { masonryOf, roofToneOf, threadOf, type BeaconId, type CannonSkin, type RoofId, type TowerId, type WallStyle } from './wallStylePresets.ts'
import { DRESSED, IRON, OAK, PARAPET, PLAIN } from './wallParts.ts'

export const sidesOf = (id: TowerId, round = 28): number => (id === 'round' ? round : id === 'eight' ? 8 : 4)
/** Half a tower's breadth, middle to face: a square one is narrower, so that its corners stay in the same circle's reach. */
export const breadthOf = (id: TowerId, t: Pick<TowerSpot, 'radius'>): number => t.radius * (id === 'square' ? 0.87 : 1)
/** How far the crown stands out over the shaft. */
const CROWN = 0.42
/** A square corner tower stands square to the walls, not to its diagonal. */
export const towerYaw = (id: TowerId, t: TowerSpot): number => (id === 'square' && t.id.startsWith('corner') ? 0 : t.yaw)

export function buildTowers(m: Mason, plan: FortPlan, style: WallStyle, round: number): void {
  const sides = sidesOf(style.tower, round)
  const { dress } = masonryOf(style)
  for (const t of plan.towers) {
    const r = breadthOf(style.tower, t), h = t.height
    m.at(t.x, 0, t.z, towerYaw(style.tower, t))
    m.put('stone', turned([[r + 0.42, 0], [r + 0.04, 1.7], [r, 1.7], [r, h - 1.15]], sides, 'stone'), PLAIN, 0, 0, 0, {}, 'own')
    for (const y of [1.7, h - 2.6]) m.put('stone', turned([[r, y - 0.12], [r + 0.13, y - 0.05], [r + 0.13, y + 0.12], [r, y + 0.2]], sides, 'stone'), DRESSED, 0, 0, 0, {}, 'own')
    // the crown: corbelled out, floored, with a parapet round it
    const c = r + CROWN, p = PARAPET
    m.put('stone', turned([[r, h - 1.15], [c, h - 0.35], [c, h + p.high]], sides, 'stone'), PLAIN, 0, 0, 0, {}, 'own')
    m.put('stone', turned([[c, h + p.high], [c + 0.08, h + p.high], [c + 0.08, h + p.high + 0.12], [c - p.thick - 0.08, h + p.high + 0.12], [c - p.thick, h + p.high], [c - p.thick, h], [0, h]], sides, 'stone'), DRESSED, 0, 0, 0, {}, 'own')
    const n = sides === 4 ? 4 : 8
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      // slits, on two levels in turn
      const y = h * (i % 2 ? 0.62 : 0.4)
      for (const [w, hh, dy, color, out] of [[0.2, 1.3, 0, 0x2a2624, 0.02], [0.6, 0.18, 0.74, DRESSED, 0.08], [0.6, 0.16, -0.74, DRESSED, 0.08]] as const) {
        m.put('stone', new BoxGeometry(w, hh, 0.14).translate(0, y + dy, r + out - 0.05), color, 0, 0, 0, { y: a })
      }
      if (dress === 'ribs' && sides !== 4) m.put('metal', new BoxGeometry(0.3, h - 1.2, 0.16).translate(0, (h - 1.2) / 2, r / (sides === 8 ? Math.cos(Math.PI / 8) : 1) + 0.05), IRON, 0, 0, 0, { y: a + Math.PI / n })
    }
    if (dress === 'ribs') for (const y of [h * 0.52, h - 3.1]) m.put('metal', turned([[r, y], [r + 0.09, y], [r + 0.09, y + 0.22], [r, y + 0.22]], sides, 'metal'), IRON)
  }
}

/** Where the teeth stand on every tower's crown. */
export function crownSpots(plan: FortPlan, id: TowerId): Spot[] {
  const out: Spot[] = []
  for (const t of plan.towers) {
    const r = breadthOf(id, t) + CROWN - PARAPET.thick / 2
    const y = t.height + PARAPET.high + 0.12
    const yaw = towerYaw(id, t)
    const sides = id === 'round' ? 0 : sidesOf(id)
    if (!sides) {
      const n = Math.round((2 * Math.PI * r) / 2)
      for (let i = 0; i < n; i++) { const a = yaw + ((i + 0.5) / n) * Math.PI * 2; out.push({ x: t.x + Math.sin(a) * r, y, z: t.z + Math.cos(a) * r, yaw: a }) }
      continue
    }
    const half = Math.tan(Math.PI / sides) * r
    const n = Math.max(1, Math.round((half * 2) / 2))
    for (let s = 0; s < sides; s++) {
      const a = yaw + (s / sides) * Math.PI * 2
      for (let i = 0; i < n; i++) {
        const along = -half + (half * 2 * (i + 0.5)) / n
        out.push({ x: t.x + Math.sin(a) * r + Math.cos(a) * along, y, z: t.z + Math.cos(a) * r - Math.sin(a) * along, yaw: a })
      }
    }
  }
  return out
}

/** A roof's outside from eave to tip, for a tower of breadth 1; heights in the same measure. */
const ROOF_OUTLINES: Readonly<Record<Exclude<RoofId, 'open'>, Outline>> = {
  spire: [[1.42, -0.1], [1.12, 0.16], [0.78, 0.72], [0.46, 1.42], [0.2, 2.1], [0.04, 2.6]],
  dome: [[1.36, -0.08], [1.2, 0.04], [1.24, 0.3], [1.2, 0.58], [1.05, 0.88], [0.8, 1.14], [0.5, 1.34], [0.22, 1.54], [0.08, 1.8], [0.04, 2]],
  tiered: [[1.46, -0.16], [1.2, 0.02], [0.92, 0.32], [0.8, 0.52]],
  broad: [[1.62, -0.14], [1.2, 0.12], [0.6, 0.55], [0.06, 0.98]],
}
const TIER_TWO: Outline = [[1.02, 0.74], [0.8, 0.88], [0.46, 1.24], [0.16, 1.66], [0.04, 1.86]]
const POSTS = 2.75

export function buildRoofs(m: Mason, plan: FortPlan, style: WallStyle, round: number): void {
  const { roof, tower } = style
  const sides = sidesOf(tower, round)
  const { color } = roofToneOf(style)
  const metal = threadOf(style).color
  for (const t of plan.towers) {
    const r = breadthOf(tower, t)
    m.at(t.x, t.height, t.z, towerYaw(tower, t))
    if (roof === 'open') {
      // a bare fighting deck: a flagged ring round the beacon's plinth
      m.put('stone', turned([[1.15, 0], [1.05, 0.32], [0, 0.32]], sides, 'stone'), DRESSED, 0, 0, 0, {}, 'own')
      continue
    }
    const n = sides === 4 ? 4 : 8
    const at = (r - 0.42) / (sides === 4 ? Math.cos(Math.PI / 4) : 1) - (sides === 4 ? 0.1 : 0)
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2
      m.box('wood', 0.26, POSTS, 0.26, OAK, Math.sin(a) * at, POSTS / 2, Math.cos(a) * at, { y: a })
    }
    m.put('wood', turned([[r - 0.6, POSTS - 0.3], [r - 0.22, POSTS - 0.3], [r - 0.22, POSTS], [r - 0.6, POSTS]], sides, 'wood'), OAK)
    const grow = (o: Outline): Outline => o.map(([x, y]) => [x * r, POSTS + 0.12 + y * r] as const)
    const out = grow(ROOF_OUTLINES[roof])
    m.put('roof', turned(out, sides, 'roof'), color, 0, 0, 0, {}, 'own')
    // boarded underneath, with a fascia at the eave
    m.put('wood', turned([[0.02, out[0][1] - 0.02], [out[0][0], out[0][1] - 0.02]], sides, 'wood'), OAK)
    let tip = out[out.length - 1][1]
    if (roof === 'tiered') {
      m.put('wood', turned(grow([[0.72, 0.4], [0.72, 0.76]]), sides, 'wood'), OAK)
      const top = grow(TIER_TWO)
      m.put('roof', turned(top, sides, 'roof'), color, 0, 0, 0, {}, 'own')
      m.put('wood', turned([[0.02, top[0][1] - 0.02], [top[0][0], top[0][1] - 0.02]], sides, 'wood'), OAK)
      tip = top[top.length - 1][1]
    }
    m.put('metal', turned([[0.16, tip - 0.25], [0.12, tip], [0.05, tip + 0.12], [0.2, tip + 0.34], [0.05, tip + 0.56], [0.035, tip + 0.7], [0, tip + 1.3]], 10, 'metal'), metal)
  }
}

// ---- beacons --------------------------------------------------------------------------------------------------------

export interface BeaconSpot extends Spot { size: number }

/** On every tower's crown, on the towers inside the gate, and beside the road out. */
export function beaconSpots(plan: FortPlan, style: WallStyle): BeaconSpot[] {
  const open = style.roof === 'open'
  return [
    ...plan.towers.map((t) => ({ x: t.x, y: t.height + (open ? 0.32 : 0), z: t.z, yaw: t.yaw, size: open ? 1.45 : 0.95 })),
    ...plan.turrets.map((t) => ({ x: (t.area.minX + t.area.maxX) / 2, y: t.height + 0.3, z: (t.area.minZ + t.area.maxZ) / 2, yaw: 0, size: 0.95 })),
  ]
}
/** Where the light sits over a beacon's foot, for one of size 1, and how big it is. */
export const BEACON_LIGHT: Readonly<Record<BeaconId, { y: number; size: number }>> = {
  bowl: { y: 0.98, size: 1.7 }, cage: { y: 0.62, size: 1.35 }, pillar: { y: 1.42, size: 1.35 },
}

/** What sits in the beacon: coals, ice, a geode, or a turned wind-vessel. */
function heart(m: Mason, faction: FactionId, y: number, r: number, glow: number): void {
  if (faction === 'gale') m.put('gem', turned([[0.02, y - r * 0.3], [r * 0.6, y], [r * 0.4, y + r * 0.5], [r * 0.7, y + r * 0.8]], 10, 'gem'), glow)
  else for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    const at = i ? r * 0.5 : 0
    if (faction === 'flame') m.put('gem', new IcosahedronGeometry(r * 0.42, 0), glow, Math.sin(a) * at, y + (i ? 0 : r * 0.2), Math.cos(a) * at, { x: i, y: i * 2 })
    else m.put('gem', turned([[r * 0.18, -r * 0.2], [r * 0.24, r * (i ? 0.45 : 0.8)], [0, r * (i ? 0.75 : 1.25)]], 6, 'gem').rotateX(i ? 0.5 : 0), glow, Math.sin(a) * at, y, Math.cos(a) * at, { y: a })
  }
}

export function buildBeacon(m: Mason, style: WallStyle, glow: number): void {
  const metal = threadOf(style).color
  if (style.beacon === 'bowl') {
    m.put('stone', turned([[0.42, 0], [0.34, 0.16], [0.2, 0.24]], 12, 'stone'), DRESSED, 0, 0, 0, {}, 'own')
    m.put('metal', turned([[0.2, 0.2], [0.1, 0.36], [0.1, 0.5], [0.3, 0.58], [0.56, 0.76], [0.66, 0.98], [0.6, 0.98], [0.46, 0.84], [0, 0.78]], 18, 'metal'), IRON)
    m.put('metal', new TorusGeometry(0.64, 0.045, 6, 22), metal, 0, 0.98, 0, { x: Math.PI / 2 })
    for (let i = 0; i < 3; i++) m.put('metal', new BoxGeometry(0.07, 0.62, 0.07).translate(0, 0.3, 0.5), IRON, 0, 0, 0, { x: -0.18, y: (i / 3) * Math.PI * 2 })
    heart(m, style.faction, 0.92, 0.5, glow)
  } else if (style.beacon === 'cage') {
    m.put('stone', turned([[0.52, 0], [0.5, 0.2], [0, 0.2]], 8, 'stone'), DRESSED, 0, 0, 0, {}, 'own')
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      m.put('metal', new BoxGeometry(0.055, 1.25, 0.055).translate(0, 0.82, 0.48), IRON, 0, 0, 0, { y: a })
      m.put('metal', new BoxGeometry(0.05, 0.6, 0.05).rotateX(-1.05).translate(0, 1.6, 0.25), IRON, 0, 0, 0, { y: a })
    }
    for (const y of [0.24, 0.82, 1.44]) m.put('metal', new TorusGeometry(0.49, 0.035, 5, 20), y === 0.82 ? metal : IRON, 0, y, 0, { x: Math.PI / 2 })
    m.put('metal', new SphereGeometry(0.1, 8, 6), metal, 0, 1.82, 0)
    heart(m, style.faction, 0.5, 0.42, glow)
  } else {
    m.put('stone', turned([[0.46, 0], [0.42, 0.18], [0.24, 0.3], [0.2, 0.95], [0.34, 1.12], [0.34, 1.22], [0, 1.22]], 8, 'stone'), PLAIN, 0, 0, 0, {}, 'own')
    for (let i = 0; i < 4; i++) {
      // a claw, in three bent lengths
      const a = (i / 4) * Math.PI * 2
      for (const [y, z, len, lean] of [[1.3, 0.42, 0.36, 0.75], [1.56, 0.52, 0.34, 0], [1.8, 0.42, 0.28, -0.75]] as const) {
        m.put('metal', new BoxGeometry(0.1, len, 0.1).rotateX(lean).translate(0, y, z), i % 2 ? IRON : metal, 0, 0, 0, { y: a })
      }
    }
    heart(m, style.faction, 1.34, 0.4, glow)
  }
}

// ---- cannons --------------------------------------------------------------------------------------------------------

/** A cannon on the wall walk (y = 0), its muzzle toward +z over the parapet. `glow` lights a signature's throat. */
export function buildCannon(m: Mason, skin: CannonSkin, faction: FactionId, glow: number): void {
  const { barrel, bands, wood } = skin
  /** Outline along the barrel, breech to muzzle, laid over so that it points out and a little up. */
  const PIVOT = 1.32
  const lay = (kind: 'metal' | 'gem' | 'stone' | 'wood', o: Outline, sides: number, color: number, tilt = 0.06): void =>
    void m.put(kind, turned(o, sides, kind), color, 0, PIVOT, 0, { x: Math.PI / 2 - tilt })

  // the carriage: cheeks, axles and wheels, or a turntable for the mortar
  if (skin.body === 'mortar') {
    m.put('wood', turned([[0.78, 0], [0.78, 0.22], [0, 0.22]], 16, 'wood'), wood)
    for (const s of [-1, 1]) m.box('wood', 0.16, 0.95, 0.8, wood, s * 0.52, 0.68, 0)
    lay('metal', [[0, -0.52], [0.3, -0.48], [0.4, -0.3], [0.42, 0.35], [0.5, 0.6], [0.5, 0.78], [0.36, 0.78], [0.33, 0.3], [0, 0.3]], 18, barrel, 0.72)
    for (const y of [-0.1, 0.32]) lay('metal', [[0.4, y], [0.48, y + 0.02], [0.48, y + 0.12], [0.4, y + 0.14]], 18, bands, 0.72)
    m.put('metal', new CylinderGeometry(0.1, 0.1, 1.35, 10), bands, 0, PIVOT, 0, { z: Math.PI / 2 })
    return
  }
  for (const s of [-1, 1]) {
    m.box('wood', 0.14, 0.42, 1.7, wood, s * 0.36, 0.78, -0.15)
    m.box('wood', 0.14, 0.4, 0.6, wood, s * 0.36, 1.1, 0.05)
    m.box('metal', 0.17, 0.09, 0.5, bands, s * 0.36, 1.32, 0.05)
    for (const z of [-0.72, 0.42]) {
      m.put('wood', new CylinderGeometry(0.36, 0.36, 0.13, 16), wood, s * 0.55, 0.36, z, { z: Math.PI / 2 })
      m.put('metal', new TorusGeometry(0.36, 0.035, 5, 18), IRON, s * 0.55, 0.36, z, { y: Math.PI / 2 })
      m.put('metal', new CylinderGeometry(0.09, 0.09, 0.2, 8), bands, s * 0.58, 0.36, z, { z: Math.PI / 2 })
    }
  }
  for (const z of [-0.72, 0.42]) m.box('wood', 1, 0.14, 0.14, wood, 0, 0.36, z)

  if (skin.body === 'long') {
    lay('metal', [[0, -1.12], [0.1, -1.08], [0.07, -0.98], [0.2, -0.94], [0.31, -0.84], [0.32, -0.3], [0.25, 0.1], [0.21, 1.1], [0.28, 1.24], [0.3, 1.36], [0.24, 1.42], [0.13, 1.42], [0.12, 0.9], [0, 0.9]], 18, barrel)
    for (const [y, r] of [[-0.78, 0.33], [-0.32, 0.33], [0.12, 0.26], [0.7, 0.235]] as const) lay('metal', [[r - 0.03, y], [r + 0.03, y + 0.02], [r + 0.03, y + 0.1], [r - 0.03, y + 0.12]], 18, bands)
  } else if (faction === 'flame') {
    // a finned furnace whose throat never cools
    lay('metal', [[0, -1], [0.26, -0.96], [0.4, -0.72], [0.4, -0.2], [0.24, 0], [0.24, 0.9], [0.42, 1.24], [0.44, 1.36], [0.34, 1.36], [0.18, 0.95], [0, 0.95]], 8, barrel)
    for (let i = 0; i < 5; i++) lay('metal', [[0.22, 0.08 + i * 0.17], [0.34, 0.1 + i * 0.17], [0.34, 0.15 + i * 0.17], [0.22, 0.17 + i * 0.17]], 8, bands)
    lay('gem', [[0.401, -0.62], [0.425, -0.6], [0.425, -0.32], [0.401, -0.3]], 8, glow)
    lay('gem', [[0.26, 1.16], [0, 1.1]], 8, glow)
  } else if (faction === 'tide') {
    // a silvered barrel round a core of ice
    lay('metal', [[0, -1], [0.24, -0.94], [0.34, -0.72], [0.34, -0.3], [0.24, -0.16]], 18, barrel)
    lay('gem', [[0.2, -0.2], [0.23, 0.2], [0.19, 0.9], [0.13, 1.5], [0, 1.72]], 6, glow)
    for (const [y, r] of [[-0.18, 0.31], [0.32, 0.29], [0.82, 0.26]] as const) lay('metal', [[r - 0.1, y], [r, y + 0.02], [r, y + 0.12], [r - 0.1, y + 0.14]], 18, bands)
    for (let i = 0; i < 4; i++) {
      const a = (i / 4 + 0.125) * Math.PI * 2
      m.put('metal', new BoxGeometry(0.06, 1.5, 0.06).translate(Math.sin(a) * 0.29, 0.25, Math.cos(a) * 0.29), barrel, 0, PIVOT, 0, { x: Math.PI / 2 - 0.06 })
    }
  } else if (faction === 'stone') {
    // a hollowed standing stone bound in bronze
    lay('stone', [[0, -0.95], [0.3, -0.95], [0.38, -0.8], [0.34, 1.1], [0.4, 1.2], [0.4, 1.42], [0.25, 1.42], [0.22, 0.95], [0, 0.95]], 8, barrel)
    for (const y of [-0.55, 0.15, 0.8]) lay('metal', [[0.33, y], [0.41, y + 0.02], [0.41, y + 0.13], [0.33, y + 0.15]], 8, bands)
    lay('gem', [[0.371, -0.2], [0.395, -0.18], [0.395, -0.06], [0.371, -0.04]], 8, glow)
  } else {
    // a long horn that opens like a flower
    lay('metal', [[0, -1.05], [0.12, -1], [0.16, -0.7], [0.18, -0.1], [0.23, 0.5], [0.33, 0.95], [0.52, 1.3], [0.72, 1.46], [0.7, 1.5], [0.46, 1.34], [0.26, 0.98], [0, 0.6]], 20, barrel)
    for (const [y, r] of [[-0.72, 0.17], [-0.2, 0.2], [0.35, 0.235]] as const) lay('metal', [[r - 0.03, y], [r + 0.04, y + 0.02], [r + 0.04, y + 0.09], [r - 0.03, y + 0.11]], 20, bands)
    lay('gem', [[0.2, 0.86], [0, 0.8]], 12, glow)
  }
}
