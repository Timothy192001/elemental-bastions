// The Hollow Citadel's layout (MASTER_PLAN 10.1, docs/fortress-siege-plan.md): pure and seeded, like arena.ts.
// Turns the fortress numbers into the list of features every other part reads: the ground (trenches, the moat,
// the inner ward's rock: terrain.ts, 10.2), the art (fortress-visuals.ts, 10.4 / 10.5), the colliders, the
// mode's objectives and spawns (assault.ts, 10.6) and where the garrison stands (garrison.ts, 10.7).
//
// Play runs south (your camp, z < 0) to north (the keep, z > 0). The layers ("lines"):
//   0 your camp · 1 Outer Works (trench, palisade, two watch forts) · 2 Redoubt Line (zig-zag trench, the star
//   fort, two catapult batteries) · 3 the Curtain Wall (flooded moat, wall, towers, gatehouse, weak sections) ·
//   4 the Outer Bailey (barracks, stables, armoury) · 5 the Inner Ward (raised rock, inner wall, the keep, the
//   Hollow Throne).

import { ROAD_LINES, ROAD_LINES_N, roadFeatures, valleyWalls } from './outposts.ts'

/** The map's fortress numbers (only the seed varies; the shape is FORT). */
export interface FortressDef {
  seed: number
  /** the Long Road (10.16, outposts.ts): five small bases up a winding valley before the citadel, on a 1.6 km map */
  road?: boolean
}

export interface Pt {
  x: number
  z: number
}

/** One run of a wall between two points. `cliff`: the valley's rock face that closes the line beyond the wall. */
export interface WallSection {
  id: string
  ax: number
  az: number
  bx: number
  bz: number
  /** `opening`: a gateway that is always open (the walled village's) */
  kind: 'normal' | 'weak' | 'gate' | 'tower' | 'cliff' | 'opening'
}

/** A line's number: 0 the camp, then each line in order (1-5 on the citadel alone, 1-10 with the Long Road). */
export type FortLine = number

export type BuildingKind = 'barracks' | 'stables' | 'armoury' | 'hall' | 'house' | 'tent'

export type FortFeature =
  /** your camp (line 0): tents and the war table round its centre */
  | { k: 'camp'; line: 0; x: number; z: number; r: number }
  /** the Long Road's valley (10.16): its middle line and half width at each point; rock walls rise outside it */
  | { k: 'valley'; line: 0; id: string; pts: Pt[]; half: number[]; h: number; edge: number }
  /** a packed-earth road along `pts`, `w` wide (paint and art only) */
  | { k: 'road'; line: FortLine; id: string; pts: Pt[]; w: number }
  /** a stream across the valley along `pts` (knee deep: wade it, or take the bridge) */
  | { k: 'stream'; line: FortLine; id: string; pts: Pt[]; w: number; depth: number }
  /** a round earth hill (a hill fort stands on it): flat top, `h` high, `r` to its foot */
  | { k: 'hill'; line: FortLine; id: string; x: number; z: number; r: number; h: number }
  /** a trench cut into the ground along `pts` (crossable: its sides are slopes; cover, not a wall) */
  | { k: 'trench'; line: FortLine; pts: Pt[]; w: number; depth: number }
  /** a run of wooden stakes along `pts` (blocks; Fire burns a section open) */
  | { k: 'palisade'; line: FortLine; id: string; pts: Pt[]; h: number }
  /** plank bridge over a trench and a gap in its palisade, `w` wide, running along `yaw` */
  | { k: 'crossing'; line: FortLine; x: number; z: number; w: number; len: number; yaw: number }
  /** a square wooden watch fort: `size` across, walls `wallH`, a corner tower, its gate in the south wall */
  | { k: 'fort'; line: FortLine; id: string; x: number; z: number; size: number; wallH: number; gateW: number; tower: Pt }
  /** the stone star fort: its outline (closed), walls `wallH`, its gate where the outline dips at the south */
  | { k: 'redoubt'; line: FortLine; x: number; z: number; outline: Pt[]; wallH: number; gate: Pt; gateW: number }
  /** a catapult battery: a ring of sandbags `r` round a catapult, open at the back (north) */
  | { k: 'battery'; line: FortLine; id: string; x: number; z: number; r: number }
  /** the flooded moat along `pts` (waist deep: you wade at half speed), `w` wide */
  | { k: 'moat'; line: FortLine; pts: Pt[]; w: number; depth: number }
  /** the drawbridge over the moat */
  | { k: 'bridge'; line: FortLine; x: number; z: number; w: number; len: number; yaw: number; deck?: { rise: number; hump: number } }
  /** a wall: its sections in order, height and thickness */
  | { k: 'wall'; line: FortLine; id: 'curtain' | 'inner' | 'village'; sections: WallSection[]; h: number; th: number }
  /** a tower on a wall (round, roofed), `h` tall */
  | { k: 'tower'; line: FortLine; id: string; x: number; z: number; r: number; h: number }
  /** a gatehouse: two drum towers either side of the gate, the gate `gateW` wide facing south */
  | { k: 'gatehouse'; line: FortLine; id: string; x: number; z: number; gateW: number; towerR: number; h: number }
  /** a building in the bailey: `w` along x, `d` along z (before `yaw`) */
  | { k: 'building'; line: FortLine; id: string; kind: BuildingKind; x: number; z: number; w: number; d: number; h: number; yaw: number }
  /** the raised rock the inner ward stands on, and the ramp road up to the inner gate */
  | { k: 'rock'; line: FortLine; x0: number; x1: number; z0: number; z1: number; h: number; ramp: { x: number; w: number; z0: number; z1: number } }
  /** the great keep: `w` square, `h` tall, its door on the south side */
  | { k: 'keep'; line: FortLine; x: number; z: number; w: number; h: number }
  /** the Hollow Throne (the enemy core) on the keep's steps */
  | { k: 'throne'; line: FortLine; x: number; z: number; r: number }
  /** an objective: capture (stand in it), hold (stand in it for a time once inside), throne (break it) */
  | { k: 'zone'; line: FortLine; id: string; kind: 'capture' | 'hold' | 'throne'; x: number; z: number; r: number }
  /** the valley's rock face (cliffs) along `pts`: blocks, and the ground rises behind it (10.2) */
  | { k: 'cliff'; line: FortLine; id: string; pts: Pt[] }
  /** where fighters come in: the war band's (forward spawns once their line is taken) or the garrison's reserve */
  | { k: 'spawn'; line: FortLine; id: string; side: 'band' | 'garrison'; x: number; z: number }
  /** a raised walk (wall walk, tower top, fort tower) where archers stand: the line `pts` at height `y` */
  | { k: 'walk'; line: FortLine; id: string; pts: Pt[]; y: number }

export const FORT = {
  /** half the valley's width where the lines cross it (m): the field edge */
  edge: 236,
  camp: { z: -215, r: 26 },
  outer: {
    z: -150,
    /** top width (the sides slope 1.5 m each, so the floor is 3 m), depth (10.2 cuts it into the ground) */
    trench: { w: 6, depth: 1.8 },
    /** the palisade stands this far north of the trench's middle (on its lip), `h` tall */
    palisade: { off: 4.2, h: 2.6 },
    crossings: [-120, 0, 120],
    crossW: 8,
    forts: [
      { id: 'fort-west', x: -150, z: -125 },
      { id: 'fort-east', x: 150, z: -125 },
    ],
    fortSize: 22,
    fortWallH: 5,
    fortGate: 5,
    /** a gentle wobble in the trench and palisade (m) */
    wobble: 1.2,
  },
  redoubt: {
    x: 0,
    z: -55,
    /** star: outer points at the diagonals, the dips between them at N / E / S / W */
    outerR: 26,
    innerR: 14,
    wallH: 6,
    gateW: 7,
    /** the zig-zag trench in front of it: middle z, half the zig, tooth length */
    trench: { z: -95, zig: 5, tooth: 30, w: 6, depth: 2.2 },
    crossings: [-95, 0, 95],
    crossW: 8,
    batteries: [
      { id: 'battery-west', x: -110, z: -25 },
      { id: 'battery-east', x: 110, z: -25 },
    ],
    batteryR: 6,
  },
  curtain: {
    z: 40,
    /** the wall runs x -half … +half, rock cliffs from there to the field edge */
    half: 160,
    h: 16,
    th: 4,
    towers: [-160, -120, -40, 40, 120, 160],
    towerR: 6.5,
    towerH: 22,
    gateW: 10,
    gateTowerR: 7,
    gateH: 25,
    /** the weak sections (cracked, patched), centred on these x, this long */
    weak: [-80, 80],
    weakLen: 14,
    /** the flooded moat: width, the water's depth (the ditch is cut `depth` + 0.5 m: the water lies 0.5 m below its lips) */
    moat: { off: 12, w: 10, depth: 1.1 },
    bridge: { w: 8 },
  },
  bailey: {
    buildings: [
      { id: 'barracks-west', kind: 'barracks', x: -62, z: 76, w: 40, d: 12, h: 8 },
      { id: 'barracks-east', kind: 'barracks', x: 62, z: 76, w: 40, d: 12, h: 8 },
      { id: 'stables', kind: 'stables', x: -125, z: 92, w: 30, d: 14, h: 6 },
      { id: 'armoury', kind: 'armoury', x: 120, z: 94, w: 22, d: 16, h: 9 },
    ] as { id: string; kind: BuildingKind; x: number; z: number; w: number; d: number; h: number }[],
    armouryZone: { x: 120, z: 72, r: 9 },
  },
  inner: {
    /** the inner wall: a U from the field's north edge round the inner ward */
    x: 110,
    z: 120,
    h: 20,
    th: 4.5,
    gateW: 9,
    gateTowerR: 6,
    gateH: 28,
    towers: [{ x: -110, z: 120 }, { x: 110, z: 120 }, { x: -110, z: 180 }, { x: 110, z: 180 }],
    towerR: 6,
    towerH: 26,
    rockH: 6,
    /** the ramp road up the rock to the inner gate */
    ramp: { w: 12, from: 98 },
  },
  keep: { x: 0, z: 186, w: 48, h: 36 },
  throne: { r: 3, zoneR: 25, steps: 9 },
  /** the valley's rock: how far past the curtain wall's ends the cliff faces stand, their height, steepness */
  cliff: { inset: 3, h: 26, edge: 6 },
  /** shaping the ground (10.2): trench sides, the rock's edges, the flat pads under forts and buildings */
  ground: { side: 1.5, rockEdge: 2.5, padEdge: 6, fillEdge: 1.2 },
  /** capture zones */
  zoneR: { fort: 9, redoubt: 11, gate: 12 },
}

const yawOf = (ax: number, az: number, bx: number, bz: number) => Math.atan2(bx - ax, bz - az)

/** A small seeded random stream (mulberry32). */
function stream(seed: number): () => number {
  let a = (Math.floor(seed * 1000) ^ 0x9e3779b9) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The four corners of the 4-point star, alternating points and dips, starting at the south dip, clockwise. */
function starOutline(cx: number, cz: number, outer: number, inner: number): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i < 8; i++) {
    // i = 0: the south dip (angle measured from +z, so pi is south)
    const a = Math.PI + (i * Math.PI) / 4
    const r = i % 2 === 0 ? inner : outer
    out.push({ x: cx + Math.sin(a) * r, z: cz + Math.cos(a) * r })
  }
  return out
}

/**
 * Every feature of the fortress, south to north. The same seed always gives the same list. With the Long Road
 * (`def.road`, outposts.ts) the road's camp and five small bases come first as lines 0-5 and the citadel's lines
 * follow as 6-10 (its own camp is left out: the road's camp is the war band's).
 */
export function fortressFeatures(def: FortressDef): FortFeature[] {
  const cit = citadelFeatures(def)
  if (!def.road) return cit
  const shifted = cit
    .filter((f) => f.line > 0)
    .map((f) => ({ ...f, line: f.line + ROAD_LINES_N }) as FortFeature)
  return [...roadFeatures(def.seed), ...shifted]
}

/** The lines in order with their names, objectives and garrison: the citadel's alone, or the road's then the citadel's. */
export function fortLines(def: FortressDef): readonly LineInfo[] {
  if (!def.road) return FORT_LINES
  return [...ROAD_LINES, ...FORT_LINES.slice(1).map((l) => ({ ...l, line: l.line + ROAD_LINES_N }))]
}

function citadelFeatures(def: FortressDef): FortFeature[] {
  const rand = stream(def.seed)
  const E = FORT.edge
  const f: FortFeature[] = []
  // 0. your camp
  f.push({ k: 'camp', line: 0, x: 0, z: FORT.camp.z, r: FORT.camp.r })
  f.push({ k: 'spawn', line: 0, id: 'camp', side: 'band', x: 0, z: FORT.camp.z + 6 })

  // 1. Outer Works: a trench right across, the palisade on its north lip broken only at the crossings
  const O = FORT.outer
  const wob = () => (rand() - 0.5) * 2 * O.wobble
  const tpts: Pt[] = []
  for (let x = -E - 2; x < E + 2 - 6; x += 24) tpts.push({ x, z: O.z + wob() })
  tpts.push({ x: E + 2, z: O.z + wob() })
  f.push({ k: 'trench', line: 1, pts: tpts, w: O.trench.w, depth: O.trench.depth })
  // the palisade: one run between each pair of gaps (so a burnt run can be told apart)
  const gaps = [...O.crossings].sort((a, b) => a - b)
  const stops = [-E - 2, ...gaps.flatMap((g) => [g - O.crossW / 2, g + O.crossW / 2]), E + 2]
  for (let i = 0; i < stops.length; i += 2) {
    const a = stops[i]
    const b = stops[i + 1]
    const pts: Pt[] = []
    const n = Math.max(1, Math.ceil((b - a) / 12))
    for (let j = 0; j <= n; j++) {
      const x = a + ((b - a) * j) / n
      // the ends meet the crossings square on (no wobble there)
      const end = j === 0 || j === n
      pts.push({ x, z: O.z + O.palisade.off + (end ? 0 : wob() * 0.5) })
    }
    f.push({ k: 'palisade', line: 1, id: `palisade-${i / 2}`, pts, h: O.palisade.h })
  }
  for (const x of O.crossings) f.push({ k: 'crossing', line: 1, x, z: O.z + O.palisade.off / 2, w: O.crossW, len: O.trench.w + O.palisade.off + 2, yaw: 0 })
  for (const fo of O.forts) {
    const s = O.fortSize / 2
    // the tower stands in the corner away from the valley's middle, at the back
    const tower = { x: fo.x + Math.sign(fo.x) * (s - 2), z: fo.z + s - 2 }
    f.push({ k: 'fort', line: 1, id: fo.id, x: fo.x, z: fo.z, size: O.fortSize, wallH: O.fortWallH, gateW: O.fortGate, tower })
    f.push({ k: 'zone', line: 1, id: fo.id, kind: 'capture', x: fo.x, z: fo.z, r: FORT.zoneR.fort })
    f.push({ k: 'spawn', line: 1, id: fo.id, side: 'band', x: fo.x, z: fo.z - 3 })
    f.push({ k: 'spawn', line: 1, id: `${fo.id}-garrison`, side: 'garrison', x: fo.x, z: fo.z + 4 })
    f.push({ k: 'walk', line: 1, id: `${fo.id}-tower`, pts: [{ x: tower.x - 1.5, z: tower.z }, { x: tower.x + 1.5, z: tower.z }], y: O.fortWallH + 3 })
    f.push({ k: 'walk', line: 1, id: `${fo.id}-wall`, pts: [{ x: fo.x - s + 1, z: fo.z + s - 1 }, { x: fo.x + s - 1, z: fo.z + s - 1 }], y: O.fortWallH - 1.2 })
  }

  // 2. Redoubt Line: the zig-zag trench in front, the star fort, the batteries behind
  const R = FORT.redoubt
  const zz: Pt[] = []
  let up = rand() < 0.5
  for (let x = -E - 2; x < E + 2 - 6; x += R.trench.tooth) {
    zz.push({ x, z: R.trench.z + (up ? R.trench.zig : -R.trench.zig) })
    up = !up
  }
  zz.push({ x: E + 2, z: R.trench.z + (up ? R.trench.zig : -R.trench.zig) })
  f.push({ k: 'trench', line: 2, pts: zz, w: R.trench.w, depth: R.trench.depth })
  for (const x of R.crossings) f.push({ k: 'crossing', line: 2, x, z: zigZ(zz, x), w: R.crossW, len: R.trench.w + 2, yaw: 0 })
  const outline = starOutline(R.x, R.z, R.outerR, R.innerR)
  f.push({ k: 'redoubt', line: 2, x: R.x, z: R.z, outline, wallH: R.wallH, gate: outline[0], gateW: R.gateW })
  f.push({ k: 'zone', line: 2, id: 'redoubt', kind: 'capture', x: R.x, z: R.z, r: FORT.zoneR.redoubt })
  f.push({ k: 'spawn', line: 2, id: 'redoubt', side: 'band', x: R.x, z: R.z - 6 })
  f.push({ k: 'spawn', line: 2, id: 'redoubt-garrison', side: 'garrison', x: R.x, z: R.z + 8 })
  // the redoubt's wall walk: its outline, 1.2 m under the top
  f.push({ k: 'walk', line: 2, id: 'redoubt-walk', pts: [...outline.slice(1), outline[0]].map((p) => ({ x: R.x + (p.x - R.x) * 0.9, z: R.z + (p.z - R.z) * 0.9 })), y: R.wallH - 1.2 })
  for (const b of R.batteries) f.push({ k: 'battery', line: 2, id: b.id, x: b.x, z: b.z, r: R.batteryR })

  // 3. the Curtain Wall: moat, drawbridge, the wall from cliff to cliff, towers, the gatehouse, weak sections
  const C = FORT.curtain
  const mz = C.z - C.moat.off
  f.push({ k: 'moat', line: 3, pts: [{ x: -C.half, z: mz }, { x: C.half, z: mz }], w: C.moat.w, depth: C.moat.depth })
  f.push({ k: 'bridge', line: 3, x: 0, z: mz, w: C.bridge.w, len: C.moat.w + 4, yaw: 0 })
  const sections: WallSection[] = []
  // the points where the wall changes kind, west to east
  const marks: { a: number; b: number; kind: WallSection['kind']; id: string }[] = [
    { a: -E - 2, b: -C.half, kind: 'cliff', id: 'cliff-west' },
    { a: C.half, b: E + 2, kind: 'cliff', id: 'cliff-east' },
    { a: -C.gateW / 2, b: C.gateW / 2, kind: 'gate', id: 'gate' },
    ...C.weak.map((x, i) => ({ a: x - C.weakLen / 2, b: x + C.weakLen / 2, kind: 'weak' as const, id: `weak-${i === 0 ? 'west' : 'east'}` })),
  ]
  marks.sort((a, b) => a.a - b.a)
  let at = marks[0].a
  let n = 0
  for (const m of marks) {
    if (m.a > at + 1e-6) sections.push({ id: `curtain-${n++}`, ax: at, az: C.z, bx: m.a, bz: C.z, kind: 'normal' })
    sections.push({ id: m.id, ax: m.a, az: C.z, bx: m.b, bz: C.z, kind: m.kind })
    at = m.b
  }
  f.push({ k: 'wall', line: 3, id: 'curtain', sections, h: C.h, th: C.th })
  for (const x of C.towers) f.push({ k: 'tower', line: 3, id: `curtain-tower-${x}`, x, z: C.z, r: C.towerR, h: C.towerH })
  f.push({ k: 'gatehouse', line: 3, id: 'gatehouse', x: 0, z: C.z, gateW: C.gateW, towerR: C.gateTowerR, h: C.gateH })
  f.push({ k: 'zone', line: 3, id: 'gate-yard', kind: 'hold', x: 0, z: C.z + 14, r: FORT.zoneR.gate })
  f.push({ k: 'spawn', line: 3, id: 'gate-yard', side: 'band', x: 0, z: C.z + 10 })
  // the valley's sides north of the wall: rock faces from the wall's ends to the field's north edge
  for (const sx of [-1, 1]) f.push({ k: 'cliff', line: 3, id: sx < 0 ? 'cliff-west' : 'cliff-east', pts: [{ x: sx * (C.half + FORT.cliff.inset), z: C.z }, { x: sx * (C.half + FORT.cliff.inset), z: E + 2 }] })
  f.push({ k: 'walk', line: 3, id: 'curtain-walk', pts: [{ x: -C.half, z: C.z }, { x: C.half, z: C.z }], y: C.h - 1.2 })

  // 4. the Outer Bailey
  const B = FORT.bailey
  for (const b of B.buildings) f.push({ k: 'building', line: 4, id: b.id, kind: b.kind, x: b.x, z: b.z, w: b.w, d: b.d, h: b.h, yaw: 0 })
  for (const b of B.buildings) if (b.kind === 'barracks') f.push({ k: 'spawn', line: 4, id: `${b.id}-garrison`, side: 'garrison', x: b.x, z: b.z - b.d / 2 - 3 })
  f.push({ k: 'zone', line: 4, id: 'armoury', kind: 'capture', x: B.armouryZone.x, z: B.armouryZone.z, r: B.armouryZone.r })
  // the foot of the ramp road before the inner gate (10.6: reaching and holding it takes the bailey)
  f.push({ k: 'zone', line: 4, id: 'inner-yard', kind: 'hold', x: 0, z: FORT.inner.ramp.from + 4, r: FORT.zoneR.gate })

  // 5. the Inner Ward: the rock, the U of the inner wall, its gatehouse, the keep and the Throne
  const I = FORT.inner
  f.push({ k: 'rock', line: 5, x0: -I.x - 6, x1: I.x + 6, z0: I.z - 6, z1: E + 2, h: I.rockH, ramp: { x: 0, w: I.ramp.w, z0: I.ramp.from, z1: I.z - 6 } })
  const ins: WallSection[] = [
    { id: 'inner-west', ax: -I.x, az: E + 2, bx: -I.x, bz: I.z, kind: 'normal' },
    { id: 'inner-south-west', ax: -I.x, az: I.z, bx: -I.gateW / 2, bz: I.z, kind: 'normal' },
    { id: 'inner-gate', ax: -I.gateW / 2, az: I.z, bx: I.gateW / 2, bz: I.z, kind: 'gate' },
    { id: 'inner-south-east', ax: I.gateW / 2, az: I.z, bx: I.x, bz: I.z, kind: 'normal' },
    { id: 'inner-east', ax: I.x, az: I.z, bx: I.x, bz: E + 2, kind: 'normal' },
  ]
  f.push({ k: 'wall', line: 5, id: 'inner', sections: ins, h: I.h, th: I.th })
  for (const t of I.towers) f.push({ k: 'tower', line: 5, id: `inner-tower-${t.x}-${t.z}`, x: t.x, z: t.z, r: I.towerR, h: I.towerH })
  f.push({ k: 'gatehouse', line: 5, id: 'inner-gatehouse', x: 0, z: I.z, gateW: I.gateW, towerR: I.gateTowerR, h: I.gateH })
  f.push({ k: 'walk', line: 5, id: 'inner-walk', pts: [{ x: -I.x, z: E }, { x: -I.x, z: I.z }, { x: I.x, z: I.z }, { x: I.x, z: E }], y: I.rockH + I.h - 1.2 })
  const K = FORT.keep
  f.push({ k: 'keep', line: 5, x: K.x, z: K.z, w: K.w, h: K.h })
  const tz = K.z - K.w / 2 - FORT.throne.steps
  f.push({ k: 'throne', line: 5, x: K.x, z: tz, r: FORT.throne.r })
  f.push({ k: 'zone', line: 5, id: 'throne', kind: 'throne', x: K.x, z: tz, r: FORT.throne.zoneR })
  f.push({ k: 'spawn', line: 5, id: 'keep-garrison', side: 'garrison', x: K.x - 12, z: K.z - K.w / 2 - 3 })
  f.push({ k: 'spawn', line: 5, id: 'inner-gate', side: 'band', x: 0, z: I.z + 10 })
  return f
}

/** The zig-zag trench's z at x (straight between its corners). */
function zigZ(pts: Pt[], x: number): number {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    if (x >= a.x && x <= b.x) return a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x)
  }
  return pts[0].z
}

export interface Circle {
  x: number
  z: number
  r: number
}

/** Circles of radius r every `step` m along a segment (both ends included). */
function along(out: Circle[], ax: number, az: number, bx: number, bz: number, r: number, step = r * 0.8): void {
  const len = Math.hypot(bx - ax, bz - az)
  const n = Math.max(1, Math.ceil(len / step))
  for (let i = 0; i <= n; i++) out.push({ x: ax + ((bx - ax) * i) / n, z: az + ((bz - az) * i) / n, r })
}

/** Circles filling a rectangle (centre, half sizes, turned by yaw): for solid props drawn by the base art. */
export function rectCircles(cx: number, cz: number, hw: number, hd: number, yaw: number): Circle[] {
  const out: Circle[] = []
  fillRect(out, cx, cz, hw, hd, yaw)
  return out
}

/** Circles along a line (a fence or a rail): for solid props drawn by the base art. */
export function lineCircles(ax: number, az: number, bx: number, bz: number, r: number): Circle[] {
  const out: Circle[] = []
  along(out, ax, az, bx, bz, r)
  return out
}

/** Circles filling a rectangle (centre, half sizes, turned by yaw). */
function fillRect(out: Circle[], cx: number, cz: number, hw: number, hd: number, yaw: number): void {
  const r = Math.min(2.5, Math.min(hw, hd))
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const nx = Math.max(1, Math.ceil((hw * 2) / (r * 1.4)))
  const nz = Math.max(1, Math.ceil((hd * 2) / (r * 1.4)))
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= nz; j++) {
      const lx = -hw + r * 0.7 + ((hw * 2 - r * 1.4) * i) / nx
      const lz = -hd + r * 0.7 + ((hd * 2 - r * 1.4) * j) / nz
      out.push({ x: cx + lx * c + lz * s, z: cz - lx * s + lz * c, r })
    }
  }
}

/**
 * The blocking circles (the same kind the cities and ruins use). `open`: ids of things that are open now
 * (a broken gate 'gate' / 'inner-gate', a breached 'weak-west', a burnt 'palisade-2', a fort gate is always
 * open). Gates and weak sections block until they are listed here; cliffs never open.
 */
export function fortressColliders(fs: readonly FortFeature[], open: ReadonlySet<string> = new Set()): Circle[] {
  const out: Circle[] = []
  for (const ft of fs) {
    switch (ft.k) {
      case 'palisade':
        if (open.has(ft.id)) break
        for (let i = 0; i + 1 < ft.pts.length; i++) along(out, ft.pts[i].x, ft.pts[i].z, ft.pts[i + 1].x, ft.pts[i + 1].z, 0.6)
        break
      case 'fort': {
        const s = ft.size / 2
        const g = ft.gateW / 2
        const x0 = ft.x - s
        const x1 = ft.x + s
        const z0 = ft.z - s
        const z1 = ft.z + s
        along(out, x0, z1, x1, z1, 0.7)
        along(out, x0, z0, x0, z1, 0.7)
        along(out, x1, z0, x1, z1, 0.7)
        // the south wall either side of the gate
        along(out, x0, z0, ft.x - g - 0.7, z0, 0.7)
        along(out, ft.x + g + 0.7, z0, x1, z0, 0.7)
        out.push({ x: ft.tower.x, z: ft.tower.z, r: 2.2 })
        break
      }
      case 'redoubt': {
        const o = ft.outline
        for (let i = 0; i < o.length; i++) {
          const a = o[i]
          const b = o[(i + 1) % o.length]
          // the two walls that meet at the south dip stop short of it: the gate
          const g = ft.gateW / 2 + 0.8
          const trimA = i === 0 ? g : 0
          const trimB = (i + 1) % o.length === 0 ? g : 0
          const len = Math.hypot(b.x - a.x, b.z - a.z)
          const ux = (b.x - a.x) / len
          const uz = (b.z - a.z) / len
          along(out, a.x + ux * trimA, a.z + uz * trimA, b.x - ux * trimB, b.z - uz * trimB, 1.1)
        }
        break
      }
      case 'battery': {
        // a ring of sandbags, open to the north (the crew's way in)
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2
          if (Math.cos(ang) > 0.75) continue
          out.push({ x: ft.x + Math.sin(ang) * ft.r, z: ft.z + Math.cos(ang) * ft.r, r: 0.8 })
        }
        out.push({ x: ft.x, z: ft.z, r: 1.6 })
        break
      }
      case 'wall':
        ft.sections.forEach((s, i) => {
          if (s.kind === 'opening' || ((s.kind === 'gate' || s.kind === 'weak') && open.has(s.id))) return
          const r = s.kind === 'cliff' ? 3 : ft.th / 2
          // a run's end circles stop short of a gate or a weak section beside it (they block on their own while shut)
          const opening = (n: WallSection | undefined) => !!n && s.kind !== 'gate' && s.kind !== 'weak' && (n.kind === 'gate' || n.kind === 'weak' || n.kind === 'opening')
          const len = Math.hypot(s.bx - s.ax, s.bz - s.az)
          const ux = (s.bx - s.ax) / len
          const uz = (s.bz - s.az) / len
          const ta = opening(ft.sections[i - 1]) ? r : 0
          const tb = opening(ft.sections[i + 1]) ? r : 0
          along(out, s.ax + ux * ta, s.az + uz * ta, s.bx - ux * tb, s.bz - uz * tb, r)
        })
        break
      case 'tower':
        out.push({ x: ft.x, z: ft.z, r: ft.r })
        break
      case 'cliff':
        for (let i = 0; i + 1 < ft.pts.length; i++) along(out, ft.pts[i].x, ft.pts[i].z, ft.pts[i + 1].x, ft.pts[i + 1].z, 3)
        break
      case 'valley': {
        // both rock walls a little inside their foot, joined across the closed ends
        const { west, east } = valleyWalls()
        const ring = [...west, ...east.reverse()]
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i]
          const b = ring[(i + 1) % ring.length]
          along(out, a.x, a.z, b.x, b.z, 3)
        }
        break
      }
      case 'rock':
        // the rock's back face is a sheer drop: on the Long Road the valley runs on past it, and nobody climbs
        // round behind the inner wall's U into the inner ward
        along(out, ft.x0, ft.z1, ft.x1, ft.z1, 2)
        break
      case 'gatehouse':
        for (const side of [-1, 1]) out.push({ x: ft.x + side * (ft.gateW / 2 + ft.towerR), z: ft.z, r: ft.towerR })
        break
      case 'building':
        fillRect(out, ft.x, ft.z, ft.w / 2, ft.d / 2, ft.yaw)
        break
      case 'keep':
        fillRect(out, ft.x, ft.z, ft.w / 2, ft.w / 2, 0)
        break
      case 'throne':
        out.push({ x: ft.x, z: ft.z, r: ft.r })
        break
      default:
        break
    }
  }
  return out
}

/** A line: its name, the objective, the zone ids to take (or the Throne), Legion soldiers per garrison post, which part of the map. */
export interface LineInfo {
  line: FortLine
  name: string
  goal: string
  zones: readonly string[]
  /** stand-in Legion soldiers per garrison spawn on this line (assault.ts, until 10.7's horde) */
  garrison: number
  group: 'road' | 'citadel'
}

/** The citadel's lines in order. */
export const FORT_LINES: readonly LineInfo[] = [
  { line: 0, name: 'Your camp', goal: 'Gather the war band.', zones: [], garrison: 0, group: 'citadel' },
  { line: 1, name: 'The Outer Works', goal: 'Take the watch forts', zones: ['fort-west', 'fort-east'], garrison: 6, group: 'citadel' },
  { line: 2, name: 'The Redoubt Line', goal: 'Take the redoubt', zones: ['redoubt'], garrison: 10, group: 'citadel' },
  { line: 3, name: 'The Curtain Wall', goal: 'Break in and hold the gate yard', zones: ['gate-yard'], garrison: 0, group: 'citadel' },
  { line: 4, name: 'The Outer Bailey', goal: 'Reach the inner gate and hold the ramp (the armoury gives tickets)', zones: ['inner-yard'], garrison: 8, group: 'citadel' },
  { line: 5, name: 'The Inner Ward', goal: 'Break the Hollow Throne', zones: ['throne'], garrison: 12, group: 'citadel' },
]

/** Features of one kind (typed). */
export function featuresOf<K extends FortFeature['k']>(fs: readonly FortFeature[], k: K): Extract<FortFeature, { k: K }>[] {
  return fs.filter((f) => f.k === k) as Extract<FortFeature, { k: K }>[]
}

/** The feature's rough ground cover for overlap checks: centre and radius. */
export function footprint(ft: FortFeature): Circle | null {
  switch (ft.k) {
    case 'fort':
      return { x: ft.x, z: ft.z, r: (ft.size / 2) * Math.SQRT2 }
    case 'redoubt':
      return { x: ft.x, z: ft.z, r: FORT.redoubt.outerR }
    case 'battery':
      return { x: ft.x, z: ft.z, r: ft.r + 1 }
    case 'building':
      return { x: ft.x, z: ft.z, r: Math.hypot(ft.w, ft.d) / 2 }
    case 'keep':
      return { x: ft.x, z: ft.z, r: (ft.w / 2) * Math.SQRT2 }
    case 'tower':
      return { x: ft.x, z: ft.z, r: ft.r }
    case 'camp':
      return { x: ft.x, z: ft.z, r: ft.r }
    case 'hill':
      return { x: ft.x, z: ft.z, r: ft.r }
    default:
      return null
  }
}

/** Heading of a segment (radians, 0 = +z), exported for the art. */
export const segmentYaw = yawOf

/**
 * How the fortress shapes the ground (10.2), for terrain.ts. Heights are added to the map's hills:
 * - `cut`: a channel along a segment (trench, moat), `depth` deep across its floor, sloping up over `side` m to
 *   ground level at `half` m from the line;
 * - `fill`: a crossing or bridge: no cut inside the rectangle (centre, half sizes along x / z), blended over `edge`;
 * - `deck`: a plank bridge's deck you walk on (`deckLift`): `rise` over the banks, humped `hump` more in the middle;
 * - `raise`: the inner ward's rock: `h` up inside the rectangle, steep edges `edge` wide, and its ramp road;
 * - `cliff`: the valley sides: `h` up past the line x = ±`x` north of `z`, over `edge` m;
 * - `pad`: flat ground at the hills' height at the centre, under a fort, the redoubt, a battery, the camp.
 */
export type GroundShape =
  | { t: 'cut'; ax: number; az: number; bx: number; bz: number; half: number; side: number; depth: number }
  | { t: 'fill'; x: number; z: number; hx: number; hz: number; edge: number }
  | { t: 'deck'; x: number; z: number; hx: number; hz: number; rise: number; hump: number }
  | { t: 'raise'; x0: number; x1: number; z0: number; z1: number; h: number; edge: number; ramp: { x: number; w: number; z0: number; z1: number } }
  | { t: 'cliff'; x: number; z: number; h: number; edge: number }
  | { t: 'pad'; x: number; z: number; r: number; edge: number }
  | { t: 'valley'; pts: { x: number; z: number; half: number }[]; h: number; edge: number }
  | { t: 'hill'; x: number; z: number; r: number; h: number }

/** The deck's ramp at each end and the skirt past its sides (m). */
export const DECK = { ramp: 2.5, skirt: 0.5 }

/**
 * How far a plank bridge's deck stands over the banks at (x, z) (a `deck` ground shape, along z): `rise` up a ramp
 * from each end, plus the hump, highest in the middle; nothing past its sides or ends. Added to the ground's height,
 * so everyone walks over the bridge on its planks (Tim, 13 Dec: "the wood bridges ... solid").
 */
export function deckLift(d: { x: number; z: number; hx: number; hz: number; rise: number; hump: number }, x: number, z: number): number {
  const along = Math.abs(z - d.z)
  const side = Math.abs(x - d.x)
  if (along >= d.hz || side >= d.hx + DECK.skirt) return 0
  const t = (z - d.z + d.hz) / (2 * d.hz)
  const ramp = Math.min(1, (d.hz - along) / DECK.ramp)
  const lift = d.rise * ramp * ramp * (3 - 2 * ramp) + d.hump * Math.sin(Math.PI * t)
  // its sides drop off over a short skirt (the ground mesh's slope under the edge planks)
  return side <= d.hx ? lift : lift * (1 - (side - d.hx) / DECK.skirt)
}

export function fortressGround(fs: readonly FortFeature[]): GroundShape[] {
  const G = FORT.ground
  const out: GroundShape[] = []
  for (const f of fs) {
    if (f.k === 'valley') {
      out.push({ t: 'valley', pts: f.pts.map((p, i) => ({ x: p.x, z: p.z, half: f.half[i] })), h: f.h, edge: f.edge })
    } else if (f.k === 'hill') {
      out.push({ t: 'hill', x: f.x, z: f.z, r: f.r, h: f.h })
    } else if (f.k === 'stream') {
      for (let i = 0; i + 1 < f.pts.length; i++) out.push({ t: 'cut', ax: f.pts[i].x, az: f.pts[i].z, bx: f.pts[i + 1].x, bz: f.pts[i + 1].z, half: f.w / 2, side: G.side * 2, depth: f.depth + 0.4 })
    } else if (f.k === 'trench' || f.k === 'moat') {
      // the moat's ditch is half a metre deeper than its water
      const depth = f.k === 'moat' ? f.depth + 0.5 : f.depth
      for (let i = 0; i + 1 < f.pts.length; i++) out.push({ t: 'cut', ax: f.pts[i].x, az: f.pts[i].z, bx: f.pts[i + 1].x, bz: f.pts[i + 1].z, half: f.w / 2, side: G.side, depth })
    } else if (f.k === 'crossing' || f.k === 'bridge') {
      out.push({ t: 'fill', x: f.x, z: f.z, hx: f.w / 2, hz: f.len / 2, edge: G.fillEdge })
      if (f.k === 'bridge' && f.deck) out.push({ t: 'deck', x: f.x, z: f.z, hx: f.w / 2, hz: f.len / 2, rise: f.deck.rise, hump: f.deck.hump })
    } else if (f.k === 'rock') {
      out.push({ t: 'raise', x0: f.x0, x1: f.x1, z0: f.z0, z1: f.z1, h: f.h, edge: G.rockEdge, ramp: f.ramp })
    } else if (f.k === 'fort') {
      out.push({ t: 'pad', x: f.x, z: f.z, r: (f.size / 2) * Math.SQRT2 + 1, edge: G.padEdge })
    } else if (f.k === 'redoubt') {
      out.push({ t: 'pad', x: f.x, z: f.z, r: FORT.redoubt.outerR + 1, edge: G.padEdge })
    } else if (f.k === 'battery' || f.k === 'camp') {
      out.push({ t: 'pad', x: f.x, z: f.z, r: f.r + 1, edge: G.padEdge })
    }
  }
  const C = FORT.curtain
  out.push({ t: 'cliff', x: C.half + FORT.cliff.inset, z: C.z - 3, h: FORT.cliff.h, edge: FORT.cliff.edge })
  return out
}
