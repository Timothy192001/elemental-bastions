// The Long Road (Fortress Siege 10.16; plan: docs/fortress-siege-plan.md "The Long Road"). Tim, 10 Dec: "a bunch
// of little small bases up to the big base ... really, really big, but still good graphics". Pure and seeded, like
// fortress.ts: the winding valley south of the Hollow Citadel and the five small bases you take before you reach
// its trenches, as the same `FortFeature`s the citadel is made of (so the ground, colliders, zones, spawns and the
// art all read one list). `fortress.ts` joins them: these are lines 1-5, the citadel's become 6-10.
//
// South to north: your camp (z -760) · 1 the Border Tower · 2 the Ford Stockade (a stream across the valley) ·
// 3 the Twin Hill Forts · 4 the Walled Village · 5 the Legion Vanguard Camp · then the citadel's Outer Works at
// z -150. The valley winds so you see one or two bases ahead, never the whole road.

import type { BuildingKind, FortFeature, Pt, WallSection } from './fortress.ts'

/** How many lines the road adds before the citadel's (the citadel's line n becomes n + ROAD_LINES_N). */
export const ROAD_LINES_N = 5

export const ROAD = {
  /** the map with the road: ground half size and field limit (m) */
  worldHalf: 800,
  fieldLimit: 786,
  /** the valley's middle line south to north and its half width there (the citadel's part is the last two) */
  path: [
    // straight through each base (the road runs through its gates), bending between them
    { x: 0, z: -800, half: 150 },
    { x: 0, z: -740, half: 160 },
    { x: 40, z: -700, half: 170 },
    { x: 40, z: -660, half: 170 },
    { x: 60, z: -622, half: 170 },
    { x: 60, z: -555, half: 170 },
    { x: -30, z: -480, half: 170 },
    { x: -30, z: -440, half: 170 },
    { x: -50, z: -405, half: 170 },
    { x: -50, z: -360, half: 170 },
    { x: 10, z: -312, half: 175 },
    { x: 10, z: -272, half: 190 },
    { x: 0, z: -236, half: 236 },
    { x: 0, z: 240, half: 236 },
  ],

  /** the valley walls: height, how many metres they take to rise, colliders this far inside their foot */
  wall: { h: 30, edge: 14, inset: 2 },
  camp: { z: -760, r: 26 },
  road: { w: 7, end: -160 },
  border: { z: -680, yard: 36, gap: 8, fenceH: 2.4, tower: { dx: 9, dz: 8, r: 4.5, h: 18 }, hall: { dx: -8, dz: 7, w: 10, d: 6, h: 4 } },
  ford: { streamZ: -605, streamW: 12, depth: 0.8, wobble: 2.5, bridgeW: 8, deck: { rise: 0.35, hump: 0.45 }, fortZ: -572, size: 30, wallH: 5, gateW: 6 },
  hills: { z: -460, dx: 80, r: 36, h: 8, size: 22, wallH: 4.5, gateW: 5 },
  village: { z: -383, w: 84, d: 58, wallH: 5, th: 1.6, gateW: 8, towerR: 3, towerH: 8, house: { w: 8, d: 6, h: 5 } },
  vanguard: { z: -292, r: 32, gap: 5, fenceH: 2.8, tents: 10, tentR: 20, tent: { w: 6, d: 5, h: 3 }, signal: { dx: -19, dz: 19, r: 3, h: 14 } },
  /** capture zones */
  zoneR: 10,
}

/** The valley's middle x at z (straight between the path's points; clamped past its ends). */
export function roadX(z: number): number {
  const P = ROAD.path
  if (z <= P[0].z) return P[0].x
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i]
    const b = P[i + 1]
    if (z <= b.z) return a.x + ((b.x - a.x) * (z - a.z)) / (b.z - a.z)
  }
  return P[P.length - 1].x
}

/** The valley's half width at z. */
export function roadHalf(z: number): number {
  const P = ROAD.path
  if (z <= P[0].z) return P[0].half
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i]
    const b = P[i + 1]
    if (z <= b.z) return a.half + ((b.half - a.half) * (z - a.z)) / (b.z - a.z)
  }
  return P[P.length - 1].half
}

/**
 * How far (m) a point is outside the valley: its distance from the middle line less the half width there
 * (negative inside). Past the line's ends the distance keeps growing, so the valley is closed there too.
 */
export function outsideValley(x: number, z: number, pts: readonly { x: number; z: number; half: number }[] = ROAD.path): number {
  let best = Infinity
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    const abx = b.x - a.x
    const abz = b.z - a.z
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz)))
    const d = Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t)) - (a.half + (b.half - a.half) * t)
    if (d < best) best = d
  }
  return best
}

/**
 * The valley's two walls as point lines (west, east) `inset` m inside their foot, traced across the valley every
 * `step` m from south to north (round the closed ends too): for the colliders and the art. The foot is where
 * `outsideValley` reaches 0, the same rule terrain.ts raises the rock by.
 */
export function valleyWalls(inset: number = ROAD.wall.inset, step = 3): { west: Pt[]; east: Pt[] } {
  const P = ROAD.path
  const west: Pt[] = []
  const east: Pt[] = []
  const z0 = P[0].z - P[0].half + 1
  const z1 = P[P.length - 1].z + P[P.length - 1].half - 1
  const inside = (x: number, z: number) => outsideValley(x, z) + inset < 0
  for (let z = z0; z <= z1; z += step) {
    const mid = roadX(z)
    if (!inside(mid, z)) continue
    for (const side of [-1, 1]) {
      // the foot lies between `lo` (inside) and `hi` (outside) along the row
      let lo = 0
      let hi = 400
      for (let k = 0; k < 28; k++) {
        const m = (lo + hi) / 2
        if (inside(mid + side * m, z)) lo = m
        else hi = m
      }
      ;(side < 0 ? west : east).push({ x: mid + side * lo, z })
    }
  }
  return { west, east }
}

/** Where a row across the valley at z meets the walls' foot: west x0, east x1. */
export function valleyRow(z: number): { x0: number; x1: number } {
  const mid = roadX(z)
  const foot = (side: number) => {
    let lo = 0
    let hi = 400
    for (let k = 0; k < 28; k++) {
      const m = (lo + hi) / 2
      if (outsideValley(mid + side * m, z) < 0) lo = m
      else hi = m
    }
    return mid + side * lo
  }
  return { x0: foot(-1), x1: foot(1) }
}

/** A small seeded random stream (mulberry32), its own seed so the road never moves the citadel's dice. */
function stream(seed: number): () => number {
  let a = (Math.floor(seed * 1000 + 77) ^ 0x85ebca6b) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A square fence round (cx, cz), `side` across, with a `gap` m opening in the middle of its south and north sides. */
function squareFence(f: FortFeature[], line: number, id: string, cx: number, cz: number, side: number, gap: number, h: number): void {
  const s = side / 2
  const g = gap / 2
  const runs: Pt[][] = [
    // south-west round to north-west, then north-east round to south-east
    [{ x: cx - g, z: cz - s }, { x: cx - s, z: cz - s }, { x: cx - s, z: cz + s }, { x: cx - g, z: cz + s }],
    [{ x: cx + g, z: cz + s }, { x: cx + s, z: cz + s }, { x: cx + s, z: cz - s }, { x: cx + g, z: cz - s }],
  ]
  runs.forEach((pts, i) => f.push({ k: 'palisade', line, id: `${id}-${i}`, pts, h }))
}

/** A square wooden fort (the watch forts' kind) with its zone, spawns and walks. */
function smallFort(f: FortFeature[], line: number, id: string, x: number, z: number, size: number, wallH: number, gateW: number, towerSide: number): void {
  const s = size / 2
  const tower = { x: x + towerSide * (s - 2), z: z + s - 2 }
  f.push({ k: 'fort', line, id, x, z, size, wallH, gateW, tower })
  f.push({ k: 'zone', line, id, kind: 'capture', x, z, r: Math.min(ROAD.zoneR, s - 2) })
  f.push({ k: 'spawn', line, id, side: 'band', x, z: z - 3 })
  f.push({ k: 'spawn', line, id: `${id}-garrison`, side: 'garrison', x, z: z + 4 })
  f.push({ k: 'walk', line, id: `${id}-tower`, pts: [{ x: tower.x - 1.5, z: tower.z }, { x: tower.x + 1.5, z: tower.z }], y: wallH + 3 })
  f.push({ k: 'walk', line, id: `${id}-wall`, pts: [{ x: x - s + 1, z: z + s - 1 }, { x: x + s - 1, z: z + s - 1 }], y: wallH - 1.2 })
}

/** Every feature of the Long Road (lines 0-5), south to north. The same seed always gives the same list. */
export function roadFeatures(seed: number): FortFeature[] {
  const rand = stream(seed)
  const f: FortFeature[] = []
  const P = ROAD.path

  // the valley, and the road up it to the citadel's middle crossing
  f.push({ k: 'valley', line: 0, id: 'valley', pts: P.map((p) => ({ x: p.x, z: p.z })), half: P.map((p) => p.half), h: ROAD.wall.h, edge: ROAD.wall.edge })
  const rpts: Pt[] = []
  for (let z = ROAD.camp.z - 10; z < ROAD.road.end; z += 15) rpts.push({ x: roadX(z), z })
  rpts.push({ x: 0, z: ROAD.road.end })
  f.push({ k: 'road', line: 0, id: 'long-road', pts: rpts, w: ROAD.road.w })

  // 0. your camp
  const cx = roadX(ROAD.camp.z)
  f.push({ k: 'camp', line: 0, x: cx, z: ROAD.camp.z, r: ROAD.camp.r })
  f.push({ k: 'spawn', line: 0, id: 'camp', side: 'band', x: cx, z: ROAD.camp.z + 6 })

  // 1. the Border Tower: a stone watchtower and a guardhouse in a fenced yard astride the road
  const B = ROAD.border
  const bx = roadX(B.z)
  squareFence(f, 1, 'border-fence', bx, B.z, B.yard, B.gap, B.fenceH)
  f.push({ k: 'tower', line: 1, id: 'border-tower', x: bx + B.tower.dx, z: B.z + B.tower.dz, r: B.tower.r, h: B.tower.h })
  f.push({ k: 'building', line: 1, id: 'border-guardhouse', kind: 'hall', x: bx + B.hall.dx, z: B.z + B.hall.dz, w: B.hall.w, d: B.hall.d, h: B.hall.h, yaw: 0 })
  f.push({ k: 'zone', line: 1, id: 'border-tower', kind: 'capture', x: bx, z: B.z - 4, r: ROAD.zoneR })
  f.push({ k: 'spawn', line: 1, id: 'border-tower', side: 'band', x: bx, z: B.z - 8 })
  f.push({ k: 'spawn', line: 1, id: 'border-tower-garrison', side: 'garrison', x: bx + 2, z: B.z + 4 })
  f.push({ k: 'walk', line: 1, id: 'border-tower-top', pts: [{ x: bx + B.tower.dx - 2, z: B.z + B.tower.dz }, { x: bx + B.tower.dx + 2, z: B.z + B.tower.dz }], y: B.tower.h - 1.5 })

  // 2. the Ford Stockade: a stream right across the valley, a bridge on the road, the stockade on the far bank
  const F = ROAD.ford
  const sx = roadX(F.streamZ)
  // from foot to foot of the valley walls along the row (wider than the half width on a bend), into the rock a little
  const row = valleyRow(F.streamZ)
  const spts: Pt[] = []
  for (let x = row.x0 - 6; x < row.x1 + 6 - 10; x += 20) spts.push({ x, z: F.streamZ + (rand() - 0.5) * 2 * F.wobble })
  spts.push({ x: row.x1 + 6, z: F.streamZ })
  // the bridge's stretch runs straight across
  for (const p of spts) if (Math.abs(p.x - sx) < 14) p.z = F.streamZ
  f.push({ k: 'stream', line: 2, id: 'ford-stream', pts: spts, w: F.streamW, depth: F.depth })
  f.push({ k: 'bridge', line: 2, x: sx, z: F.streamZ, w: F.bridgeW, len: F.streamW + 4, yaw: 0, deck: F.deck })
  smallFort(f, 2, 'ford-stockade', roadX(F.fortZ), F.fortZ, F.size, F.wallH, F.gateW, 1)

  // 3. the Twin Hill Forts: an earth hill either side of the road, a wooden fort on each
  const H = ROAD.hills
  const hx = roadX(H.z)
  for (const side of [-1, 1]) {
    const id = side < 0 ? 'hill-west' : 'hill-east'
    const x = hx + side * H.dx
    f.push({ k: 'hill', line: 3, id, x, z: H.z, r: H.r, h: H.h })
    smallFort(f, 3, id, x, H.z, H.size, H.wallH, H.gateW, side)
  }

  // 4. the Walled Village: a stone-and-timber wall with an open gateway at each end, houses either side of the street
  const V = ROAD.village
  const vx = roadX(V.z)
  const w = V.w / 2
  const d = V.d / 2
  const g = V.gateW / 2
  const vs: WallSection[] = [
    { id: 'village-south-west', ax: vx - g, az: V.z - d, bx: vx - w, bz: V.z - d, kind: 'normal' },
    { id: 'village-west', ax: vx - w, az: V.z - d, bx: vx - w, bz: V.z + d, kind: 'normal' },
    { id: 'village-north-west', ax: vx - w, az: V.z + d, bx: vx - g, bz: V.z + d, kind: 'normal' },
    { id: 'village-gate-north', ax: vx - g, az: V.z + d, bx: vx + g, bz: V.z + d, kind: 'opening' },
    { id: 'village-north-east', ax: vx + g, az: V.z + d, bx: vx + w, bz: V.z + d, kind: 'normal' },
    { id: 'village-east', ax: vx + w, az: V.z + d, bx: vx + w, bz: V.z - d, kind: 'normal' },
    { id: 'village-south-east', ax: vx + w, az: V.z - d, bx: vx + g, bz: V.z - d, kind: 'normal' },
    { id: 'village-gate-south', ax: vx + g, az: V.z - d, bx: vx - g, bz: V.z - d, kind: 'opening' },
  ]
  f.push({ k: 'wall', line: 4, id: 'village', sections: vs, h: V.wallH, th: V.th })
  for (const [tx, tz] of [[-w, -d], [w, -d], [-w, d], [w, d]]) f.push({ k: 'tower', line: 4, id: `village-tower-${tx < 0 ? 'w' : 'e'}${tz < 0 ? 's' : 'n'}`, x: vx + tx, z: V.z + tz, r: V.towerR, h: V.towerH })
  // houses: three a side in two rows, gable to the street, a square left open in the middle
  let n = 0
  for (const side of [-1, 1]) {
    for (const row of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const x = vx + side * (12 + k * 11)
        const z = V.z + row * 17 + (rand() - 0.5) * 2
        // now and then a gap between houses (a yard), so the rows are not all the same
        if (k === 0 && rand() < 0.3) continue
        f.push({ k: 'building', line: 4, id: `village-house-${n++}`, kind: 'house', x, z, w: V.house.w, d: V.house.d, h: V.house.h + (rand() - 0.5), yaw: (rand() - 0.5) * 0.12 })
      }
    }
  }
  f.push({ k: 'zone', line: 4, id: 'village-square', kind: 'capture', x: vx, z: V.z, r: 11 })
  f.push({ k: 'spawn', line: 4, id: 'village-square', side: 'band', x: vx, z: V.z - 8 })
  f.push({ k: 'spawn', line: 4, id: 'village-garrison', side: 'garrison', x: vx + 4, z: V.z + 9 })
  f.push({ k: 'walk', line: 4, id: 'village-walk', pts: [{ x: vx - w, z: V.z + d }, { x: vx + w, z: V.z + d }], y: V.wallH - 1 })

  // 5. the Legion Vanguard Camp: tents in a palisade ring, a signal tower
  const G = ROAD.vanguard
  const gx = roadX(G.z)
  const half = (G.gap / 2 + 1) / G.r
  // two runs, west and east, each from the south gap round to the north gap (angles from +z)
  for (const side of [-1, 1]) {
    const pts: Pt[] = []
    const a0 = Math.PI - half
    const a1 = half
    for (let i = 0; i <= 12; i++) {
      const a = (a0 + ((a1 - a0) * i) / 12) * side
      pts.push({ x: gx + Math.sin(a) * G.r, z: G.z + Math.cos(a) * G.r })
    }
    f.push({ k: 'palisade', line: 5, id: `vanguard-fence-${side < 0 ? 'west' : 'east'}`, pts, h: G.fenceH })
  }
  for (let i = 0; i < G.tents; i++) {
    const a = ((i + 0.5) / G.tents) * Math.PI * 2
    const x = gx + Math.sin(a) * G.tentR
    const z = G.z + Math.cos(a) * G.tentR
    // the road through the camp stays clear
    if (Math.abs(x - gx) < 7) continue
    f.push({ k: 'building', line: 5, id: `vanguard-tent-${i}`, kind: 'tent', x, z, w: G.tent.w, d: G.tent.d, h: G.tent.h, yaw: a + Math.PI })
  }
  f.push({ k: 'tower', line: 5, id: 'signal-tower', x: gx + G.signal.dx, z: G.z + G.signal.dz, r: G.signal.r, h: G.signal.h })
  f.push({ k: 'zone', line: 5, id: 'vanguard-camp', kind: 'capture', x: gx, z: G.z, r: ROAD.zoneR })
  f.push({ k: 'spawn', line: 5, id: 'vanguard-camp', side: 'band', x: gx, z: G.z - 7 })
  f.push({ k: 'spawn', line: 5, id: 'vanguard-garrison', side: 'garrison', x: gx - 4, z: G.z + 6 })
  f.push({ k: 'walk', line: 5, id: 'signal-tower-top', pts: [{ x: gx + G.signal.dx - 1, z: G.z + G.signal.dz }, { x: gx + G.signal.dx + 1, z: G.z + G.signal.dz }], y: G.signal.h - 1.5 })
  return f
}

/** The road's lines (0-5): names, goals, the zones to take, the garrison per post (until 10.7's horde). */
export const ROAD_LINES: readonly { line: number; name: string; goal: string; zones: readonly string[]; garrison: number; group: 'road' }[] = [
  { line: 0, name: 'Your camp', goal: 'Gather the war band.', zones: [], garrison: 0, group: 'road' },
  { line: 1, name: 'The Border Tower', goal: 'Take the border tower', zones: ['border-tower'], garrison: 8, group: 'road' },
  { line: 2, name: 'The Ford Stockade', goal: 'Cross the ford and take the stockade', zones: ['ford-stockade'], garrison: 10, group: 'road' },
  { line: 3, name: 'The Hill Forts', goal: 'Take both hill forts', zones: ['hill-west', 'hill-east'], garrison: 6, group: 'road' },
  { line: 4, name: 'The Walled Village', goal: 'Take the village square', zones: ['village-square'], garrison: 10, group: 'road' },
  { line: 5, name: 'The Vanguard Camp', goal: 'Take the Legion vanguard camp', zones: ['vanguard-camp'], garrison: 10, group: 'road' },
]

/** Zone names on banners and in the calls. */
export const ROAD_ZONE_NAMES: Record<string, string> = {
  'border-tower': 'the border tower',
  'ford-stockade': 'the ford stockade',
  'hill-west': 'the west hill fort',
  'hill-east': 'the east hill fort',
  'village-square': 'the village square',
  'vanguard-camp': 'the vanguard camp',
}

export type { BuildingKind }
