// The horde (Fortress Siege, docs/fortress-siege-plan.md "The horde"): the Hollow Citadel's rank and file.
// Pure rules, no DOM or Three.
//
// Tim (10 Dec): "a giant siege where you fight hundreds of enemies on your way into the building ... foot
// soldiers with swords and bows, like samurai. They don't have elemental powers, but a few of them do, so you
// can just mow through the easier ones."
//
// So the garrison is two tiers:
//  - the horde: hundreds of ashigaru (swordsmen and archers) who do not bend. They are NOT `Fighter`s (no
//    brain, no captain, no move kit): one flat set of arrays here, stepped in one pass, drawn by the crowd
//    (horde-visuals.ts). They go down in one or two hits, take turns to attack (only `HORDE.tokens` swordsmen
//    swing at one foe at a time; the rest circle and wait, as in the films) and break and run when too many
//    fall around them;
//  - the elite: about 1 in 25 (`HORDE.benders`) is a real bender, a Hollow Legion `Fighter` (legion.ts) spawned
//    by game.ts as before. They glow violet; the horde does not.
//
// game.ts (chat A) owns the wiring: it passes the war band in as `HordeFoe`s each tick, turns the returned
// events into damage on fighters, and sends the player's and the war band's blows to `hitArc` / `hitArea` /
// `hitLine`.

import type { Difficulty } from './bot-skill.ts'

export type HordeKind = 'sword' | 'bow'
export const HORDE_KINDS: readonly HordeKind[] = ['sword', 'bow']
const KIND_ID: Record<HordeKind, number> = { sword: 0, bow: 1 }

/** line numbers a soldier can belong to (0..15): the Long Road's 10 lines and room to spare */
export const HORDE_LINES = 16

/** What a horde soldier is doing. */
export const H_HOLD = 0 // at (or walking back to) its post
export const H_MARCH = 1 // going to its line's point (charge / fall back)
export const H_FIGHT = 2 // has a foe
export const H_FLEE = 3 // broken: running away
export const H_DEAD = 4
export const H_FREE = 5 // empty slot

export const HORDE = {
  /**
   * most horde soldiers alive at once (dead bodies count until they sink). Phone 300: with the crowd's far level from
   * 20 m on a phone (army.ts `farFromPhone`) 300 cost what 220 did; the horde's rules and draw stay ~3 ms a frame at a
   * 4x slowed CPU even at 520 (tools/shots/horde-bench.cjs), so the triangles set the number, not the sim
   */
  cap: { phone: 300, desktop: 520 },
  /** of every 100 defenders, this share are elite benders (Legion fighters made by game.ts), the rest horde */
  benders: 0.04,
  /** of the horde, this share carry bows */
  bowShare: 0.3,
  stats: {
    // hp against the player's ~23 a hit (x combo step): swords drop in 1-2 hits, archers in 1
    sword: { hp: 32, speed: 4.4, reach: 1.7, damage: 9, windup: 0.36, swing: 0.75, every: [1.3, 2.0] as const, size: 1 },
    bow: { hp: 22, speed: 4.0, reach: 1.4, damage: 3, windup: 0.42, swing: 0.75, every: [2.6, 3.8] as const, size: 0.97 },
  },
  /** a holding soldier turns on a foe this near (m) and gives up past `leash` from its post */
  aggro: 25,
  leash: 40,
  /** marching / charging soldiers see this far */
  sight: 45,
  /** swordsmen swinging at one foe at once; the rest wait on a ring `wait` m out */
  tokens: 4,
  wait: [3.4, 5.2] as const,
  /**
   * archers keep between these distances and loose arrows (a holding archer shoots this far too); at most
   * `arrow.perFoe` arrows fly at one foe at once, so a hundred bows make a rain, not a wall of damage
   */
  bowBand: [11, 32] as const,
  arrow: { speed: 30, gravity: 14, life: 4, stuck: 5, hitR: 0.55, height: 1.9, spread: 0.06, perFoe: 6 },
  /** bodies: how near they push apart (m), how hard */
  body: 0.42,
  push: 6,
  /** stagger after a hit that does not kill (s); knockback taken */
  stagger: 0.38,
  knockTaken: 1.2,
  /**
   * morale: a death adds `perDeath` fear to every horde soldier within `radius`; at `routAt` x its own nerve
   * (rolled in `nerve`) it runs, unless `maxShare` of the living are running already (a few break, not all)
   */
  morale: { radius: 9, perDeath: 0.14, decay: 0.15, routAt: 1, flee: [2.5, 4.5] as const, fleeSpeed: 1.15, nerve: [0.8, 2.6] as const, maxShare: 0.15 },
  /** seconds between choosing a target (each soldier is offset so they do not all think in one tick) */
  think: 0.35,
  /** spatial grid cell (m) */
  cell: 3,
  /** the dead lie this long, then the slot is free (bodies.ts sinks them over the last 1.2 s) */
  bodyTime: 5.2,
  /** arrows in flight or stuck at once */
  arrows: 256,
} as const

/** Enemy skill (the setup's Enemy skill row) scales the horde's bite and aim, never its health. */
export const HORDE_SKILL: Record<Difficulty, { damage: number; spread: number; tokens: number; reaction: number }> = {
  recruit: { damage: 0.6, spread: 2.2, tokens: 3, reaction: 0.6 },
  samurai: { damage: 1, spread: 1, tokens: 4, reaction: 0.35 },
  shogun: { damage: 1.35, spread: 0.6, tokens: 5, reaction: 0.2 },
  master: { damage: 1.5, spread: 0.5, tokens: 6, reaction: 0.17 },
}

/** Someone the horde fights (the player, the war band). `y` is the feet's world height. */
export interface HordeFoe {
  x: number
  z: number
  y: number
  alive: boolean
  vx?: number
  vz?: number
  /** body radius (default 0.5) */
  r?: number
}

/** A blow the horde lands this tick: game.ts turns it into damage on `foes[foe]`. */
export interface HordeHit {
  kind: 'slash' | 'arrow'
  foe: number
  damage: number
  /** where it came from (for guards, side arcs and knockback) */
  x: number
  z: number
  /** the horde soldier (slash) or arrow slot (arrow) */
  by: number
}

/** The world the horde walks in: optional ground height and a collider push (moves `p` out of walls). */
export interface HordeWorld {
  ground?: (x: number, z: number) => number
  collide?: (p: { x: number; z: number }, r: number) => void
}

export type LineOrder = 'hold' | 'charge' | 'fall'

export interface Horde {
  n: number // slots
  x: Float32Array
  z: Float32Array
  yaw: Float32Array
  kx: Float32Array // knockback velocity
  kz: Float32Array
  hp: Float32Array
  kind: Uint8Array
  line: Uint8Array
  state: Uint8Array
  postX: Float32Array
  postZ: Float32Array
  postYaw: Float32Array
  cd: Float32Array // attack cool-down
  swing: Float32Array // seconds into a swing, -1 none
  struck: Uint8Array // this swing already landed
  stagger: Float32Array
  deadT: Float32Array
  fear: Float32Array
  fleeT: Float32Array
  fleeX: Float32Array
  fleeZ: Float32Array
  thinkT: Float32Array
  target: Int16Array
  token: Uint8Array
  speed: Float32Array // ground speed this tick (animation)
  stride: Float32Array // run clip clock
  nerve: Float32Array
  fleeing: number
  wait: Float32Array // the ring distance this one waits at, and its angle offset
  waitA: Float32Array
  /** line orders */
  order: LineOrder[]
  orderX: Float32Array
  orderZ: Float32Array
  /** arrows: position, velocity, age, -1 = free; stuck arrows keep their place until `arrow.stuck` s */
  ax: Float32Array
  ay: Float32Array
  az: Float32Array
  avx: Float32Array
  avy: Float32Array
  avz: Float32Array
  aAge: Float32Array
  aStuck: Uint8Array
  aDamage: Float32Array
  aFoe: Int16Array
  /** this tick's blows (only the first `hitCount` are valid) */
  hits: HordeHit[]
  hitCount: number
  /** totals for the HUD / tests */
  alive: number
  kills: number
  routs: number
  arrowsLoosed: number
  skill: Difficulty
  time: number
  rng: number
  // grid
  head: Int32Array
  next: Int32Array
  tokensUsed: Uint8Array
  /** the grid matches the positions (spawns mark it stale; the hit queries refill it) */
  gridOk: boolean
}

// grid cells a side: 1680 m at 3 m, the whole Long Road (1.6 km; was 600 m, so a soldier more than 300 m from the
// map's middle was out of every hit's search and could not be hurt: Tim, 13 Dec)
const GW = 560
const GH = GW / 2

export function newHorde(slots: number, skill: Difficulty = 'samurai', seed = 1): Horde {
  const n = Math.max(1, Math.floor(slots))
  const A = HORDE.arrows
  const f = () => new Float32Array(n)
  const fa = () => new Float32Array(A)
  const h: Horde = {
    n,
    x: f(), z: f(), yaw: f(), kx: f(), kz: f(), hp: f(),
    kind: new Uint8Array(n), line: new Uint8Array(n), state: new Uint8Array(n).fill(H_FREE),
    postX: f(), postZ: f(), postYaw: f(), cd: f(), swing: f().fill(-1), struck: new Uint8Array(n),
    stagger: f(), deadT: f(), fear: f(), fleeT: f(), fleeX: f(), fleeZ: f(), thinkT: f(),
    target: new Int16Array(n).fill(-1), token: new Uint8Array(n), speed: f(), stride: f(), nerve: f(), fleeing: 0, wait: f(), waitA: f(),
    order: Array.from({ length: HORDE_LINES }, () => 'hold' as LineOrder), orderX: new Float32Array(HORDE_LINES), orderZ: new Float32Array(HORDE_LINES),
    ax: fa(), ay: fa(), az: fa(), avx: fa(), avy: fa(), avz: fa(), aAge: fa().fill(-1), aStuck: new Uint8Array(A), aDamage: fa(), aFoe: new Int16Array(A).fill(-1),
    hits: Array.from({ length: 64 }, () => ({ kind: 'slash' as const, foe: -1, damage: 0, x: 0, z: 0, by: -1 })),
    hitCount: 0, alive: 0, kills: 0, routs: 0, arrowsLoosed: 0, skill, time: 0, rng: seed >>> 0 || 1,
    head: new Int32Array(GW * GW).fill(-1), next: new Int32Array(n).fill(-1), tokensUsed: new Uint8Array(64), gridOk: false,
  }
  return h
}

/** A seeded roll in [0, 1) (mulberry32), so a match and the tests repeat. */
export function hordeRoll(h: Horde): number {
  let t = (h.rng = (h.rng + 0x6d2b79f5) >>> 0)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function hordeKind(h: Horde, i: number): HordeKind {
  return HORDE_KINDS[h.kind[i]]
}

export function hordeCap(phone: boolean): number {
  return phone ? HORDE.cap.phone : HORDE.cap.desktop
}

/**
 * How a line's `total` defenders split: elite benders (Legion fighters, at least one in any line of 20 or more),
 * archers and swordsmen.
 */
export function splitHorde(total: number, bowShare: number = HORDE.bowShare): { sword: number; bow: number; benders: number } {
  const t = Math.max(0, Math.floor(Number.isFinite(total) ? total : 0))
  let benders = Math.round(t * HORDE.benders)
  if (t >= 20) benders = Math.max(1, benders)
  const rest = t - benders
  const bow = Math.round(rest * Math.min(1, Math.max(0, bowShare)))
  return { sword: rest - bow, bow, benders }
}

/**
 * Spots for a regiment of `count` in ranks facing `yaw` (0 faces +z), centred on (x, z): `cols` a rank, `gap`
 * m apart, every other rank shifted half a gap. Rank 0 is the front.
 */
export function rankSpots(x: number, z: number, yaw: number, count: number, cols = 10, gap = 1.6): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = []
  const c = Math.max(1, Math.floor(cols))
  const ranks = Math.ceil(count / c)
  const fx = Math.sin(yaw), fz = Math.cos(yaw) // forward
  const rx = Math.cos(yaw), rz = -Math.sin(yaw) // right
  for (let k = 0; k < count; k++) {
    const r = Math.floor(k / c)
    const col = k % c
    const inRank = Math.min(c, count - r * c)
    const side = (col - (inRank - 1) / 2 + (r % 2 ? 0.5 : 0)) * gap
    const back = (r - (ranks - 1) / 2) * gap
    out.push({ x: x + rx * side - fx * back, z: z + rz * side - fz * back })
  }
  return out
}

/** Put a soldier in a free slot at its post. Returns the slot or -1 when the horde is full. */
export function spawnHorde(h: Horde, kind: HordeKind, line: number, x: number, z: number, yaw: number): number {
  let i = -1
  for (let k = 0; k < h.n; k++) if (h.state[k] === H_FREE) { i = k; break }
  if (i < 0) return -1
  const st = HORDE.stats[kind]
  h.kind[i] = KIND_ID[kind]
  h.line[i] = Math.max(0, Math.min(HORDE_LINES - 1, line | 0))
  h.state[i] = H_HOLD
  h.x[i] = h.postX[i] = x
  h.z[i] = h.postZ[i] = z
  h.yaw[i] = h.postYaw[i] = yaw
  h.kx[i] = h.kz[i] = 0
  h.hp[i] = st.hp
  h.cd[i] = st.every[0] * hordeRoll(h)
  h.swing[i] = -1
  h.struck[i] = 0
  h.stagger[i] = h.deadT[i] = h.fear[i] = h.fleeT[i] = 0
  h.thinkT[i] = HORDE.think * hordeRoll(h)
  h.target[i] = -1
  h.token[i] = 0
  h.speed[i] = 0
  h.stride[i] = hordeRoll(h)
  h.nerve[i] = HORDE.morale.nerve[0] + (HORDE.morale.nerve[1] - HORDE.morale.nerve[0]) * hordeRoll(h)
  h.wait[i] = HORDE.wait[0] + (HORDE.wait[1] - HORDE.wait[0]) * hordeRoll(h)
  h.waitA[i] = (hordeRoll(h) - 0.5) * 1.6
  h.alive++
  h.gridOk = false
  return i
}

/**
 * Orders for a whole line: `hold` (stay at posts, fight what comes near), `charge` (go for (x, z) and fight
 * anything on the way), `fall` (run back to (x, z) ignoring foes unless cornered, then hold there: their new
 * posts are spread round the point).
 */
export function orderLine(h: Horde, line: number, order: LineOrder, x = 0, z = 0): void {
  const l = Math.max(0, Math.min(HORDE_LINES - 1, line | 0))
  h.order[l] = order
  h.orderX[l] = x
  h.orderZ[l] = z
  let k = 0
  for (let i = 0; i < h.n; i++) {
    if (h.line[i] !== l || h.state[i] >= H_DEAD) continue
    if (order === 'fall') {
      // sunflower round the point, so they arrive as a crowd and not one dot
      const a = k * 2.39996, r = 1.5 + Math.sqrt(k) * 1.4
      h.postX[i] = x + Math.cos(a) * r
      h.postZ[i] = z + Math.sin(a) * r
      k++
      h.state[i] = H_MARCH
      releaseToken(h, i)
      h.target[i] = -1
    } else if (order === 'charge') {
      if (h.state[i] === H_HOLD) h.state[i] = H_MARCH
    } else if (h.state[i] === H_MARCH) h.state[i] = H_HOLD
  }
}

function releaseToken(h: Horde, i: number): void {
  if (h.token[i]) {
    h.token[i] = 0
    const t = h.target[i]
    if (t >= 0 && t < h.tokensUsed.length && h.tokensUsed[t] > 0) h.tokensUsed[t]--
  }
}

// ---- the grid ----

function cellOf(x: number, z: number): number {
  const cx = Math.min(GW - 1, Math.max(0, Math.floor(x / HORDE.cell) + GH))
  const cz = Math.min(GW - 1, Math.max(0, Math.floor(z / HORDE.cell) + GH))
  return cx * GW + cz
}

function fillGrid(h: Horde): void {
  h.gridOk = true
  h.head.fill(-1)
  for (let i = 0; i < h.n; i++) {
    if (h.state[i] >= H_DEAD) continue
    const c = cellOf(h.x[i], h.z[i])
    h.next[i] = h.head[c]
    h.head[c] = i
  }
}

/** Calls `fn(i)` for every living horde soldier in cells touching the circle (callers check the distance). */
export function eachNear(h: Horde, x: number, z: number, r: number, fn: (i: number) => void): void {
  if (!h.gridOk) fillGrid(h)
  const C = HORDE.cell
  // clamped at both ends, like cellOf, so a search past the grid's edge still reads the edge cells
  const cl = (v: number) => Math.min(GW - 1, Math.max(0, v))
  const x0 = cl(Math.floor((x - r) / C) + GH), x1 = cl(Math.floor((x + r) / C) + GH)
  const z0 = cl(Math.floor((z - r) / C) + GH), z1 = cl(Math.floor((z + r) / C) + GH)
  for (let cx = x0; cx <= x1; cx++)
    for (let cz = z0; cz <= z1; cz++) for (let i = h.head[cx * GW + cz]; i >= 0; i = h.next[i]) if (h.state[i] < H_DEAD) fn(i)
}

/** The nearest living horde soldier within `r` of (x, z), or -1 (for aim assist and bots' targets). */
export function nearestHorde(h: Horde, x: number, z: number, r: number): number {
  let best = -1, bd = r * r
  eachNear(h, x, z, r, (i) => {
    const d = (h.x[i] - x) ** 2 + (h.z[i] - z) ** 2
    if (d <= bd) { bd = d; best = i }
  })
  return best
}

/** Living horde soldiers within `r` of (x, z). */
export function countNear(h: Horde, x: number, z: number, r: number): number {
  let n = 0
  eachNear(h, x, z, r, (i) => { if ((h.x[i] - x) ** 2 + (h.z[i] - z) ** 2 <= r * r) n++ })
  return n
}

// ---- taking hits ----

/**
 * Hurt soldier `i` by `damage` from (fromX, fromZ) with `knock` (m/s of push). Returns true if it died.
 * A death frightens the soldiers round it (morale).
 */
export function hurtHorde(h: Horde, i: number, damage: number, fromX: number, fromZ: number, knock = 4): boolean {
  if (i < 0 || i >= h.n || h.state[i] >= H_DEAD || !(damage > 0)) return false
  h.hp[i] -= damage
  const dx = h.x[i] - fromX, dz = h.z[i] - fromZ
  const d = Math.hypot(dx, dz) || 1
  const k = knock * HORDE.knockTaken
  h.kx[i] = (dx / d) * k
  h.kz[i] = (dz / d) * k
  if (h.hp[i] > 0) {
    h.stagger[i] = HORDE.stagger
    h.swing[i] = -1
    return false
  }
  // dies: falls away from the blow
  releaseToken(h, i)
  h.state[i] = H_DEAD
  h.deadT[i] = 0
  h.swing[i] = -1
  h.yaw[i] = Math.atan2(-dx, -dz)
  h.target[i] = -1
  h.alive--
  h.kills++
  const M = HORDE.morale
  eachNear(h, h.x[i], h.z[i], M.radius, (j) => {
    if ((h.x[j] - h.x[i]) ** 2 + (h.z[j] - h.z[i]) ** 2 > M.radius * M.radius) return
    h.fear[j] += M.perDeath
    h.fleeX[j] = fromX
    h.fleeZ[j] = fromZ
  })
  return true
}

/**
 * A blow in an arc: every horde soldier within `reach` of (x, z) whose direction from there is within the arc
 * round `yaw` (dot >= `minDot`, as combo.ts hits use) takes `damage`. Returns kills. `max` limits how many it
 * hits (a combo cut cleaves a few, an Art hits all).
 */
export function hitArc(h: Horde, x: number, z: number, yaw: number, reach: number, minDot: number, damage: number, knock = 4, max = 6): { hits: number; kills: number } {
  const fx = Math.sin(yaw), fz = Math.cos(yaw)
  const got: { i: number; d: number }[] = []
  eachNear(h, x, z, reach + HORDE.body, (i) => {
    const dx = h.x[i] - x, dz = h.z[i] - z
    const d = Math.hypot(dx, dz)
    if (d > reach + HORDE.body) return
    if (d > 0.3 && (dx * fx + dz * fz) / d < minDot) return
    got.push({ i, d })
  })
  got.sort((a, b) => a.d - b.d)
  let kills = 0
  const n = Math.min(got.length, Math.max(0, max))
  for (let k = 0; k < n; k++) if (hurtHorde(h, got[k].i, damage, x, z, knock)) kills++
  return { hits: n, kills }
}

/** A blast: everyone within `r`, damage falling to `edge` x at the rim. Returns kills. */
export function hitArea(h: Horde, x: number, z: number, r: number, damage: number, knock = 8, edge = 0.5): { hits: number; kills: number } {
  const got: number[] = []
  eachNear(h, x, z, r, (i) => { if ((h.x[i] - x) ** 2 + (h.z[i] - z) ** 2 <= r * r) got.push(i) })
  let kills = 0
  for (const i of got) {
    const d = Math.hypot(h.x[i] - x, h.z[i] - z)
    const k = 1 - (1 - edge) * Math.min(1, d / Math.max(1e-6, r))
    if (hurtHorde(h, i, damage * k, x, z, knock * k)) kills++
  }
  return { hits: got.length, kills }
}

/** A shot from A to B `width` m wide: hits the first `pierce` soldiers along it. Returns kills. */
export function hitLine(h: Horde, ax: number, az: number, bx: number, bz: number, width: number, damage: number, knock = 5, pierce = 1): { hits: number; kills: number; stopX: number; stopZ: number } {
  const lx = bx - ax, lz = bz - az
  const len = Math.hypot(lx, lz)
  const got: { i: number; t: number }[] = []
  if (len > 1e-6) {
    const mx = (ax + bx) / 2, mz = (az + bz) / 2
    eachNear(h, mx, mz, len / 2 + width + HORDE.body, (i) => {
      const t = ((h.x[i] - ax) * lx + (h.z[i] - az) * lz) / (len * len)
      if (t < 0 || t > 1) return
      const px = ax + lx * t, pz = az + lz * t
      if ((h.x[i] - px) ** 2 + (h.z[i] - pz) ** 2 <= (width + HORDE.body) ** 2) got.push({ i, t })
    })
  }
  got.sort((a, b) => a.t - b.t)
  let kills = 0
  const n = Math.min(got.length, Math.max(1, pierce))
  for (let k = 0; k < n; k++) if (hurtHorde(h, got[k].i, damage, ax, az, knock)) kills++
  const stop = n > 0 && n >= pierce ? got[n - 1].t : 1
  return { hits: n, kills, stopX: ax + lx * stop, stopZ: az + lz * stop }
}

// ---- the tick ----

const _p = { x: 0, z: 0 }

function addHit(h: Horde, kind: 'slash' | 'arrow', foe: number, damage: number, x: number, z: number, by: number): void {
  if (h.hitCount >= h.hits.length) h.hits.push({ kind, foe, damage, x, z, by })
  const e = h.hits[h.hitCount++]
  e.kind = kind
  e.foe = foe
  e.damage = damage
  e.x = x
  e.z = z
  e.by = by
}

function nearestFoe(foes: readonly HordeFoe[], x: number, z: number, r: number): number {
  let best = -1, bd = r * r
  for (let f = 0; f < foes.length; f++) {
    const o = foes[f]
    if (!o.alive) continue
    const d = (o.x - x) ** 2 + (o.z - z) ** 2
    if (d < bd) { bd = d; best = f }
  }
  return best
}

/** Yaw from a direction (0 faces +z). */
function yawOf(dx: number, dz: number): number {
  return Math.atan2(dx, dz)
}

function turn(from: number, to: number, max: number): number {
  let d = to - from
  while (d > Math.PI) d -= 2 * Math.PI
  while (d < -Math.PI) d += 2 * Math.PI
  return from + Math.max(-max, Math.min(max, d))
}

/**
 * One tick: think, move, swing, shoot, arrows, bodies. Blows on foes are in `h.hits[0 .. h.hitCount)`.
 */
export function stepHorde(h: Horde, dt: number, foes: readonly HordeFoe[], world: HordeWorld = {}): void {
  h.hitCount = 0
  if (!(dt > 0)) return
  h.time += dt
  const S = HORDE_SKILL[h.skill]
  const ground = world.ground
  fillGrid(h)
  // attack tokens: recount what each foe has given out
  if (h.tokensUsed.length < foes.length) h.tokensUsed = new Uint8Array(foes.length * 2)
  h.tokensUsed.fill(0)
  for (let i = 0; i < h.n; i++) {
    if (!h.token[i]) continue
    const t = h.target[i]
    if (h.state[i] !== H_FIGHT || t < 0 || t >= foes.length || !foes[t].alive) h.token[i] = 0
    else h.tokensUsed[t]++
  }
  const M = HORDE.morale
  h.fleeing = 0
  for (let i = 0; i < h.n; i++) if (h.state[i] === H_FLEE) h.fleeing++
  for (let i = 0; i < h.n; i++) {
    const st = h.state[i]
    if (st === H_FREE) continue
    if (st === H_DEAD) {
      h.deadT[i] += dt
      // the body slides out its knockback, then lies still
      h.x[i] += h.kx[i] * dt
      h.z[i] += h.kz[i] * dt
      const damp = Math.exp(-6 * dt)
      h.kx[i] *= damp
      h.kz[i] *= damp
      if (h.deadT[i] >= HORDE.bodyTime) h.state[i] = H_FREE
      continue
    }
    const kind = h.kind[i]
    const K = kind === 0 ? HORDE.stats.sword : HORDE.stats.bow
    const x = h.x[i], z = h.z[i]
    h.cd[i] -= dt
    // morale
    h.fear[i] = Math.max(0, h.fear[i] - M.decay * dt)
    if (st !== H_FLEE && h.fear[i] >= M.routAt * h.nerve[i] && h.fleeing < h.alive * M.maxShare) {
      h.fleeing++
      h.state[i] = H_FLEE
      h.fleeT[i] = M.flee[0] + (M.flee[1] - M.flee[0]) * hordeRoll(h)
      h.fear[i] = 0
      h.swing[i] = -1
      releaseToken(h, i)
      h.routs++
    }
    let wx = 0, wz = 0, pace = 0 // where it wants to go (unit) and how fast (share of its speed)
    let face: number | null = null
    if (h.state[i] === H_FLEE) {
      h.fleeT[i] -= dt
      const dx = x - h.fleeX[i], dz = z - h.fleeZ[i]
      const d = Math.hypot(dx, dz) || 1
      wx = dx / d
      wz = dz / d
      pace = M.fleeSpeed
      if (h.fleeT[i] <= 0) h.state[i] = H_HOLD
    } else {
      // choose a foe now and then
      h.thinkT[i] -= dt
      if (h.thinkT[i] <= 0) {
        h.thinkT[i] = HORDE.think + S.reaction * hordeRoll(h)
        const order = h.order[h.line[i]]
        let pick = -1
        if (h.state[i] === H_MARCH && order === 'fall') pick = nearestFoe(foes, x, z, 3)
        else if (h.state[i] === H_MARCH) pick = nearestFoe(foes, x, z, HORDE.sight)
        else {
          pick = nearestFoe(foes, x, z, h.kind[i] === 1 ? Math.max(HORDE.aggro, HORDE.bowBand[1]) : HORDE.aggro)
          // too far from home: let it go
          if (pick >= 0 && order === 'hold' && Math.hypot(foes[pick].x - h.postX[i], foes[pick].z - h.postZ[i]) > HORDE.leash) pick = -1
        }
        if (pick !== h.target[i]) {
          releaseToken(h, i)
          h.target[i] = pick
        }
        if (pick >= 0) h.state[i] = H_FIGHT
        else if (h.state[i] === H_FIGHT) h.state[i] = order === 'hold' ? H_HOLD : H_MARCH
      }
      const t = h.target[i]
      if (h.state[i] === H_FIGHT && t >= 0 && t < foes.length && foes[t].alive) {
        const o = foes[t]
        const dx = o.x - x, dz = o.z - z
        const d = Math.hypot(dx, dz) || 1e-6
        face = yawOf(dx, dz)
        const reach = K.reach + (o.r ?? 0.5)
        if (kind === 0) {
          // swordsman: take a token if one is free, else wait on the ring
          if (!h.token[i] && d < h.wait[i] + 2 && h.tokensUsed[t] < S.tokens) {
            h.token[i] = 1
            h.tokensUsed[t]++
          }
          if (h.token[i]) {
            if (d > reach * 0.85) { wx = dx / d; wz = dz / d; pace = 1 }
            if (d <= reach && h.cd[i] <= 0 && h.swing[i] < 0 && h.stagger[i] <= 0) {
              h.swing[i] = 0
              h.struck[i] = 0
              h.cd[i] = K.every[0] + (K.every[1] - K.every[0]) * hordeRoll(h)
            }
          } else {
            // a spot on the ring round the foe, on this soldier's side, shifted by its own angle
            const a = Math.atan2(x - o.x, z - o.z) + h.waitA[i] * dt * 0.6
            const rx = o.x + Math.sin(a) * h.wait[i], rz = o.z + Math.cos(a) * h.wait[i]
            const ex = rx - x, ez = rz - z
            const ed = Math.hypot(ex, ez)
            if (ed > 0.5) { wx = ex / ed; wz = ez / ed; pace = Math.min(1, ed / 3) * 0.7 }
          }
        } else {
          // archer: keep the band, loose when in it
          const [near, far] = HORDE.bowBand
          if (d > far) { wx = dx / d; wz = dz / d; pace = 1 }
          else if (d < near) { wx = -dx / d; wz = -dz / d; pace = 0.8 }
          if (d <= far + 2 && d > reach && h.cd[i] <= 0 && h.swing[i] < 0 && h.stagger[i] <= 0 && arrowsAt(h, t) < HORDE.arrow.perFoe) {
            h.swing[i] = 0
            h.struck[i] = 0
            h.cd[i] = K.every[0] + (K.every[1] - K.every[0]) * hordeRoll(h)
          }
          // a cornered archer clubs with the bow
          if (d <= reach && h.cd[i] <= 0 && h.swing[i] < 0) {
            h.swing[i] = 0
            h.struck[i] = 0
            h.cd[i] = HORDE.stats.sword.every[1]
          }
        }
      } else {
        if (h.state[i] === H_FIGHT) h.state[i] = h.order[h.line[i]] === 'hold' ? H_HOLD : H_MARCH
        // no foe: home, or the line's point
        let gx = h.postX[i], gz = h.postZ[i]
        const order = h.order[h.line[i]]
        if (h.state[i] === H_MARCH && order === 'charge') { gx = h.orderX[h.line[i]]; gz = h.orderZ[h.line[i]] }
        const ex = gx - x, ez = gz - z
        const ed = Math.hypot(ex, ez)
        if (ed > 1.2) { wx = ex / ed; wz = ez / ed; pace = ed > 6 ? 1 : 0.55 }
        else {
          face = h.postYaw[i]
          if (h.state[i] === H_MARCH && order === 'fall') h.state[i] = H_HOLD
        }
      }
    }
    // a swing in progress: stand (almost) still, land it at the wind-up
    if (h.swing[i] >= 0) {
      h.swing[i] += dt
      pace *= 0.15
      if (!h.struck[i] && h.swing[i] >= K.windup) {
        h.struck[i] = 1
        const t = h.target[i]
        if (t >= 0 && t < foes.length && foes[t].alive) {
          const o = foes[t]
          const dx = o.x - x, dz = o.z - z
          const d = Math.hypot(dx, dz)
          const melee = d <= K.reach + (o.r ?? 0.5) + 0.6
          if (melee) {
            const fx = Math.sin(h.yaw[i]), fz = Math.cos(h.yaw[i])
            if (d < 0.3 || (dx * fx + dz * fz) / d > 0.3) addHit(h, 'slash', t, (kind === 0 ? K.damage : HORDE.stats.bow.damage) * S.damage, x, z, i)
          } else if (kind === 1) loose(h, i, o, ground, S.spread)
        }
      }
      if (h.swing[i] >= K.swing) h.swing[i] = -1
    }
    // stagger: no will of its own, only the push
    if (h.stagger[i] > 0) {
      h.stagger[i] -= dt
      pace = 0
    }
    // push apart from neighbours
    let sx = 0, sz = 0
    const B = HORDE.body * 2
    {
      // the 3x3 cells round this one
      const cell = cellOf(x, z)
      const cx = Math.floor(cell / GW), cz = cell % GW
      for (let ix = Math.max(0, cx - 1); ix <= Math.min(GW - 1, cx + 1); ix++)
        for (let iz = Math.max(0, cz - 1); iz <= Math.min(GW - 1, cz + 1); iz++)
          for (let j = h.head[ix * GW + iz]; j >= 0; j = h.next[j]) {
            if (j === i || h.state[j] >= H_DEAD) continue
            const dx = x - h.x[j], dz = z - h.z[j]
            const d2 = dx * dx + dz * dz
            if (d2 >= B * B || d2 < 1e-8) continue
            const d = Math.sqrt(d2)
            const k = (B - d) / B
            sx += (dx / d) * k
            sz += (dz / d) * k
          }
    }
    // and from foes' bodies (they do not walk through the player)
    for (let f = 0; f < foes.length; f++) {
      const o = foes[f]
      if (!o.alive) continue
      const r = (o.r ?? 0.5) + HORDE.body
      const dx = x - o.x, dz = z - o.z
      const d2 = dx * dx + dz * dz
      if (d2 >= r * r || d2 < 1e-8) continue
      const d = Math.sqrt(d2)
      sx += (dx / d) * ((r - d) / r) * 2
      sz += (dz / d) * ((r - d) / r) * 2
    }
    const sp = K.speed * pace
    let vx = wx * sp + sx * HORDE.push + h.kx[i]
    let vz = wz * sp + sz * HORDE.push + h.kz[i]
    const damp = Math.exp(-7 * dt)
    h.kx[i] *= damp
    h.kz[i] *= damp
    const vmax = Math.max(K.speed * 1.3, Math.hypot(h.kx[i], h.kz[i]))
    const v = Math.hypot(vx, vz)
    if (v > vmax) { vx *= vmax / v; vz *= vmax / v }
    _p.x = x + vx * dt
    _p.z = z + vz * dt
    if (world.collide) world.collide(_p, HORDE.body)
    h.speed[i] = Math.hypot(_p.x - x, _p.z - z) / dt
    h.x[i] = _p.x
    h.z[i] = _p.z
    h.stride[i] += Math.min(1.85, Math.max(0.6, h.speed[i] / 5.5)) * dt
    // facing: the foe while fighting, else where it walks
    const want = face ?? (h.speed[i] > 0.4 ? yawOf(vx, vz) : h.yaw[i])
    h.yaw[i] = turn(h.yaw[i], want, 8 * dt)
  }
  stepArrows(h, dt, foes, ground)
}

/** Arrows in flight at foe `f`. */
function arrowsAt(h: Horde, f: number): number {
  let n = 0
  for (let a = 0; a < HORDE.arrows; a++) if (h.aAge[a] >= 0 && !h.aStuck[a] && h.aFoe[a] === f) n++
  return n
}

/** Loose an arrow from soldier `i` at foe `o`: a lob that leads a moving target, with skill spread. */
function loose(h: Horde, i: number, o: HordeFoe, ground: HordeWorld['ground'], spreadK: number): void {
  let a = -1
  for (let k = 0; k < HORDE.arrows; k++) if (h.aAge[k] < 0) { a = k; break }
  if (a < 0) {
    // all in use: reuse the oldest stuck one
    let old = -1
    for (let k = 0; k < HORDE.arrows; k++) if (h.aStuck[k] && (old < 0 || h.aAge[k] > h.aAge[old])) old = k
    if (old < 0) return
    a = old
  }
  const A = HORDE.arrow
  const sy = (ground ? ground(h.x[i], h.z[i]) : 0) + 1.5
  const ty = o.y + 1.1
  let tx = o.x, tz = o.z
  const d0 = Math.hypot(tx - h.x[i], tz - h.z[i])
  const t0 = d0 / A.speed
  tx += (o.vx ?? 0) * t0
  tz += (o.vz ?? 0) * t0
  const dx = tx - h.x[i], dz = tz - h.z[i]
  const d = Math.hypot(dx, dz) || 1
  const t = d / A.speed
  const err = A.spread * spreadK
  const ang = (hordeRoll(h) - 0.5) * 2 * err
  const c = Math.cos(ang), s = Math.sin(ang)
  const ux = (dx / d) * c - (dz / d) * s, uz = (dx / d) * s + (dz / d) * c
  const far = 1 + (hordeRoll(h) - 0.5) * err * 2
  h.ax[a] = h.x[i] + ux * 0.5
  h.az[a] = h.z[i] + uz * 0.5
  h.ay[a] = sy
  h.avx[a] = ux * A.speed * far
  h.avz[a] = uz * A.speed * far
  h.avy[a] = (ty - sy + 0.5 * A.gravity * t * t) / t
  h.aAge[a] = 0
  h.aStuck[a] = 0
  h.aDamage[a] = HORDE.stats.bow.damage * HORDE_SKILL[h.skill].damage
  h.aFoe[a] = h.target[i]
  h.arrowsLoosed++
}

function stepArrows(h: Horde, dt: number, foes: readonly HordeFoe[], ground: HordeWorld['ground']): void {
  const A = HORDE.arrow
  for (let a = 0; a < HORDE.arrows; a++) {
    if (h.aAge[a] < 0) continue
    h.aAge[a] += dt
    if (h.aStuck[a]) {
      if (h.aAge[a] > A.stuck) h.aAge[a] = -1
      continue
    }
    if (h.aAge[a] > A.life) { h.aAge[a] = -1; continue }
    const px = h.ax[a], pz = h.az[a]
    h.avy[a] -= A.gravity * dt
    h.ax[a] += h.avx[a] * dt
    h.ay[a] += h.avy[a] * dt
    h.az[a] += h.avz[a] * dt
    // hit a foe: nearest point of this tick's path to the foe's body column
    for (let f = 0; f < foes.length; f++) {
      const o = foes[f]
      if (!o.alive) continue
      if (h.ay[a] < o.y - 0.2 || h.ay[a] > o.y + A.height) continue
      const lx = h.ax[a] - px, lz = h.az[a] - pz
      const l2 = lx * lx + lz * lz || 1e-9
      const t = Math.max(0, Math.min(1, ((o.x - px) * lx + (o.z - pz) * lz) / l2))
      const qx = px + lx * t - o.x, qz = pz + lz * t - o.z
      const r = A.hitR + ((o.r ?? 0.5) - 0.5)
      if (qx * qx + qz * qz <= r * r) {
        addHit(h, 'arrow', f, h.aDamage[a], px, pz, a)
        h.aAge[a] = -1
        break
      }
    }
    if (h.aAge[a] < 0) continue
    const g = ground ? ground(h.ax[a], h.az[a]) : 0
    if (h.ay[a] <= g) {
      h.ay[a] = g
      h.aStuck[a] = 1
      h.aAge[a] = 0
    }
  }
}

/** Arrows in flight (not stuck), for the HUD and tests. */
export function arrowsFlying(h: Horde): number {
  let n = 0
  for (let a = 0; a < HORDE.arrows; a++) if (h.aAge[a] >= 0 && !h.aStuck[a]) n++
  return n
}

/** Clear everyone (match start / end). */
export function clearHorde(h: Horde): void {
  h.state.fill(H_FREE)
  h.aAge.fill(-1)
  h.token.fill(0)
  h.alive = h.kills = h.routs = h.arrowsLoosed = 0
  h.hitCount = 0
  for (let l = 0; l < 8; l++) h.order[l] = 'hold'
}

/** What the crowd should show for soldier `i`: a baked clip name and how far through it (0..1 for one-shots). */
export function hordePose(h: Horde, i: number): { clip: 'idle' | 'run' | 'punch' | 'hit' | 'death'; t: number; share: boolean } {
  const st = h.state[i]
  if (st === H_DEAD) return { clip: 'death', t: h.deadT[i] * 1.3, share: false }
  if (h.stagger[i] > 0) return { clip: 'hit', t: 1 - h.stagger[i] / HORDE.stagger, share: true }
  if (h.swing[i] >= 0) {
    const K = h.kind[i] === 0 ? HORDE.stats.sword : HORDE.stats.bow
    return { clip: 'punch', t: Math.min(1, h.swing[i] / K.swing), share: true }
  }
  if (h.speed[i] > 0.6) return { clip: 'run', t: h.stride[i], share: false }
  return { clip: 'idle', t: h.time + i * 0.37, share: false }
}
