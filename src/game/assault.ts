// Pure Fortress Siege rules (MASTER_PLAN 10.6; plan: docs/fortress-siege-plan.md): the lines of the Hollow
// Citadel taken one after another, their capture zones, the war band's tickets, forward spawns, the time limit
// and the match's status and objective line. No DOM, no Three, no I/O; game.ts counts who stands in each zone
// and calls these. Tests in assault.test.ts.

import { splitHorde } from './horde.ts'
import { FORT_LINES, featuresOf, type FortFeature, type FortLine, type LineInfo } from './fortress.ts'
import { ROAD_ZONE_NAMES } from './outposts.ts'

export const ASSAULT = {
  /** the war band's tickets at the start; a death costs `death`, each line taken gives `line`, the armoury `armoury` */
  tickets: 150,
  death: 1,
  line: 20,
  armoury: 15,
  /** seconds (25 min) */
  timeLimit: 25 * 60,
  /** with the Long Road (10.16-10.17): more tickets and time for the longer way, a small base gives `base` */
  road: { tickets: 250, timeLimit: 40 * 60, base: 15 },
  /** seconds to take a zone with one attacker in it and no defender: `capture` zones and `hold` zones */
  take: { capture: 10, hold: 18 },
  /** each attacker past the first takes it this much faster, up to `most` times as fast */
  extra: 0.25,
  most: 2,
  /** seconds for the garrison to win back a full zone not yet taken (it drains while only they stand in it) */
  drain: 12,
  /** a forward spawn opens behind a zone once it is taken; the ones that wait for another zone */
  spawnAfter: { 'inner-gate': 'inner-yard' } as Record<string, string>,
  /** the Hollow Throne's health (the garrison's core) */
  throneHp: 6000,
  /** seconds between a fallen squad soldier and the next one walking out of the war band's spawn */
  bandEvery: 4,
  /**
   * The garrison until 10.7 brings the horde: Legion soldiers per garrison spawn by line, refilled every
   * `every` s while their line stands, at most `cap` alive (phone / desktop); they hold within `leash` m of
   * their post and fight what comes within `aggro` m of it; a post does not refill while the war band is within
   * `quiet` m of it (no soldiers appearing in the middle of a fight).
   */
  garrison: { every: 7, cap: { phone: 36, desktop: 60 }, aggro: 25, leash: 40, quiet: 30, ahead: 1 },
  /**
   * The horde (10.7, horde.ts): each garrison post holds `per` x its line's garrison number in ashigaru, of whom
   * `HORDE.benders` (about 1 in 25) are elite Legion benders (Fighters) and the rest the horde; a post that has
   * lost soldiers gets `batch` more every `every` s while no attacker is within `ASSAULT.garrison.quiet`. `per` 8 keeps
   * the two awake lines within three quarters of a phone's horde (`HORDE.cap.phone` 300; the rest is room for bodies
   * still lying there and refills).
   */
  horde: { per: 8, batch: 8, every: 6 },
}

/** A zone's name on its banner and in the calls. */
export const ZONE_NAMES: Record<string, string> = {
  'fort-west': 'the west watch fort',
  'fort-east': 'the east watch fort',
  redoubt: 'the redoubt',
  'gate-yard': 'the gate yard',
  armoury: 'the armoury',
  'inner-yard': 'the ramp road',
  throne: 'the Hollow Throne',
  ...ROAD_ZONE_NAMES,
}

export function zoneName(id: string): string {
  return ZONE_NAMES[id] ?? id
}

export type AssaultPhase = 'play' | 'won' | 'lost'

export interface ZoneState {
  id: string
  line: FortLine
  kind: 'capture' | 'hold' | 'throne'
  x: number
  z: number
  r: number
  /** 0..1, how far the war band has taken it */
  progress: number
  taken: boolean
  /** both sides stand in it: nothing moves */
  contested: boolean
}

export interface AssaultState {
  /** the lines (fortress.ts `fortLines`): the citadel's 0-5, or the Long Road's 0-10 */
  lines: readonly LineInfo[]
  /** the last line: the Hollow Throne is broken there, not captured */
  lastLine: FortLine
  /** tickets at the start, and the time limit (s) */
  startTickets: number
  timeLimit: number
  /** the line being fought for now; every line before it is taken */
  line: FortLine
  tickets: number
  time: number
  zones: ZoneState[]
  /** the armoury's tickets have been paid */
  armoury: boolean
  /** lines taken so far (for the end screen) */
  linesTaken: number
  phase: AssaultPhase
  /** why the match ended: the Throne broken, out of tickets, out of time */
  why: 'throne' | 'tickets' | 'time' | null
}

export type AssaultEvent =
  | { type: 'zone'; id: string }
  | { type: 'line'; line: FortLine; bonus: number }
  | { type: 'armoury'; bonus: number }
  | { type: 'won' }
  | { type: 'lost'; why: 'tickets' | 'time' }

/** Who stands in a zone: the war band's fighters and the garrison's. */
export interface ZoneCount {
  att: number
  def: number
}

export function newAssault(fs: readonly FortFeature[], lines: readonly LineInfo[] = FORT_LINES): AssaultState {
  const road = lines.some((l) => l.group === 'road')
  const tickets = road ? ASSAULT.road.tickets : ASSAULT.tickets
  return {
    lines,
    lastLine: lines.length - 1,
    startTickets: tickets,
    timeLimit: road ? ASSAULT.road.timeLimit : ASSAULT.timeLimit,
    line: 1,
    tickets,
    time: 0,
    zones: featuresOf(fs, 'zone').map((z) => ({ id: z.id, line: z.line, kind: z.kind, x: z.x, z: z.z, r: z.r, progress: 0, taken: false, contested: false })),
    armoury: false,
    linesTaken: 0,
    phase: 'play',
    why: null,
  }
}

/** Can the war band take this zone now? (its line is the one being fought for; the armoury once in the bailey) */
export function zoneOpen(s: AssaultState, z: ZoneState): boolean {
  if (z.taken || z.kind === 'throne' || s.phase !== 'play') return false
  // the armoury: from its line on (the bailey), whatever line is being fought for
  if (z.id === 'armoury') return s.line >= z.line
  return z.line === s.line
}

/** How fast `att` attackers take a zone (1 = one attacker's pace). */
export function captureRate(att: number): number {
  if (att <= 0) return 0
  return Math.min(ASSAULT.most, 1 + (att - 1) * ASSAULT.extra)
}

/** The zones of a line that must be taken to finish it. */
export function lineZones(s: AssaultState, line: FortLine): ZoneState[] {
  const ids = s.lines[line]?.zones ?? []
  return s.zones.filter((z) => ids.includes(z.id) && z.kind !== 'throne')
}

/**
 * One step: zones fill while only the war band stands in them and drain while only the garrison does; a line
 * is finished when all its zones are taken (tickets for it, the next line opens); the time limit.
 */
export function stepAssault(s: AssaultState, dt: number, count: (z: ZoneState) => ZoneCount): AssaultEvent[] {
  const out: AssaultEvent[] = []
  if (s.phase !== 'play') return out
  s.time += dt
  for (const z of s.zones) {
    z.contested = false
    if (!zoneOpen(s, z)) continue
    const c = count(z)
    if (c.att > 0 && c.def > 0) {
      z.contested = true
      continue
    }
    if (c.att > 0) z.progress += (dt / ASSAULT.take[z.kind === 'hold' ? 'hold' : 'capture']) * captureRate(c.att)
    else if (c.def > 0) z.progress -= dt / ASSAULT.drain
    z.progress = Math.max(0, Math.min(1, z.progress))
    if (z.progress >= 1) {
      z.taken = true
      out.push({ type: 'zone', id: z.id })
      if (z.id === 'armoury' && !s.armoury) {
        s.armoury = true
        s.tickets += ASSAULT.armoury
        out.push({ type: 'armoury', bonus: ASSAULT.armoury })
      }
    }
  }
  // a line falls once every zone on it is taken (one line a step at most)
  const zs = lineZones(s, s.line)
  if (s.line < s.lastLine && zs.length > 0 && zs.every((z) => z.taken)) {
    const taken = s.line
    const bonus = lineBonus(s, taken)
    s.linesTaken++
    s.tickets += bonus
    s.line = s.line + 1
    out.push({ type: 'line', line: taken, bonus })
  }
  if (s.time >= s.timeLimit) {
    s.phase = 'lost'
    s.why = 'time'
    out.push({ type: 'lost', why: 'time' })
  }
  return out
}

/** Tickets for taking a line: a small base on the road, or a line of the citadel. */
export function lineBonus(s: AssaultState, line: FortLine): number {
  return s.lines[line]?.group === 'road' ? ASSAULT.road.base : ASSAULT.line
}

/** One of the war band fell (the player or a squad fighter): a ticket. Returns true if that ran them out. */
export function assaultDeath(s: AssaultState): boolean {
  if (s.phase !== 'play') return false
  s.tickets = Math.max(0, s.tickets - ASSAULT.death)
  if (s.tickets > 0) return false
  s.phase = 'lost'
  s.why = 'tickets'
  return true
}

/** The Hollow Throne is broken: the war band wins (only once the last line is reached). */
export function throneBroken(s: AssaultState): boolean {
  if (s.phase !== 'play' || s.line < s.lastLine) return false
  s.phase = 'won'
  s.why = 'throne'
  s.linesTaken = s.lastLine
  return true
}

/** Can the Throne be struck yet? (the war band has reached the Inner Ward) */
export function throneOpen(s: AssaultState): boolean {
  return s.phase === 'play' && s.line >= s.lastLine
}

/** The objective line at the top of the HUD: "Take the watch forts 1/2", "Break the Hollow Throne". */
export function assaultLine(s: AssaultState): string {
  if (s.phase === 'won') return 'The Hollow Throne is broken. The citadel is yours.'
  if (s.phase === 'lost') return s.why === 'time' ? 'Time ran out. The siege is lifted.' : 'Out of tickets. The war band is spent.'
  const L = s.lines[s.line]
  const zs = lineZones(s, s.line)
  if (zs.length > 1) return `${L.goal} ${zs.filter((z) => z.taken).length}/${zs.length}`
  return `${L.goal}.`
}

/** The pips under the objective, one a line: taken, being fought for, ahead. */
export function linePips(s: AssaultState): ('taken' | 'now' | 'ahead')[] {
  const out: ('taken' | 'now' | 'ahead')[] = []
  for (let l = 1; l <= s.lastLine; l++) out.push(s.phase === 'won' || l < s.line ? 'taken' : l === s.line ? 'now' : 'ahead')
  return out
}

/** Is a war band spawn open? The camp always; a forward one once the zone it sits behind is taken. */
export function spawnOpen(s: AssaultState, id: string): boolean {
  if (id === 'camp') return true
  const zid = ASSAULT.spawnAfter[id] ?? id
  return s.zones.some((z) => z.id === zid && z.taken)
}

/**
 * Where the war band comes in: the furthest open forward spawn (the one nearest `near` among equals, e.g.
 * where the player fell).
 */
export function bandSpawn(s: AssaultState, fs: readonly FortFeature[], near?: { x: number; z: number }): { id: string; x: number; z: number; line: FortLine } {
  let best: { id: string; x: number; z: number; line: FortLine } | null = null
  let bestD = Infinity
  for (const sp of featuresOf(fs, 'spawn')) {
    if (sp.side !== 'band' || !spawnOpen(s, sp.id)) continue
    const d = near ? Math.hypot(sp.x - near.x, sp.z - near.z) : 0
    if (!best || sp.line > best.line || (sp.line === best.line && d < bestD)) {
      best = { id: sp.id, x: sp.x, z: sp.z, line: sp.line }
      bestD = d
    }
  }
  return best ?? { id: 'camp', x: 0, z: 0, line: 0 }
}

/** A forward spawn the player may come back at, with the name shown on its button. */
export interface SpawnSpot {
  id: string
  x: number
  z: number
  line: FortLine
  name: string
}

/** Every open war band spawn, camp first, then up the road (the spawn picker's buttons; Tim, 13 Dec). */
export function openSpawns(s: AssaultState, fs: readonly FortFeature[]): SpawnSpot[] {
  return featuresOf(fs, 'spawn')
    .filter((sp) => sp.side === 'band' && spawnOpen(s, sp.id))
    .map((sp) => ({ id: sp.id, x: sp.x, z: sp.z, line: sp.line, name: spawnName(sp.id) }))
    .sort((a, b) => a.line - b.line || a.id.localeCompare(b.id))
}

/**
 * The spawn picker's detail (Tim, 13 Dec: "make it more detailed"): for each held base how far it is from the fight,
 * who is round it and how it stands. `near` is the radius counted round a base, `attack` the foes that make it
 * "under attack" (when they outnumber the war band there), `run` the player's pace for the run-time guess.
 */
export const SPAWN_INFO = { near: 40, attack: 3, run: 7 }

export type SpawnTone = 'quiet' | 'held' | 'contested' | 'attack'

export const SPAWN_TONE_TEXT: Record<SpawnTone, string> = {
  quiet: 'Quiet',
  held: 'Held',
  contested: 'Fighting',
  attack: 'Under attack',
}

/** How a base stands from the foes and the war band's fighters within `SPAWN_INFO.near`. */
export function spawnTone(foes: number, allies: number): SpawnTone {
  if (foes >= SPAWN_INFO.attack && foes > allies) return 'attack'
  if (foes > 0) return 'contested'
  return allies > 0 ? 'held' : 'quiet'
}

/** The fight's middle: the zones being fought for (not taken), else null (the match is over). */
export function frontPoint(s: AssaultState): { x: number; z: number } | null {
  let x = 0
  let z = 0
  let n = 0
  for (const q of s.zones) {
    if (!zoneOpen(s, q) || q.id === 'armoury') continue
    x += q.x
    z += q.z
    n++
  }
  if (!n) {
    // the last line: the Throne
    const t = s.zones.find((q) => q.kind === 'throne')
    return t && s.phase === 'play' ? { x: t.x, z: t.z } : null
  }
  return { x: x / n, z: z / n }
}

export interface SpawnDetail {
  id: string
  /** metres from the base to the front in a straight line, and the run there in seconds */
  toFront: number
  run: number
  foes: number
  allies: number
  tone: SpawnTone
  /** 0 at the camp .. 1 at the front, along the way up (z): where the base sits on the picker's strip */
  along: number
}

/** Each held base's detail; `count(x, z, r)` gives foes and war band fighters round a point. */
export function spawnDetails(
  s: AssaultState,
  spots: readonly SpawnSpot[],
  count: (x: number, z: number, r: number) => { foes: number; allies: number },
): SpawnDetail[] {
  const front = frontPoint(s)
  return spots.map((q) => {
    const c = count(q.x, q.z, SPAWN_INFO.near)
    const toFront = front ? Math.hypot(front.x - q.x, front.z - q.z) : 0
    return {
      id: q.id,
      toFront: Math.round(toFront),
      run: Math.round(toFront / SPAWN_INFO.run),
      foes: c.foes,
      allies: c.allies,
      tone: spawnTone(c.foes, c.allies),
      along: stripAlong(s, spots, q.z),
    }
  })
}

/** Where a point sits on the picker's strip (0 the rearmost base .. 1 the front), by how far up the way (z) it is. */
export function stripAlong(s: AssaultState, spots: readonly SpawnSpot[], z: number): number {
  const front = frontPoint(s)
  const z0 = spots.length ? Math.min(...spots.map((q) => q.z)) : 0
  const z1 = front ? front.z : Math.max(z0 + 1, ...spots.map((q) => q.z))
  return z1 > z0 ? Math.min(1, Math.max(0, (z - z0) / (z1 - z0))) : 0
}

/** The base the picker suggests: the nearest to the front that is not under attack (the camp if every one is). */
export function suggestSpawn(details: readonly SpawnDetail[]): string | null {
  let best: SpawnDetail | null = null
  for (const d of details) if (d.tone !== 'attack' && (!best || d.toFront < best.toFront)) best = d
  return best ? best.id : details.find((d) => d.id === 'camp')?.id ?? details[0]?.id ?? null
}

/** A spawn's name: "The camp", else its zone's ("The border tower"). */
export function spawnName(id: string): string {
  if (id === 'camp') return 'The camp'
  const n = zoneName(ASSAULT.spawnAfter[id] ?? id)
  return n.charAt(0).toUpperCase() + n.slice(1)
}

/**
 * Where the player comes back: the spawn they picked while it is still open, else the war band's furthest
 * (`bandSpawn`, nearest to where they fell among equals). `chosen` null = always the furthest.
 */
export function playerSpawn(s: AssaultState, fs: readonly FortFeature[], chosen: string | null, near?: { x: number; z: number }): { id: string; x: number; z: number; line: FortLine } {
  if (chosen && spawnOpen(s, chosen)) {
    const sp = featuresOf(fs, 'spawn').find((q) => q.side === 'band' && q.id === chosen)
    if (sp) return { id: sp.id, x: sp.x, z: sp.z, line: sp.line }
  }
  return bandSpawn(s, fs, near)
}

/** The garrison's spawns still in the fight: those on the line being fought for and the lines behind it. */
export function garrisonSpawns(s: AssaultState, fs: readonly FortFeature[]): { id: string; x: number; z: number; line: FortLine }[] {
  return featuresOf(fs, 'spawn')
    .filter((sp) => sp.side === 'garrison' && sp.line >= s.line)
    .map((sp) => ({ id: sp.id, x: sp.x, z: sp.z, line: sp.line }))
}

/**
 * Is a garrison post awake? The line being fought for and the next `ASSAULT.garrison.ahead`; posts further up
 * the road sleep (nobody there, nothing drawn or thinking) until the war band comes near (10.17).
 */
export function postAwake(s: AssaultState, line: FortLine): boolean {
  return line >= s.line && line <= s.line + ASSAULT.garrison.ahead
}

/** The line's garrison number for one post (the base of `postDefenders`). */
export function postSize(s: AssaultState, line: FortLine): number {
  return s.lines[line]?.garrison ?? 0
}

/**
 * Who holds a garrison post on `line` (10.7): `horde` ashigaru (swords and bows, horde.ts) and `elite` Legion
 * benders, together `ASSAULT.horde.per` x the line's garrison number.
 */
export function postDefenders(s: AssaultState, line: FortLine): { horde: number; elite: number } {
  const total = postSize(s, line) * ASSAULT.horde.per
  const split = splitHorde(total)
  return { horde: split.sword + split.bow, elite: split.benders }
}

/** The point the war band heads for: the nearest zone still to take on the line being fought for, or the Throne. */
export function assaultGoal(s: AssaultState, from: { x: number; z: number }): { x: number; z: number; r: number; id: string } {
  let best: ZoneState | null = null
  let bestD = Infinity
  for (const z of s.zones) {
    const open = zoneOpen(s, z) && z.id !== 'armoury'
    const goal = open || (z.kind === 'throne' && throneOpen(s))
    if (!goal) continue
    const d = Math.hypot(z.x - from.x, z.z - from.z)
    if (d < bestD) {
      bestD = d
      best = z
    }
  }
  const z = best ?? s.zones.find((q) => q.kind === 'throne')!
  return { x: z.x, z: z.z, r: z.kind === 'throne' ? 6 : z.r * 0.6, id: z.id }
}
