// Armies of benders (MASTER_PLAN 8.3): pure rules for big battles. No DOM, no three.js.
//
// A battle can now field 5 (classic), 25, 50 or 100 benders a team. Nobody is a captain any more: every
// soldier is one of the four classes. Drawing hundreds of full captains is far too slow (each is ~18 draw
// calls and its own skeleton), so only the few nearest the camera are full captains; everyone else is
// drawn by the crowd (crowd.ts): the same model, simplified, with its animation baked into a texture and
// one instanced draw per part per element. This file decides who is drawn which way, which baked clip a
// crowd soldier shows and which frame of it, and how often a far bot thinks.

import type { ModeBots } from './modes.ts'

export type ArmySize = 5 | 25 | 50 | 100
export const ARMY_SIZES: readonly ArmySize[] = [5, 25, 50, 100]
export const DEFAULT_ARMY: ArmySize = 5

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
  farTris: 1000,
  farCell: 0.45,
  /** bots further than `thinkNear` m from the camera think every `thinkSlow` s instead of every tick */
  thinkNear: 45,
  thinkSlow: 0.25,
  /** more fighters than this is a big battle (the classic 5 a team is 21) */
  bigFrom: 60,
  /** spatial grid cell (m) for finding the nearest foe among hundreds */
  cell: 10,
  /** troops in the pool per bastion for each army size (Siege): two waves' worth */
  poolPer: 2.4,
} as const

export const ARMY_NAMES: Record<ArmySize, string> = { 5: 'Classic 5', 25: '25', 50: '50', 100: '100' }

/**
 * A mode's soldier numbers for an army size (per bastion): the classic 5 keeps the mode's own; bigger
 * armies scale the cap, the opening army (60% of the cap), the troop pool and the pace of reinforcements
 * by size / 5, so a team refills at the same share of its army per second.
 */
export function armyBots(bots: ModeBots, size: ArmySize): ModeBots {
  if (size === 5) return bots
  const k = size / 5
  return {
    ...bots,
    cap: size,
    start: Math.round(size * 0.6),
    pool: Math.round(bots.pool * k),
    playerEvery: Math.max(0.2, bots.playerEvery / k),
    rivalEvery: Math.max(0.2, bots.rivalEvery / k),
  }
}

/** Conquest tickets for an army size: a ticket goes per death, and there are size / 5 times the deaths. */
export function armyTickets(tickets: number, size: ArmySize): number {
  return Math.round(tickets * (size / 5))
}

/** Where the `k`th soldier of a big opening army stands: a sunflower spiral round the spawn point. */
export function armySpot(k: number, x: number, z: number): { x: number; z: number } {
  const a = k * 2.39996
  const r = 2 + Math.sqrt(k) * 1.6
  return { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r }
}

export function normalizeArmy(v: unknown): ArmySize {
  const n = Number(v)
  return (ARMY_SIZES as readonly number[]).includes(n) ? (n as ArmySize) : DEFAULT_ARMY
}

// ---- baked clips ----

/** The clips the crowd bakes. Times are seconds in the source clip. */
export type CrowdClip = 'idle' | 'run' | 'punch' | 'hit' | 'death'
export const CROWD_CLIPS: readonly CrowdClip[] = ['idle', 'run', 'punch', 'hit', 'death']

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
  /** this soldier's own stride clock (s of run clip) and idle clock */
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
  if (s.sinceStagger < s.staggerLen) return { clip: 'hit', t: Math.min(dur.hit, s.sinceStagger * 0.72) }
  if (s.swing >= 0) return { clip: 'punch', t: s.swing * dur.punch }
  if (s.hitT < 0.3) return { clip: 'hit', t: s.hitT }
  if (s.speed > 0.6) return { clip: 'run', t: s.stride }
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
