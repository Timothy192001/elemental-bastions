// Armies of benders (MASTER_PLAN 8.3): pure rules for big battles. No DOM, no three.js.
//
// A battle can field up to 100 benders a side (the Army row of the match setup; sizes and caps in
// modes.ts). Nobody is a captain any more: every soldier is one of the four classes. Drawing hundreds
// of full captains is far too slow (each is ~18 draw calls and its own skeleton), so only the few nearest the camera are full captains; everyone else is
// drawn by the crowd (crowd.ts): the same model, simplified, with its animation baked into a texture and
// one instanced draw per part per element. This file decides who is drawn which way, which baked clip a
// crowd soldier shows and which frame of it, and how often a far bot thinks.

export const ARMY = {
  /** full captains besides the player, by quality tier (low, medium, high) */
  full: [6, 10, 14] as const,
  /** a full captain further than this (m from the camera) is always drawn by the crowd */
  fullRange: 34,
  /** a fighter already drawn full keeps it until another is this much (m) nearer: no flicker at the edge */
  keep: 3,
  /** frames per second the clips are baked at (the shader blends between two frames) */
  bakeFps: 20,
  /** triangles of one crowd soldier (the full captain is ~38k near, ~12k at its furthest level) */
  crowdTris: 3200,
  /** biggest simplification error allowed (m): keeps the outline right */
  crowdCell: 0.25,
  /** past this distance (m) a crowd soldier uses the far level: ~ARMY.farTris triangles, no shadow */
  farFrom: 40,
  /** on a touch phone the far level starts nearer (a 1,000-triangle soldier is a few dozen pixels tall there): the
   * horde's hundreds stay inside a phone's triangle budget (tools/shots/horde-bench.cjs) */
  farFromPhone: 20,
  farTris: 1000,
  farCell: 0.45,
  /** bots further than `thinkNear` m from the camera think every `thinkSlow` s instead of every tick */
  thinkNear: 45,
  thinkSlow: 0.25,
  /** more fighters than this is a big battle (the classic 5 a team is 21) */
  bigFrom: 60,
  /** spatial grid cell (m) for finding the nearest foe among hundreds */
  cell: 10,
} as const

/** Where the `k`th soldier of a big opening army stands: a sunflower spiral round the spawn point. */
export function armySpot(k: number, x: number, z: number): { x: number; z: number } {
  const a = k * 2.39996
  const r = 2 + Math.sqrt(k) * 1.6
  return { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r }
}

// ---- baked clips ----

/** The clips the crowd bakes. Times are seconds in the source clip. */
export type CrowdClip = 'idle' | 'run' | 'punch' | 'hit' | 'death' | 'walk' | 'sprint' | 'stumble'
/** Baked in this order (look plan Step 29 added walk, sprint and the stumble (Hit_Chest) after the first five). */
export const CROWD_CLIPS: readonly CrowdClip[] = ['idle', 'run', 'punch', 'hit', 'death', 'walk', 'sprint', 'stumble']
/** The looping clips. */
export const CROWD_LOOPS: readonly CrowdClip[] = ['idle', 'run', 'walk', 'sprint']

/**
 * Look plan Step 29.2: crowd soldiers walk below `walkBelow` m/s, sprint above `sprintAbove`, jog between,
 * each clip played at the rate that makes its feet match the ground (`ground`: the clip's foot speed at rate
 * 1, the captain's `LOCO` numbers), within `rate`.
 */
export const CROWD_GAIT = {
  walkBelow: 2,
  sprintAbove: 6,
  ground: { walk: 0.8, run: 5.5, sprint: 5.8 } as Record<'walk' | 'run' | 'sprint', number>,
  rate: [0.6, 2] as const,
}

/** The moving clip for a ground speed. */
export function gaitClip(speed: number): 'walk' | 'run' | 'sprint' {
  return speed < CROWD_GAIT.walkBelow ? 'walk' : speed > CROWD_GAIT.sprintAbove ? 'sprint' : 'run'
}

/** Stride cycles to advance in `dt` s at `speed` m/s (the clip's whole loop is 1 cycle), so switching clip
 *  keeps the feet's phase. */
export function gaitCycles(speed: number, dt: number, dur: Record<CrowdClip, number>): number {
  const c = gaitClip(speed)
  const rate = Math.min(CROWD_GAIT.rate[1], Math.max(CROWD_GAIT.rate[0], speed / CROWD_GAIT.ground[c]))
  return (rate * dt) / Math.max(0.05, dur[c])
}

export interface ClipSpan {
  /** first baked frame (row) of this clip */
  start: number
  /** baked frames */
  frames: number
  loop: boolean
}

/** Frames to bake for a clip of `seconds` (a loop does not repeat its first frame at the end). */
export function bakeFrames(seconds: number, loop: boolean, fps: number = ARMY.bakeFps): number {
  const n = Math.max(1, Math.round(seconds * fps))
  return loop ? n : n + 1
}

/** Two baked frames and the blend between them for `t` seconds into a clip. */
export function frameAt(span: ClipSpan, t: number, fps: number = ARMY.bakeFps): { a: number; b: number; k: number } {
  const f = Math.max(0, t) * fps
  if (span.loop) {
    const p = ((f % span.frames) + span.frames) % span.frames
    const i = Math.floor(p)
    return { a: span.start + i, b: span.start + ((i + 1) % span.frames), k: p - i }
  }
  const last = span.frames - 1
  if (f >= last) return { a: span.start + last, b: span.start + last, k: 0 }
  const i = Math.floor(f)
  return { a: span.start + i, b: span.start + i + 1, k: f - i }
}

/** What a crowd soldier is doing, from the fighter's state (game.ts fills it). */
export interface CrowdLook {
  alive: boolean
  deadT: number
  /** seconds into a knockdown, -1 standing */
  downT: number
  /** knockdown fall / lie / rise lengths */
  fall: number
  lie: number
  rise: number
  /** seconds since the last stagger began and its length; seconds since the last clean hit */
  sinceStagger: number
  staggerLen: number
  hitT: number
  /** 0..1 through a swing, -1 = not swinging */
  swing: number
  /** ground speed m/s */
  speed: number
  /** this soldier's own stride phase (cycles; Step 29: any moving clip, so walk / jog / sprint keep the feet's
   *  phase) and idle clock (s) */
  stride: number
  idle: number
}

/** The clip and the seconds into it a crowd soldier shows. `hitDur` = the hit clip's length. */
export function crowdPose(s: CrowdLook, dur: Record<CrowdClip, number>): { clip: CrowdClip; t: number } {
  if (!s.alive) return { clip: 'death', t: s.deadT * 1.3 }
  if (s.downT >= 0) {
    const d = dur.death
    if (s.downT < s.fall + s.lie) return { clip: 'death', t: Math.min(d, (s.downT / (s.fall + 0.25)) * d) }
    if (s.downT < s.fall + s.lie + s.rise) return { clip: 'death', t: d * (1 - (s.downT - s.fall - s.lie) / s.rise) }
  }
  if (s.sinceStagger < s.staggerLen) return { clip: 'stumble', t: Math.min(dur.stumble, s.sinceStagger * 0.72) }
  if (s.swing >= 0) return { clip: 'punch', t: s.swing * dur.punch }
  if (s.hitT < 0.3) return { clip: 'hit', t: s.hitT }
  if (s.speed > 0.6) {
    const clip = gaitClip(s.speed)
    return { clip, t: (s.stride - Math.floor(s.stride)) * dur[clip] }
  }
  return { clip: 'idle', t: s.idle }
}

/** Run clip seconds to advance for `dt` s at `speed` m/s (the jog clip's feet move at `ground` m/s). */
export function strideStep(speed: number, dt: number, clipGround = 5.5): number {
  const rate = Math.min(1.85, Math.max(0.6, speed / clipGround))
  return rate * dt
}

// ---- who is drawn as a full captain ----

/**
 * Picks the fighters drawn as full captains: the `count` nearest within `range`, but one already full
 * stays full unless it is out of range or `keep` m further than the one that would replace it.
 * `dist[i]` is fighter i's distance from the camera (Infinity = dead / not eligible), `was[i]` whether
 * it was full last frame. Returns the chosen indices.
 */
export function pickFull(dist: readonly number[], was: readonly boolean[], count: number, range: number, keep: number): number[] {
  const order: number[] = []
  for (let i = 0; i < dist.length; i++) if (dist[i] <= range) order.push(i)
  // the ones already full count as `keep` m nearer
  const score = (i: number) => dist[i] - (was[i] ? keep : 0)
  order.sort((a, b) => score(a) - score(b))
  return order.slice(0, Math.max(0, count))
}

// ---- thinking ----

/**
 * Seconds between a bot's decisions: `base` (brain.ts) near the camera or in a small battle; further than
 * `thinkNear` m in a battle of more than `bigFrom` fighters, every `thinkSlow` s (it still moves and
 * fights every tick; only choosing a new goal waits).
 */
export function thinkInterval(distToCam: number, fighters: number, base: number, near: number = ARMY.thinkNear, slow: number = ARMY.thinkSlow): number {
  return fighters > ARMY.bigFrom && distToCam > near ? Math.max(base, slow) : base
}

// ---- the fighter grid ----

/** Grid cell key for a position (cells `size` m across; the field is under ±500 m). */
export function cellKey(x: number, z: number, size: number = ARMY.cell): number {
  const cx = Math.floor(x / size) + 512
  const cz = Math.floor(z / size) + 512
  return cx * 1024 + cz
}

/** The cell keys a circle of `r` around (x, z) touches. */
export function cellsAround(x: number, z: number, r: number, size: number = ARMY.cell, out: number[] = []): number[] {
  out.length = 0
  const x0 = Math.floor((x - r) / size), x1 = Math.floor((x + r) / size)
  const z0 = Math.floor((z - r) / size), z1 = Math.floor((z + r) / size)
  for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) out.push((cx + 512) * 1024 + (cz + 512))
  return out
}
