// Fortress Siege presentation (MASTER_PLAN 10.12, chat B). Pure: no DOM, no three.js; tested in
// assault-calls.test.ts. game.ts (chat A) calls it:
//   - the intro flyover: `flyoverPath(features)` once per map, `wantsFlyover(reduceMotion, seen)`, then
//     `flyoverAt(path, t)` each frame for `FLYOVER.time` s (skippable like the usual intro);
//   - the announcer: `lineCall(taken, next)` when a line falls, `ticketCall` / `throneCall` as the numbers drop;
//   - the music: `assaultMood(...)` in pulseMusic (score.ts moods 'march', 'walls', 'final');
//   - records: account.ts `afterMatch` (`MatchResult.lines` / `band`) and progress.ts event `assault_end`.
// Lines are told apart by their zone ids (FORT_LINES), never by number: the Long Road adds lines before these.

import type { FortFeature } from './fortress.ts'
import type { Mood } from './score.ts'

export interface V3 {
  x: number
  y: number
  z: number
}

export const FLYOVER = {
  /** seconds, camp to keep (the citadel alone); a longer path takes longer, see `flyoverTime` */
  time: 8,
  /** the longest flyover (s), for the Long Road's kilometre */
  maxTime: 14,
  /** metres a second the camera may cover before the flyover takes longer than `time` */
  speed: 80,
  /** the first and last share of the time ease in and out */
  ease: 0.18,
}

export interface FlyKey {
  pos: V3
  look: V3
}

type F<K extends FortFeature['k']> = Extract<FortFeature, { k: K }>

/**
 * The flyover's keys, south to north: behind your camp, over the outer trench, past the redoubt, up to the
 * gatehouse, round the keep. Heights are above the valley floor (the rock's height is added for the keep).
 */
export function flyoverPath(fs: readonly FortFeature[]): FlyKey[] {
  const one = <K extends FortFeature['k']>(k: K) => fs.find((f) => f.k === k) as F<K> | undefined
  const camp = one('camp')
  const red = one('redoubt')
  const gate = fs.find((f) => f.k === 'gatehouse' && f.id === 'gatehouse') as F<'gatehouse'> | undefined
  const keep = one('keep')
  const rock = one('rock')
  const trenches = fs.filter((f) => f.k === 'trench') as F<'trench'>[]
  const out: FlyKey[] = []
  if (camp) out.push({ pos: { x: camp.x + 22, y: 16, z: camp.z - 30 }, look: { x: camp.x, y: 3, z: camp.z + 20 } })
  // the Long Road (10.16): over the ford and the walled village, if the map has them (by zone id)
  for (const id of ['ford-stockade', 'village-square']) {
    const z = fs.find((f) => f.k === 'zone' && f.id === id) as F<'zone'> | undefined
    if (z) out.push({ pos: { x: z.x + 30, y: 34, z: z.z - 50 }, look: { x: z.x, y: 2, z: z.z + 10 } })
  }
  // the southmost trench (the outer works)
  const outer = trenches
    .map((t) => t.pts.reduce((s, p) => s + p.z, 0) / t.pts.length)
    .sort((a, b) => a - b)[0]
  if (outer !== undefined) out.push({ pos: { x: -36, y: 26, z: outer - 14 }, look: { x: 0, y: 2, z: red ? red.z : outer + 60 } })
  if (red) out.push({ pos: { x: red.x + 34, y: 30, z: red.z - 26 }, look: { x: red.x, y: 3, z: red.z } })
  if (gate) out.push({ pos: { x: gate.x - 26, y: 34, z: gate.z - 44 }, look: { x: gate.x, y: gate.h * 0.6, z: gate.z } })
  if (keep) {
    const top = (rock ? rock.h : 0) + keep.h * 0.55
    out.push({ pos: { x: keep.x + 46, y: top + 30, z: keep.z - 62 }, look: { x: keep.x, y: top, z: keep.z } })
  }
  return out
}

/** The flyover plays once a match, never with Reduce Motion, and only when it has somewhere to go. */
export function wantsFlyover(reduceMotion: boolean, seen: boolean, path: readonly FlyKey[]): boolean {
  return !reduceMotion && !seen && path.length >= 2
}

/** How long the flyover along `path` takes: `FLYOVER.time`, longer for a long path, at most `maxTime`. */
export function flyoverTime(path: readonly FlyKey[]): number {
  let len = 0
  for (let i = 1; i < path.length; i++) len += Math.hypot(path[i].pos.x - path[i - 1].pos.x, path[i].pos.z - path[i - 1].pos.z)
  return Math.min(FLYOVER.maxTime, Math.max(FLYOVER.time, len / FLYOVER.speed))
}

/** Eased progress 0..1 along the path at `t` s of a `time` s flyover (slow at both ends). */
export function flyoverShare(t: number, time = FLYOVER.time): number {
  const u = Math.min(1, Math.max(0, t / time))
  const e = FLYOVER.ease
  // constant speed in the middle, smooth quadratic ramps at the ends
  const v = 1 / (1 - e)
  if (u < e) return (v * u * u) / (2 * e)
  if (u > 1 - e) return 1 - (v * (1 - u) * (1 - u)) / (2 * e)
  return v * (u - e / 2)
}

function catmull(a: number, b: number, c: number, d: number, t: number): number {
  const t2 = t * t
  const t3 = t2 * t
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
}

function along(pts: readonly V3[], s: number): V3 {
  const n = pts.length
  if (n === 1) return { ...pts[0] }
  const f = Math.min(n - 1 - 1e-9, Math.max(0, s * (n - 1)))
  const i = Math.floor(f)
  const t = f - i
  const p = (k: number) => pts[Math.max(0, Math.min(n - 1, k))]
  const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)]
  return { x: catmull(a.x, b.x, c.x, d.x, t), y: catmull(a.y, b.y, c.y, d.y, t), z: catmull(a.z, b.z, c.z, d.z, t) }
}

/** Where the camera is and what it looks at `t` s into the flyover (a smooth curve through the keys). */
export function flyoverAt(path: readonly FlyKey[], t: number, time = FLYOVER.time): FlyKey {
  const s = flyoverShare(t, time)
  return { pos: along(path.map((k) => k.pos), s), look: along(path.map((k) => k.look), s) }
}

export function flyoverDone(t: number, time = FLYOVER.time): boolean {
  return t >= time
}

// ---------- the announcer ----------

/** What a line holds, told by its zones (FORT_LINES). */
export type LineKind = 'border' | 'ford' | 'hills' | 'village' | 'vanguard' | 'forts' | 'redoubt' | 'gate' | 'bailey' | 'throne' | 'other'

export function lineKind(zones: readonly string[]): LineKind {
  // the Long Road's small bases (outposts.ts)
  if (zones.includes('border-tower')) return 'border'
  if (zones.includes('ford-stockade')) return 'ford'
  if (zones.some((z) => z.startsWith('hill-'))) return 'hills'
  if (zones.includes('village-square')) return 'village'
  if (zones.includes('vanguard-camp')) return 'vanguard'
  // the citadel's lines
  if (zones.some((z) => z.startsWith('fort-'))) return 'forts'
  if (zones.includes('redoubt')) return 'redoubt'
  if (zones.includes('gate-yard')) return 'gate'
  if (zones.includes('inner-yard')) return 'bailey'
  if (zones.includes('throne')) return 'throne'
  return 'other'
}

const TAKEN: Record<LineKind, string> = {
  border: 'The border tower is ours.',
  ford: 'The ford is taken.',
  hills: 'Both hill forts have fallen.',
  village: 'The village is free.',
  vanguard: 'Their vanguard is broken.',
  forts: 'The watch forts have fallen.',
  redoubt: 'The redoubt is ours.',
  gate: 'We are through the gate!',
  bailey: 'The bailey is ours.',
  throne: 'The Hollow Throne is broken!',
  other: 'The line is taken.',
}

const ONWARD: Record<LineKind, string> = {
  border: 'Take the border tower!',
  ford: 'Across the ford!',
  hills: 'Take the hill forts!',
  village: 'Into the village!',
  vanguard: 'On to their vanguard camp!',
  forts: 'Take the watch forts!',
  redoubt: 'On to the redoubt!',
  gate: 'To the walls!',
  bailey: 'Into the bailey!',
  throne: 'Up to the keep. Break the Throne!',
  other: 'Onward!',
}

/** The call when a line falls: what was taken, and where the war band goes next (none after the last). */
export function lineCall(taken: { zones: readonly string[]; name: string }, next: { zones: readonly string[]; name: string } | null): string {
  const k = lineKind(taken.zones)
  const head = k === 'other' ? `${taken.name} taken.` : TAKEN[k]
  if (!next) return head
  const nk = lineKind(next.zones)
  return `${head} ${nk === 'other' ? `On to ${next.name.replace(/^The /, 'the ')}!` : ONWARD[nk]}`
}

/** Calls already made this match (each once). */
export interface AssaultCalls {
  tickets: number[]
  throne: number[]
}

export const CALLS_AT = {
  /** war band tickets left (share of the start) */
  tickets: [0.5, 0.25, 0.1],
  /** the Throne's health left */
  throne: [0.5, 0.2],
}

export function newAssaultCalls(): AssaultCalls {
  return { tickets: [], throne: [] }
}

/** A call when the war band's tickets drop past half, a quarter, a tenth (once each), or null. */
export function ticketCall(c: AssaultCalls, share: number): string | null {
  const at = passed(CALLS_AT.tickets, c.tickets, share)
  if (at === null) return null
  if (at >= 0.5) return 'Half the war band is spent.'
  if (at >= 0.25) return 'The war band is thinning. Press on!'
  return 'Last of the war band. Everything on the Throne!'
}

/** The lowest mark `share` has newly passed (a big drop says only that one), marking it and those above as said. */
function passed(marks: readonly number[], said: number[], share: number): number | null {
  let low: number | null = null
  for (const m of marks) if (share <= m && !said.includes(m) && (low === null || m < low)) low = m
  if (low === null) return null
  for (const m of marks) if (m >= low && !said.includes(m)) said.push(m)
  return low
}

/** A call when the Throne cracks (half) and is nearly broken (a fifth), once each, or null. */
export function throneCall(c: AssaultCalls, share: number): string | null {
  if (share <= 0) return null
  const at = passed(CALLS_AT.throne, c.throne, share)
  if (at === null) return null
  return at >= 0.5 ? 'The Throne cracks!' : 'One more push. The Throne is breaking!'
}

// ---------- the music ----------

export interface AssaultMoodIn {
  /** zones of the line being fought for */
  zones: readonly string[]
  /** 0..1 how much fighting is round the player (foes near / SCORE.fullFoes) */
  fight: number
  /** the player near death */
  threat: boolean
  /** war band tickets left, share of the start */
  tickets: number
}

/**
 * The march up the Long Road and through the outer lines, the whole ensemble at the walls and in the bailey, the final
 * mood at the keep.
 */
export function assaultMood(i: AssaultMoodIn): Mood {
  const fight = Math.min(1, Math.max(0, i.fight))
  const k = lineKind(i.zones)
  const hot = Math.max(fight, i.threat ? 1 : 0)
  if (i.tickets > 0 && i.tickets < 0.15 && k !== 'throne') return { tension: Math.max(hot, 0.6), state: 'losing' }
  if (k === 'throne') return { tension: Math.max(hot, 0.8), state: 'final' }
  if (k === 'gate' || k === 'bailey') return { tension: Math.max(hot, 0.6), state: 'walls' }
  return { tension: Math.max(hot * 0.85, 0.3), state: 'march' }
}
