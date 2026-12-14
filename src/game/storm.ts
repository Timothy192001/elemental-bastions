// Harmony Storm (MASTER_PLAN 9.6): the Harmonist's earned super mode. Pure rules, no DOM or three.js.
//
// The Storm meter fills from kills (about 20 fill it), revives and big multi-hits. When it is full he
// can call the storm: he rises off the ground for 1.2 s (a shock knocks down everyone close), then for
// 15 s floats 3-8 m up inside a bubble of wind with rock, fire and water circling him on three tilted
// rings, four of each. Punch fires the next piece in turn (rock, fire, water, rock, ...) at the foe
// nearest his aim; a fired piece grows back after 1.5 s; holding Punch streams them. The element button
// throws an air blast. He takes half damage and cannot be staggered. When it ends (or he ends it) every
// piece left crashes down round him in a ring: the landing slam.

import type { ElementId } from './elements.ts'

export type StormEvent = 'kill' | 'assist' | 'revive' | 'multi'
export type StormPhase = 'rise' | 'storm' | 'slam'
export type OrbitEl = 'earth' | 'fire' | 'water'

export interface OrbitRing {
  el: OrbitEl
  /** Radius from the body's middle, metres. */
  r: number
  /** Tilt of the ring's plane (radians about the ring's own axis). */
  tilt: number
  /** Which way the tilt leans (radians round the vertical). */
  lean: number
  /** Turns per second at rest. */
  spin: number
  /** Size of one piece (radius, m). */
  size: number
}

export const STORM = {
  /** Meter gains (0..1 meter). */
  gain: { kill: 0.05, assist: 0.02, revive: 0.05, multi: 0.03 } as Record<StormEvent, number>,
  /** A move that hits this many foes at once counts as a multi-hit. */
  multiAt: 3,
  /** Rising into the storm. */
  rise: 1.2,
  /** In the storm (Tim 14 Dec: longer and stronger). */
  time: 18,
  /** The landing slam's drop. */
  slam: 0.45,
  /** Hover height above the ground: rest, the lowest and the highest (Jump held climbs). */
  hover: { rest: 4.6, min: 3, max: 8, climb: 4.5, settle: 1.6 },
  /** Flight speed as a share of his run speed. */
  speedK: 1.4,
  /** The bubble round him (radius, m) and how fast its swirl turns. */
  bubble: { r: 1.35, swirl: 1.1 },
  /** The three rings: rock outside and slow, fire in the middle, water inside and fast. */
  rings: [
    { el: 'earth', r: 2.75, tilt: 0.32, lean: 0.4, spin: 0.22, size: 0.3 },
    { el: 'fire', r: 2.15, tilt: 0.62, lean: 2.5, spin: 0.38, size: 0.32 },
    { el: 'water', r: 1.7, tilt: 0.95, lean: 4.6, spin: 0.55, size: 0.29 },
  ] as readonly OrbitRing[],
  /** Pieces on each ring. */
  perRing: 4,
  /** A fired piece grows back after this long. */
  regrow: 1.2,
  /** Holding Punch fires this often. */
  every: 0.12,
  /** The shots: speed (m/s), damage, knock, burn / slow seconds, splash radius, how far they reach. */
  shot: {
    earth: { speed: 32, damage: 36, knock: 26, burn: 0, slow: 0, splash: 2.3 },
    fire: { speed: 42, damage: 28, knock: 10, burn: 3, slow: 0, splash: 2.1 },
    water: { speed: 38, damage: 22, knock: 12, burn: 0, slow: 2.6, splash: 2.7 },
  } as Record<OrbitEl, { speed: number; damage: number; knock: number; burn: number; slow: number; splash: number }>,
  range: 42,
  /** Aim: the foe nearest the camera's line within this half-angle (cos) and range. */
  aimDot: 0.82,
  /** How hard a shot bends toward its target (radians a second). */
  seek: 5,
  /** The air blast (the element button): radius, shove, damage, wait. */
  blast: { r: 11, knock: 32, damage: 22, cd: 1.0 },
  /** Damage taken in the storm. */
  taken: 0.5,
  /** Going in: a shock that knocks down everyone within this (knock 24 lands a knockdown). */
  shock: { r: 8, knock: 24, damage: 10 },
  /** The first moments slow down (not with Reduce Motion). */
  slowMo: { time: 0.3, scale: 0.35 },
  /** The landing slam: pieces land on a ring this far out; each hits round where it lands. */
  slamRing: { r: 4.6, hit: 3, damage: 44, knock: 24 },
  // ---- the moves inside the storm (Tim 14 Dec: "more moves inside of it") ----
  /** Storm Volley (attack element button): every ready piece fires at once in a fan at the aimed foe. */
  volley: { cd: 3.2, spread: 0.11, damageK: 1.1 },
  /**
   * Comet Dive (heavy): he drops out of the sky onto the aimed spot (at most `reach` m out), all four elements
   * burst there, then he climbs back up. `down` / `hold` / `up` seconds; hit radius, damage, knock, launch.
   */
  dive: { cd: 5, reach: 16, down: 0.42, hold: 0.18, up: 0.55, r: 5.5, damage: 70, knock: 28, launch: 7 },
  /** Gale Rush (dash): a burst of flight `dist` m along the stick (or the aim); foes he passes are hit. */
  rush: { cd: 1.2, time: 0.28, dist: 10, r: 2, damage: 26, knock: 20 },
  /** Element Ward (block held): the rings close in tight and spin fast; he takes far less damage. */
  ward: { taken: 0.2, ring: 0.55, spin: 2.4, ease: 7 },
  /** A bot Harmonist calls the storm with this many foes within `near` m, or the Heartstone under `heart`. */
  bot: {
    foes: 10, near: 20, heart: 0.4,
    /** Kanade in the storm (9.7): he hovers 7-13 m from his target, never more than `leash` m from home. */
    hold: { near: 7, far: 13 }, leash: 26,
    /** He throws the air blast when this many foes are within `blastR` m of him. */
    blastFoes: 3, blastR: 7,
    /** How often he looks for the storm (s), and for a new target in it. */
    think: 0.5, retarget: 0.4,
  },
  /** A foe hurt by the Harmonist and killed by someone else within this many seconds is an assist. */
  assistTime: 4,
  /** Hits within this window count as one move for the multi-hit. */
  multiWindow: 0.25,
} as const

/** Number of orbit pieces. */
export const PIECES = STORM.rings.length * STORM.perRing

/** The meter after an event (clamped 0..1). */
export function stormGain(meter: number, event: StormEvent, n = 1): number {
  const m = Number.isFinite(meter) ? meter : 0
  return Math.max(0, Math.min(1, m + STORM.gain[event] * Math.max(0, n)))
}

/** A move that hit `hits` foes at once adds the multi-hit gain. */
export function isMulti(hits: number): boolean {
  return hits >= STORM.multiAt
}

/** The storm can be called with a full meter, when not already in it. */
export function canStart(meter: number, active: boolean): boolean {
  return !active && meter >= 1 - 1e-9
}

/** The phase at `t` seconds since the storm was called (`ended` = he let go early: straight to the slam). */
export function stormPhase(t: number): StormPhase | null {
  if (t < 0) return null
  if (t < STORM.rise) return 'rise'
  if (t < STORM.rise + STORM.time) return 'storm'
  if (t < STORM.rise + STORM.time + STORM.slam) return 'slam'
  return null
}

/** Seconds of storm left (0 outside it). */
export function stormLeft(t: number): number {
  return Math.max(0, Math.min(STORM.time, STORM.rise + STORM.time - Math.max(t, STORM.rise)))
}

/** Height above the ground he floats at while rising: eases from 0 to the rest height. */
export function riseHeight(t: number): number {
  const u = Math.max(0, Math.min(1, t / STORM.rise))
  const e = u * u * (3 - 2 * u)
  return STORM.hover.rest * e
}

/** Next hover height: Jump held climbs, else it settles back to the rest height; kept within min / max. */
export function hoverStep(y: number, climb: boolean, dt: number): number {
  const H = STORM.hover
  let ny = y
  if (climb) ny += H.climb * dt
  else ny += (H.rest - y) * (1 - Math.exp(-H.settle * dt))
  return Math.max(H.min, Math.min(H.max, ny))
}

/** Ring and slot of piece `i` (0..PIECES-1): pieces go ring by ring, so i % 3 is the element order. */
export function pieceSlot(i: number): { ring: number; slot: number } {
  const n = STORM.rings.length
  return { ring: ((i % n) + n) % n, slot: Math.floor(i / n) % STORM.perRing }
}

/** The element of piece `i`. */
export function pieceEl(i: number): OrbitEl {
  return STORM.rings[pieceSlot(i).ring].el
}

/**
 * Where piece `slot` of ring `ring` is at time `t` (s), relative to the body's middle. `speedK` speeds the
 * spin up (he flies faster: the orbit whirls faster). The ring is a circle tilted by `tilt` about an axis
 * that points along `lean`, so the three rings cross like a gyroscope.
 */
export function orbitPoint(ring: number, slot: number, t: number, speedK = 1): { x: number; y: number; z: number } {
  const R = STORM.rings[ring]
  const a = (slot / STORM.perRing) * Math.PI * 2 + t * R.spin * Math.PI * 2 * speedK
  // flat circle
  const cx = Math.cos(a) * R.r
  const cz = Math.sin(a) * R.r
  // tilt about the horizontal axis u that points along `lean` (Rodrigues' rotation; the radius is kept)
  const ax = Math.cos(R.lean)
  const az = Math.sin(R.lean)
  const along = cx * ax + cz * az
  const c = Math.cos(R.tilt)
  const s = Math.sin(R.tilt)
  return { x: cx * c + ax * along * (1 - c), y: (az * cx - ax * cz) * s, z: cz * c + az * along * (1 - c) }
}

/** How much faster the orbit spins at a flight speed `speed` (m/s). */
export function spinK(speed: number): number {
  return 1 + Math.min(1.5, Math.max(0, speed) / 8)
}

/**
 * The next piece to fire from cursor `cursor`: steps through the pieces in order (rock, fire, water,
 * rock, ...) and takes the first that is in its ring. `ready[i]` is true when piece i is in place.
 * Returns the piece and the next cursor, or null when none is ready.
 */
export function nextShot(cursor: number, ready: readonly boolean[]): { piece: number; cursor: number } | null {
  const n = ready.length
  if (!n) return null
  for (let k = 0; k < n; k++) {
    const i = (((cursor + k) % n) + n) % n
    if (ready[i]) return { piece: i, cursor: (i + 1) % n }
  }
  return null
}

/** A fired piece's regrow timer after `dt`: counts down to 0 (0 = back in its ring). */
export function regrow(timer: number, dt: number): number {
  return Math.max(0, timer - dt)
}

/** How grown a piece is (0 = just fired, 1 = in place), for its size as it grows back. */
export function grown(timer: number): number {
  return 1 - Math.max(0, Math.min(1, timer / STORM.regrow))
}

/** Damage he takes in the storm (`ward` = Element Ward held). */
export function stormDamage(damage: number, ward = false): number {
  return Math.max(0, damage) * (ward ? STORM.ward.taken : STORM.taken)
}

/** The fan of a Storm Volley: `n` yaws spread evenly round `yaw`, the middle one straight on. */
export function volleyYaws(n: number, yaw: number): number[] {
  const out: number[] = []
  for (let i = 0; i < n; i++) out.push(yaw + (i - (n - 1) / 2) * STORM.volley.spread)
  return out
}

export type DivePhase = 'down' | 'hold' | 'up'

/** Comet Dive phase `t` s in (null when over). */
export function divePhase(t: number): DivePhase | null {
  const D = STORM.dive
  if (t < 0) return null
  if (t < D.down) return 'down'
  if (t < D.down + D.hold) return 'hold'
  if (t < D.down + D.hold + D.up) return 'up'
  return null
}

/** Total time of a Comet Dive. */
export function diveTime(): number {
  return STORM.dive.down + STORM.dive.hold + STORM.dive.up
}

/** Where the dive lands: the aimed spot, pulled in to `reach` m from where he starts. */
export function diveSpot(x: number, z: number, tx: number, tz: number): { x: number; z: number } {
  const d = Math.hypot(tx - x, tz - z)
  if (d <= STORM.dive.reach || d < 1e-6) return { x: tx, z: tz }
  const k = STORM.dive.reach / d
  return { x: x + (tx - x) * k, z: z + (tz - z) * k }
}

/**
 * The diver at `t`: share of the way from start to landing spot (ease in, so he picks up speed) and his
 * height above the ground from `h0` (falls to 0 on `down`, stays on `hold`, climbs back to `h0` on `up`).
 */
export function diveAt(t: number, h0: number): { along: number; h: number } {
  const D = STORM.dive
  const ph = divePhase(t)
  if (ph === 'down') {
    const u = t / D.down
    return { along: u * u * (3 - 2 * u), h: h0 * (1 - u * u) }
  }
  if (ph === 'hold') return { along: 1, h: 0 }
  if (ph === 'up') {
    const u = (t - D.down - D.hold) / D.up
    const e = 1 - (1 - u) * (1 - u)
    return { along: 1, h: h0 * e }
  }
  return { along: 1, h: h0 }
}

/** The dive's hit on a foe `d` m from where it lands (full at the centre, half at the edge, none past it). */
export function diveHit(d: number): number {
  const D = STORM.dive
  if (d > D.r) return 0
  return D.damage * (1 - 0.5 * Math.max(0, d) / D.r)
}

/** Gale Rush speed (m/s) at `t` s in: fast at the start, easing off, `dist` m in all. */
export function rushSpeed(t: number): number {
  const R = STORM.rush
  if (t < 0 || t >= R.time) return 0
  // speed falls linearly to 0: distance = v0 * time / 2
  const v0 = (2 * R.dist) / R.time
  return v0 * (1 - t / R.time)
}

/** Distance from (px, pz) to the segment (ax, az)-(bx, bz) on the ground. */
export function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax
  const dz = bz - az
  const l2 = dx * dx + dz * dz
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
  return Math.hypot(px - (ax + dx * u), pz - (az + dz * u))
}

/** Element Ward: the rings' radius share and spin step toward `on`, eased (no snapping). */
export function wardStep(k: number, on: boolean, dt: number): number {
  const target = on ? 1 : 0
  return k + (target - k) * (1 - Math.exp(-STORM.ward.ease * Math.max(0, dt)))
}

/** Where the slam's `n` pieces land round (x, z): evenly round a ring, starting at `yaw`. */
export function slamRing(x: number, z: number, n: number, yaw = 0): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = []
  const R = STORM.slamRing.r
  for (let i = 0; i < n; i++) {
    const a = yaw + (i / Math.max(1, n)) * Math.PI * 2
    out.push({ x: x + Math.sin(a) * R, z: z + Math.cos(a) * R })
  }
  return out
}

/** The slam's hit on a foe `d` m from where a piece lands: full at the centre, none past `hit`. */
export function slamHit(d: number): number {
  const S = STORM.slamRing
  if (d >= S.hit) return 0
  return S.damage * (1 - 0.6 * Math.max(0, d) / S.hit)
}

/** The air blast's shove on a foe `d` m away (none past the radius). */
export function blastKnock(d: number): number {
  const B = STORM.blast
  if (d > B.r) return 0
  return B.knock * (1 - 0.55 * Math.max(0, d) / B.r)
}

/** Whether a bot Harmonist calls the storm: a full meter and a crowd close, or the Heartstone low. */
export function botWantsStorm(meter: number, foesNear: number, heartShare: number): boolean {
  if (!canStart(meter, false)) return false
  return foesNear >= STORM.bot.foes || (Number.isFinite(heartShare) && heartShare < STORM.bot.heart)
}

/**
 * Where a bot Harmonist flies in the storm (9.7): toward his target when it is further than `hold.far`, back
 * when closer than `hold.near`, home when more than `leash` from it. A direction of length 0..1.
 */
export function botStormSteer(ox: number, oz: number, tx: number | null, tz: number | null, hx: number, hz: number): { x: number; z: number } {
  const B = STORM.bot
  const hd = Math.hypot(hx - ox, hz - oz)
  if (hd > B.leash) return { x: (hx - ox) / hd, z: (hz - oz) / hd }
  if (tx === null || tz === null) return hd > 3 ? { x: (hx - ox) / hd * 0.5, z: (hz - oz) / hd * 0.5 } : { x: 0, z: 0 }
  const d = Math.hypot(tx - ox, tz - oz)
  if (d < 1e-6) return { x: 0, z: 0 }
  const k = d > B.hold.far ? Math.min(1, (d - B.hold.far) / 4) : d < B.hold.near ? -Math.min(1, (B.hold.near - d) / 3) : 0
  return { x: ((tx - ox) / d) * k, z: ((tz - oz) / d) * k }
}

/** A bot in the storm fires at a target within range. */
export function botStormFires(targetDist: number | null): boolean {
  return targetDist !== null && targetDist <= STORM.range
}

/** A bot in the storm throws the air blast with a crowd round him. */
export function botStormBlasts(foesClose: number): boolean {
  return foesClose >= STORM.bot.blastFoes
}

/** A foe last hurt by the Harmonist at `harmT` and killed at `now` by someone else gives him an assist. */
export function isAssist(harmT: number, now: number): boolean {
  return Number.isFinite(harmT) && harmT >= 0 && now - harmT <= STORM.assistTime
}

/** Kills it takes to fill the meter from empty (kills only). */
export function killsToFill(): number {
  return Math.ceil(1 / STORM.gain.kill - 1e-9)
}

/** The element colours for the storm's look and HUD (linear-ish hex). */
export const STORM_COLORS: Record<OrbitEl | 'air', number> = { earth: 0x8dff78, fire: 0xff7a3c, water: 0x4fb4ff, air: 0xe8f4ff }

/** The element a piece bends as (for sounds and hit looks). */
export function pieceElement(i: number): ElementId {
  return pieceEl(i)
}

/** The crackling arcs that link the rings' pieces (Tim 14 Dec: "more visual"). */
export const ARCS = {
  /** most arcs at once and points along each */
  max: 18,
  points: 9,
  /** sideways jitter as a share of the arc's length, and how often the jag changes (s) */
  jag: 0.16,
  flick: 0.05,
  /** half width (m) at the middle, brightness */
  width: 0.045,
  alpha: 0.9,
  /** only pieces this close link (m) */
  reach: 2.4,
} as const

/** A small repeatable random in -1..1 from a seed (no Math.random, so an arc holds its shape between flicks). */
export function jitter(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return (s - Math.floor(s)) * 2 - 1
}

/**
 * A jagged arc from a to b: `n` points, the ends exactly on a and b, the middle ones pushed sideways by up to
 * `jag` of the length (most in the middle), shaped by `seed`. Flat list x y z per point.
 */
export function arcPath(ax: number, ay: number, az: number, bx: number, by: number, bz: number, n: number, seed: number): number[] {
  const out: number[] = []
  const dx = bx - ax
  const dy = by - ay
  const dz = bz - az
  const len = Math.hypot(dx, dy, dz) || 1
  // two axes across the arc
  let px = -dz
  let py = 0
  let pz = dx
  let pl = Math.hypot(px, py, pz)
  if (pl < 1e-6) {
    px = 1
    pz = 0
    pl = 1
  }
  px /= pl
  pz /= pl
  const qx = (dy * pz - dz * py) / len
  const qy = (dz * px - dx * pz) / len
  const qz = (dx * py - dy * px) / len
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? i / (n - 1) : 0
    const env = Math.sin(u * Math.PI) * ARCS.jag * len
    const j1 = i === 0 || i === n - 1 ? 0 : jitter(seed + i * 3.1) * env
    const j2 = i === 0 || i === n - 1 ? 0 : jitter(seed + i * 5.7 + 9) * env
    out.push(ax + dx * u + px * j1 + qx * j2, ay + dy * u + py * j1 + qy * j2, az + dz * u + pz * j1 + qz * j2)
  }
  return out
}
