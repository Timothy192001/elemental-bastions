// The Ruined Plain's arena (Last Stand): one great square of broken Stoneward walls with an entrance
// in the middle of each side, corner keeps and gatehouse towers, the walls battered and caved in along
// their length. Pure and seeded: the pieces are ruin pieces (ruins.ts), so they are drawn by
// ruin-visuals.ts and bumped into through the same colliders. Also where the ruined houses go inside
// (thick along the walls, few in the open middle), the four entrances, and where the horde comes in.

import type { RuinPiece } from './ruins.ts'

export interface ArenaDef {
  /** centre to each wall (m) */
  half: number
  /** each entrance's width (m) */
  gate: number
}

export const ARENA = {
  /** the curtain wall: thickness, full height, the course of merlons on top */
  wallTh: 3.2,
  /** raised from 8.2 on 10 Dec (Tim: "make the walls higher") */
  wallH: 12,
  /** each wall run is cut into sections this long; a section stands whole, battered or caved in */
  section: 6,
  /** share of sections battered (jagged top) and caved in (a low stump and a heap of stone) */
  battered: 0.3,
  caved: 0.12,
  /** a caved-in section still stands this tall, so it blocks (m) */
  cavedMin: 1.8,
  /** the corner keeps and the gatehouse towers (square, m) */
  keepW: 11,
  keepH: 12.5,
  gateTowerW: 7.5,
  gateTowerH: 10.5,
  /** no ruins this close to the centre (the Heartstone's ground) */
  heartClear: 24,
  /** the open lane kept from each entrance to the centre (half width, m) */
  lane: 7,
  /** inside the walls past this share of `half` ruins stand thick; nearer the middle only `middleShare` of them */
  ringFrom: 0.58,
  middleShare: 0.16,
  /** clear ground kept inside the walls (m) */
  wallGap: 8,
  /** the horde comes out this far outside an entrance (m) */
  campOut: 18,
  /** The heroes hold this far out from the Heartstone towards each entrance (their "gates"), not at the walls: the team stays close enough to help each other. */
  heroHold: 20,
}

/** The four entrances: the middle of each wall, `ox`/`oz` the way out. */
export interface ArenaGate {
  x: number
  z: number
  ox: number
  oz: number
}

export function arenaGates(a: ArenaDef): ArenaGate[] {
  return [
    { x: 0, z: a.half, ox: 0, oz: 1 },
    { x: a.half, z: 0, ox: 1, oz: 0 },
    { x: 0, z: -a.half, ox: 0, oz: -1 },
    { x: -a.half, z: 0, ox: -1, oz: 0 },
  ]
}

/** Where the horde steps out at entrance `i` (spread across its width by `roll` in [0, 1)). */
export function arenaSpawn(a: ArenaDef, i: number, roll: number): { x: number; z: number } {
  const g = arenaGates(a)[((i % 4) + 4) % 4]
  const side = (roll - 0.5) * a.gate * 0.8
  const out = a.half + ARENA.campOut
  return { x: g.ox * out - g.oz * side, z: g.oz * out + g.ox * side }
}

/** Is (x, z) inside the walls? */
export function inArena(a: ArenaDef, x: number, z: number): boolean {
  return Math.max(Math.abs(x), Math.abs(z)) < a.half - ARENA.wallTh / 2
}

/**
 * Where to walk next on the way from (x, z) to (tx, tz) when the arena's wall lies between them: through the
 * nearest entrance (line up with it outside, then step through), else straight there. Fixes the horde that
 * spawned off to one side walking into the outside of the wall and never arriving (balance pass 9.7).
 */
export function arenaWay(a: ArenaDef, x: number, z: number, tx: number, tz: number, stuck = false): { x: number; z: number } {
  const inSelf = inArena(a, x, z)
  const inGoal = inArena(a, tx, tz)
  // stuck among the ruins inside: make for the nearest lane (kept clear from each entrance to the middle)
  if (stuck && inSelf && inGoal && Math.abs(x) > ARENA.lane && Math.abs(z) > ARENA.lane) {
    return Math.abs(x) < Math.abs(z) ? { x: 0, z: z * 0.85 } : { x: x * 0.85, z: 0 }
  }
  // the entrance nearest the one walking
  let best = arenaGates(a)[0]
  let bd = Infinity
  for (const g of arenaGates(a)) {
    const d = Math.hypot(x - g.x, z - g.z)
    if (d < bd) {
      bd = d
      best = g
    }
  }
  const g = best
  const out = (x - g.x) * g.ox + (z - g.z) * g.oz // how far out past the wall line
  const across = Math.abs((x - g.x) * -g.oz + (z - g.z) * g.ox) // how far off the entrance's middle
  // in the doorway itself: clear it on the goal's side before turning
  if (Math.abs(out) < ARENA.wallTh + 2 && across < a.gate / 2 && Math.abs(out) < Math.abs((tx - g.x) * g.ox + (tz - g.z) * g.oz)) {
    const k = (inGoal ? -1 : 1) * (ARENA.wallTh + 6)
    return { x: g.x + g.ox * k, z: g.z + g.oz * k }
  }
  if (inSelf === inGoal) return { x: tx, z: tz }
  const side = inSelf ? -1 : 1 // +1: the outside of the entrance
  const lined = across < a.gate * 0.3
  // not lined up yet: go to a point square in front of the entrance on your own side
  if (!lined && out * side > 1) {
    const k = side * (ARENA.wallTh + 6)
    return { x: g.x + g.ox * k, z: g.z + g.oz * k }
  }
  // lined up (or hugging the wall line): step through to the far side
  const k = -side * (ARENA.wallTh + 6)
  return { x: g.x + g.ox * k, z: g.z + g.oz * k }
}

/**
 * May a ruined house of radius r stand at (x, z)? `roll` in [0, 1) thins them out in the middle. Inside: off
 * the walls, the lanes and the Heartstone's ground, thick near the walls. Outside the walls: off the lanes.
 */
export function ruinSpot(a: ArenaDef, x: number, z: number, r: number, roll: number): boolean {
  const d = Math.max(Math.abs(x), Math.abs(z))
  // the lanes from each entrance to the centre, inside and out
  if (Math.abs(x) < ARENA.lane + r && Math.abs(z) > ARENA.heartClear * 0.5) return false
  if (Math.abs(z) < ARENA.lane + r && Math.abs(x) > ARENA.heartClear * 0.5) return false
  if (Math.hypot(x, z) < ARENA.heartClear + r) return false
  // the wall itself, and a walkway inside and out
  if (Math.abs(d - a.half) < ARENA.wallTh / 2 + ARENA.wallGap + r) return false
  if (d > a.half) return true
  if (d + r > a.half * ARENA.ringFrom) return true
  return roll < ARENA.middleShare
}

/** One arena piece group (a wall section, a keep), its centre and the ground it covers. */
export interface ArenaPart {
  x: number
  z: number
  r: number
  pieces: RuinPiece[]
}

/** The walls, keeps and gatehouses, seeded by `rand`. */
export function arenaParts(a: ArenaDef, rand: () => number): ArenaPart[] {
  const out: ArenaPart[] = []
  const H = a.half
  const g = a.gate / 2
  const kw = ARENA.keepW
  const tw = ARENA.gateTowerW
  const gates = arenaGates(a)
  // a square tower, its top battered when `broken`
  const keep = (x: number, z: number, w: number, h: number, broken: boolean) => {
    const pieces: RuinPiece[] = [{ t: 'keep', x, z, yaw: 0, w, h: broken ? h * (0.55 + rand() * 0.25) : h, broken: broken ? 0.4 + rand() * 0.5 : 0, seed: rand() }]
    // stone fallen from it
    for (let i = 0; i < (broken ? 4 : 2); i++) {
      const ang = rand() * Math.PI * 2
      const dd = w * 0.62 + rand() * 2.5
      const rr = 0.9 + rand() * (broken ? 1.6 : 0.8)
      const rx = x + Math.cos(ang) * dd
      const rz = z + Math.sin(ang) * dd
      // never in an entrance
      if (gates.some((gt) => Math.hypot(gt.x - rx, gt.z - rz) < g + rr + 2)) continue
      pieces.push({ t: 'rubble', x: rx, z: rz, r: rr, h: rr * 0.5, n: Math.round(8 + rr * 6) })
    }
    out.push({ x, z, r: w * 0.75, pieces })
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) keep(sx * H, sz * H, kw, ARENA.keepH, rand() < 0.5)
  // the four walls: run from the corner keep to the gatehouse, both sides of each entrance
  const sides = [
    { ax: 1, az: 0, nx: 0, nz: 1 }, // north wall (z = +H), along x
    { ax: 1, az: 0, nx: 0, nz: -1 }, // south
    { ax: 0, az: 1, nx: 1, nz: 0 }, // east (x = +H), along z
    { ax: 0, az: 1, nx: -1, nz: 0 }, // west
  ]
  for (const sd of sides) {
    const cx = sd.nx * H
    const cz = sd.nz * H
    const yaw = Math.atan2(sd.az, sd.ax) === 0 ? 0 : -Math.PI / 2
    // gatehouse towers either side of the entrance
    for (const s of [-1, 1]) keep(cx + sd.ax * s * (g + tw / 2), cz + sd.az * s * (g + tw / 2), tw, ARENA.gateTowerH, rand() < 0.35)
    for (const s of [-1, 1]) {
      const from = g + tw
      const to = H - kw / 2
      const n = Math.max(1, Math.round((to - from) / ARENA.section))
      const step = (to - from) / n
      let prevCaved = false
      for (let i = 0; i < n; i++) {
        const t = s * (from + step * (i + 0.5))
        const x = cx + sd.ax * t
        const z = cz + sd.az * t
        const u = rand()
        const caved: boolean = !prevCaved && u < ARENA.caved
        const battered = !caved && u < ARENA.caved + ARENA.battered
        prevCaved = caved
        const cols: number[] = []
        const nc = Math.round(step / 0.75)
        let v = ARENA.wallH * (0.65 + rand() * 0.3)
        for (let k = 0; k < nc; k++) {
          if (caved) {
            v = ARENA.cavedMin + rand() * 1.6 + (k === 0 || k === nc - 1 ? 2.5 * rand() : 0)
          } else if (battered) {
            v += (rand() - 0.5) * 1.8
            if (rand() < 0.15) v -= 1.6
            v = Math.max(ARENA.wallH * 0.45, Math.min(ARENA.wallH * 0.95, v))
          } else v = ARENA.wallH
          cols.push(+v.toFixed(3))
        }
        const pieces: RuinPiece[] = [{ t: 'rampart', x, z, yaw, len: step + 0.04, th: ARENA.wallTh, h: ARENA.wallH, cols, merlons: !caved && !battered, seed: rand() }]
        if (caved || (battered && rand() < 0.5)) {
          // the stone that came down, piled on both faces
          for (const face of [-1, 1]) {
            const rr = caved ? 2 + rand() * 1.5 : 1 + rand()
            const off = ARENA.wallTh / 2 + rr * 0.55
            pieces.push({ t: 'rubble', x: x + sd.nx * face * off + sd.ax * (rand() - 0.5) * step * 0.6, z: z + sd.nz * face * off + sd.az * (rand() - 0.5) * step * 0.6, r: rr, h: rr * (0.45 + rand() * 0.2), n: Math.round(10 + rr * 7) })
          }
          if (caved) {
            // a stretch of the wall lying flat inside
            const lh = ARENA.wallH * 0.55
            pieces.push({ t: 'slab', x: x - sd.nx * (ARENA.wallTh / 2 + lh * 0.45), z: z - sd.nz * (ARENA.wallTh / 2 + lh * 0.45), yaw, len: step * 0.7, th: 1.1, h: lh, tilt: (Math.PI / 2 - 0.15) * (sd.nx + sd.nz > 0 ? -1 : 1) })
          }
        }
        out.push({ x, z, r: step / 2 + 1, pieces })
      }
    }
  }
  return out
}

/** What a core says of itself over its stone (its name and its shaft of light): what they are called in the scene. */
export const CORE_SIGN = 'core-sign'

/** What a core is called in the scene, stone and sign together; its `userData.solid` is the circle fighters bump into. */
export const CORE_BODY = 'core-body'
