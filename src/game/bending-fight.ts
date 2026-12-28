// Trial 2: one fighter's side of a bending duel, joined up: the controller (`bending.ts`) says when, the world
// (`bending-world.ts`) does what the marks mean, and this file says where a move carries the body, which way it faces,
// and what a blow does to a move under way. Pure: no DOM, no three.js. The game (`bending-run.ts`) and the balance
// runs (`bending-sim.ts`) both go through here, so a simulated fight follows the same rules as a played one.

import { BENDING, armoured, chillBy, guardTakes, guarding, isHeld, newBend, newBendStep, planBook, released, resetBend, stepBend, struck, thaw, untouchable, type BendCtx, type BendState, type BendStep, type PlanBook } from './bending.ts'
import { FIRE_AIR, FIRE_AIR_FOLLOW, isFireAir, type FireAirId } from './bending-fireair-moves.ts'
import { BEND_KITS, BEND_MOVES, FPS, freeOf, isRide, markFrame, pathAt, type BendMark, type BendMoveId, type BendPlan, type PathAt } from './bending-moves.ts'
import { SLAM } from './seismic-slam-move.ts'
import { boostOf, chargeElement } from './hold-charge.ts'
import { SIGNATURES, isSignature } from './bending-signature-moves.ts'
import { castFollow } from './bending-combos.ts'
import { SHAPE, castMark, chargeShock, driveRide, elOf, forward, freezeOn, meltPrison, readyWalls, rideAt, stopMove, type BendBody, type BendHit, type BendSource, type BendWorld } from './bending-world.ts'

export const FIGHT = {
  /** both fighters start a round with this much health, this far either side of the middle (m) */
  health: 220,
  start: 7,
  /** seconds a hard blow stops a fighter (it also breaks the move they were making) */
  stagger: 0.34,
  /** many blows at once (a burst wall's stones, five lines of ice) shove no faster than this together (m/s), unless one
   *  of them does alone */
  shove: 12,
  /** radians a second a move turns to keep the foe in front, until its `aim` frame */
  turn: 10,
  /** ... and how fast a sweeping one swings */
  sweep: 9,
  /** Dodge: metres it carries the fighter */
  dodge: 3.7,
  /** a striking step stops this far from the foe's middle (m) */
  gap: 1.3,
  ride: {
    /** radians a second the slab can be steered */
    steer: 2.5,
    /** how quickly the rider's body leans into a turn (share a second) */
    lean: 9,
    /** how hard a hopping slab falls back (m/s2) */
    gravity: 17,
  },
  /** how much of a walking foe's way a shot allows for (1 = all of it) */
  lead: { player: 0.65, recruit: 0.15, samurai: 0.45, shogun: 0.75, master: 0.85 },
  /** water slows the legs: for this long (s), to this share of the usual speed */
  soak: { time: 1.4, slow: 0.72 },
  /** Shared walk and player sprint (m/s). */
  walk: 5.2,
  sprint: 9.66,
  /** Closing speed used by the duel AI and both sides of balance simulations (m/s). */
  aiSprint: 6.9,
  /**
   * Walking while the arms do a move (`stride` in bending-moves.ts): how quickly the feet take up the new speed (a
   * second), and the legs take over from the clip's own planted ones; slower than `least` (m/s) they stand.
   */
  under: { ease: 9, legs: 9, least: 0.4, sweep: 0.4 },
  /** a blow of the chain (combo.ts has each one's share and time): how far it reaches (m), at most how much further a
   *  kick does, what it does, the harm it does to cover */
  punch: { reach: 1.95, longer: 0.4, damage: 7, knock: 2.2, breaks: 6 },
} as const

export interface BendFighter {
  body: BendBody
  state: BendState
  step: BendStep
  /** the way a ridden slab is going (radians), and its hop: height (m) and speed (m/s) */
  rideYaw: number
  /** how hard the ridden slab turns now, -1..1 (+ = to its left): the body leans into it */
  lean: number
  hopY: number
  hopV: number
  /** how far round the clip has turned the body (radians) and how high it holds it (m): for the drawing */
  spin: number
  /** metres of a striking step still to go */
  lunge: number
  /** the way a sweeping move was last aimed (radians) */
  aimed: number
  /** walking under a move: the speed (m/s), and how far the legs have taken over from the clip's (0..1, for the drawing) */
  walkX: number
  walkZ: number
  legs: number
  /** how high the clip itself holds the body over the ground (m): for the blows that pass below, not for the drawing */
  air: number
  /** in ice at the last tick (tells when it melted by itself) */
  iced: boolean
  /** the shock of the charged move under way has gone out */
  shocked: boolean
}

export function newBendFighter(id: number, side: number, book: PlanBook = planBook()): BendFighter {
  return {
    body: { id, side, x: 0, z: 0, y: 0, r: 0.55, tall: 1.8, yaw: 0, alive: true, immune: false, frozen: false },
    state: newBend(book), step: newBendStep(), rideYaw: 0, lean: 0, hopY: 0, hopV: 0, spin: 0, lunge: 0, aimed: 0, walkX: 0, walkZ: 0, legs: 0, air: 0, iced: false, shocked: false,
  }
}

/** A new round for this fighter: full stamina, nothing under way. */
export function resetBendFighter(f: BendFighter): void {
  resetBend(f.state)
  f.hopY = f.hopV = f.spin = f.lunge = f.air = f.walkX = f.walkZ = f.legs = 0
  f.iced = false
  f.body.immune = f.body.frozen = false
  f.body.alive = true
}

/** What a move does before it goes off: the shock of a charge waits for the blow. */
const BEFORE: readonly BendMark[] = ['gather', 'plant', 'lunge', 'crack', 'raise', 'immune', 'vulnerable', 'swirl', 'gauntlets']

const PI2 = Math.PI * 2

/** `from` turned toward `to` by at most `most` radians. */
export function turnTo(from: number, to: number, most: number): number {
  let d = (to - from) % PI2
  if (d > Math.PI) d -= PI2
  if (d < -Math.PI) d += PI2
  return from + Math.max(-most, Math.min(most, d))
}

const PATH: PathAt = { fwd: 0, left: 0, up: 0, turn: 0 }

/** How fast what a move throws travels (m/s): how far ahead of a walking foe to aim. */
const FLIES: Partial<Record<BendMoveId, number>> = {
  'slab-shot': SHAPE.slab.speed,
  'ice-spikes': SHAPE.iceline.speed,
  'tidal-rush': SHAPE.tide.speed,
  // the rows march out one after the other
  'frost-nova': SHAPE.iceline.speed,
  'seismic-slam': SLAM.wave.speed,
  'mountain-spikes': (SHAPE.spikes.rows[1][0] - SHAPE.spikes.rows[0][0]) / SHAPE.spikes.gap,
}

/** The way to face for a move at a foe who is walking (vx, vz); `lead` = how much of their walk to allow for. */
export function aimYaw(id: BendMoveId | null, x: number, z: number, foe: { x: number; z: number; vx: number; vz: number }, lead: number): number {
  let tx = foe.x
  let tz = foe.z
  const v = id ? FLIES[id] ?? (isFireAir(id) ? FIRE_AIR[id].use?.speed : isSignature(id) ? SIGNATURES[id].use.speed : undefined) : undefined
  if (v && lead > 0) {
    const t = Math.hypot(tx - x, tz - z) / v
    tx += foe.vx * t * lead
    tz += foe.vz * t * lead
  }
  return Math.atan2(tx - x, tz - z)
}

/**
 * One tick of a fighter's bending: the controller, the marks that fall due, the way the body faces. `aim` is the way
 * to the foe (`aimYaw`); `bodies` is everyone on the field. Call it for each fighter before the world's own step.
 */
export function stepFighter(w: BendWorld, f: BendFighter, dt: number, ctx: BendCtx, aim: number, bodies: readonly BendBody[]): BendStep {
  const s = f.state
  const b = f.body
  const out = stepBend(s, dt, { ...ctx, walls: ctx.walls ?? readyWalls(w, b.id) }, aim, f.step)
  if (out.cut) stopMove(w, b.id, out.cut)
  if (out.started) {
    f.rideYaw = f.aimed = s.yaw
    f.lean = 0
    f.shocked = false
    f.hopY = f.hopV = f.lunge = 0
  }
  if (s.id && s.plan) {
    // a move follows the foe until it lets fly; a dodge and a ride go their own way
    if (isRide(s.id) && !s.follow) {
      if (s.frame < markFrame(s.plan, 'go')) f.rideYaw = s.yaw = turnTo(s.yaw, aim, FIGHT.turn * dt)
      else s.yaw = f.rideYaw
    } else if (s.frame < s.plan.aim && s.id !== 'break-free') s.yaw = f.aimed = turnTo(s.yaw, aim, FIGHT.turn * dt)
    if (s.plan.sweep) s.yaw = turnTo(s.yaw, f.aimed + sweepAt(s.plan, s.frame), FIGHT.sweep * dt)
    b.yaw = s.yaw
    const at = pathAt(s.plan, s.frame, s.mirrored, PATH)
    f.spin = (at.turn * Math.PI) / 180
    // (some clips lift the hips and leave the root on the ground: then the height known by heart counts)
    f.air = flies(s) ? Math.max(0, at.up, pathAt(s.follow ? FIRE_AIR_FOLLOW[s.id as FireAirId]!.plan : BEND_MOVES[s.id].plans[0], s.frame, false, PATH0).up) : 0
  } else f.spin = f.air = 0
  b.immune = untouchable(s)
  b.frozen = s.frozen > 0
  for (const m of out.marks) {
    if (s.charge > 0 && !m.follow && m.id === s.id && !BEFORE.includes(m.mark) && !f.shocked) {
      f.shocked = true
      chargeShock(w, b, m.id, s.charge, bodies)
    }
    w.boost = s.charge > 0 && !m.follow && m.id === s.id ? boostOf(chargeElement(elOf(m.id)), s.charge) : null
    if (m.follow) castFollow(w, b, m.id, m.mark, m.n, s.yaw, bodies)
    else castMark(w, b, m.id, m.mark, s.yaw, bodies)
    if (m.id === 'break-free' && m.mark === 'burst') {
      thaw(s, true)
      b.frozen = false
      b.immune = true
    }
  }
  w.boost = null
  // whatever a move was still holding when it ran out falls apart
  if (out.ended) stopMove(w, b.id, out.ended)
  if (f.iced && s.frozen <= 0) meltPrison(w, b.id, false)
  f.iced = s.frozen > 0
  return out
}

/** Whether the clip under way takes the body off the ground (Fire and Air: a kick that jumps). */
function flies(s: BendState): boolean {
  if (!s.id || !isFireAir(s.id)) return false
  return !!(s.follow ? FIRE_AIR_FOLLOW[s.id] : FIRE_AIR[s.id])?.fly
}

/** How far to the side a sweeping move points on a frame (radians): there first, then right across while it flows. */
function sweepAt(p: BendPlan, frame: number): number {
  const on = markFrame(p, 'jet')
  const off = markFrame(p, 'jetoff')
  const [a, b] = p.sweep!
  if (frame < p.aim) return 0
  const u = Math.min(1, Math.max(0, (frame - on) / (off - on)))
  const back = Math.min(1, Math.max(0, (frame - off) / 5)) // ... and facing them again when it is over
  return (((a + (b - a) * u) * (1 - back)) * Math.PI) / 180
}

const PATH0: PathAt = { fwd: 0, left: 0, up: 0, turn: 0 }

export interface BendCarry {
  /** no move holds the feet: the fighter walks, jumps and falls by the game's own rules */
  free: boolean
  /** the speed the move gives the body (m/s) */
  vx: number
  vz: number
  /** the height the move holds the feet at (m above the ground), or -1: the game's own */
  y: number
}

export function newCarry(): BendCarry {
  return { free: true, vx: 0, vz: 0, y: -1 }
}

/** The steps a move takes toward the foe: from one mark to another, at most so many metres. */
const STEPS: Partial<Record<BendMoveId, readonly { from: BendMark; to: BendMark; more: number; max: number; gap: number }[]>> = {
  'rock-gauntlets': [
    { from: 'gauntlets', to: 'uppercut', more: 0, max: SHAPE.uppercut.step, gap: FIGHT.gap },
    { from: 'uppercut', to: 'hammer', more: 0, max: SHAPE.hammer.step, gap: FIGHT.gap },
  ],
  // in the air all the way, so the feet have nothing to slide on
  'stone-kick': [{ from: 'lunge', to: 'kick', more: 0, max: SHAPE.kick.step, gap: 1.35 }],
  'tidal-rush': [{ from: 'lunge', to: 'surge', more: 9, max: SHAPE.tide.step, gap: 2.4 }],
}

/** A held height (the glider): up quickly, and let go of at the end. */
function holdAt(s: BendState): number {
  const h = s.id && !s.follow && isFireAir(s.id) ? FIRE_AIR[s.id].hold : undefined
  if (!h || !s.plan) return -1
  const from = markFrame(s.plan, h.from)
  const to = markFrame(s.plan, h.to)
  if (s.frame < from || s.frame >= s.plan.cancel) return -1
  const ease = (u: number): number => u * u * (3 - 2 * u)
  const up = ease(Math.min(1, (s.frame - from) / 14))
  const down = ease(Math.min(1, Math.max(0, (s.frame - to) / Math.max(1, s.plan.cancel - 1 - to))))
  return h.up * up * (1 - down)
}

function stepsOf(s: BendState): readonly { from: BendMark; to: BendMark; more?: number; max: number; gap: number }[] {
  if (s.id && isFireAir(s.id)) {
    const c = (s.follow ? FIRE_AIR_FOLLOW[s.id] : FIRE_AIR[s.id])?.close
    return c ? [c] : NONE
  }
  return (s.id && !s.follow && STEPS[s.id]) || NONE
}
const NONE: readonly never[] = []

/**
 * Where the move under way takes the body this tick. Call it after `stepFighter`; the caller moves the body by
 * (vx, vz) through its own collision. (wishX, wishZ) is the way the stick points (0..1), `foe` whom a striking step
 * closes on.
 */
export function carryFighter(w: BendWorld, f: BendFighter, dt: number, wishX: number, wishZ: number, foe: { x: number; z: number } | null, out: BendCarry): BendCarry {
  const s = f.state
  out.vx = out.vz = 0
  out.y = -1
  out.free = false
  walkUnder(f, dt, wishX, wishZ)
  if (s.frozen > 0) return out
  if (!s.id || !s.plan) {
    out.free = true
    return out
  }
  const p = s.plan
  const rate = p.rate * FPS // frames a second
  if (isRide(s.id) && !s.follow) {
    const go = markFrame(p, 'go')
    const down = markFrame(p, 'down')
    const was = f.rideYaw
    if (s.frame >= go && Math.hypot(wishX, wishZ) > 0.3) f.rideYaw = turnTo(f.rideYaw, Math.atan2(wishX, wishZ), FIGHT.ride.steer * dt)
    const turned = Math.atan2(Math.sin(f.rideYaw - was), Math.cos(f.rideYaw - was)) / Math.max(1e-4, FIGHT.ride.steer * dt)
    f.lean += (turned - f.lean) * (1 - Math.exp(-FIGHT.ride.lean * dt))
    const r = rideAt(s.frame, go, markFrame(p, 'brake'), down)
    out.vx = Math.sin(f.rideYaw) * SHAPE.ride.speed * r.speed
    out.vz = Math.cos(f.rideYaw) * SHAPE.ride.speed * r.speed
    if (f.hopV !== 0 || f.hopY > 0) {
      f.hopV -= FIGHT.ride.gravity * dt
      f.hopY = Math.max(0, f.hopY + f.hopV * dt)
      if (f.hopY === 0) f.hopV = 0
    }
    out.y = s.frame >= markFrame(p, 'ride') && s.frame < down ? r.lift + f.hopY : f.hopY > 0 ? f.hopY : 0
    driveRide(w, f.body.id, out.vx, out.vz)
    out.free = s.frame >= down && released(s) && f.hopY === 0
    if (out.free) out.y = -1
    return out
  }
  if (s.id === 'dodge') {
    // a hard push off that eases out by the time the fighter can be touched again
    const a = 1
    const b = markFrame(p, 'vulnerable') + 1
    const u = Math.min(1, Math.max(0, (s.frame - a) / (b - a)))
    if (u < 1) {
      const v = ((1.9 * (1 - u) ** 0.9 * rate) / (b - a)) * FIGHT.dodge
      out.vx = s.dirX * v
      out.vz = s.dirZ * v
    }
    out.free = released(s)
    return out
  }
  if (released(s)) {
    out.free = true
    return out
  }
  out.y = holdAt(s)
  // the clip's own small steps, so its planted feet do not slide
  const d = forward(s.yaw)
  const now = pathAt(p, s.frame, s.mirrored, PATH)
  const was = pathAt(p, s.frame - rate * dt, s.mirrored, PATH0)
  let ahead = (now.fwd - was.fwd) / dt
  const left = (now.left - was.left) / dt
  for (const step of stepsOf(s)) {
    const from = markFrame(p, step.from)
    const to = markFrame(p, step.to) + (step.more ?? 0)
    if (s.frame < from || s.frame >= to) continue
    if (s.frame - rate * dt < from) {
      const far = foe ? Math.hypot(foe.x - f.body.x, foe.z - f.body.z) - step.gap : step.max
      f.lunge = Math.max(0, Math.min(step.max, far))
    }
    const go = Math.min(f.lunge, (f.lunge * rate * dt) / Math.max(rate * dt, to - s.frame))
    f.lunge -= go
    ahead = Math.max(ahead, go / dt)
  }
  out.vx = d.x * ahead + Math.cos(s.yaw) * left + f.walkX
  out.vz = d.z * ahead - Math.sin(s.yaw) * left + f.walkZ
  return out
}

/** The share of its walk the fighter keeps right now while a move is under way (0 = rooted). */
export function strideNow(s: BendState): number {
  if (!s.id || !s.plan || released(s) || s.frozen > 0) return 0
  const def = BEND_MOVES[s.id]
  if (s.follow) return s.plan.sweep ? FIGHT.under.sweep : 0
  if (!def.stride || (def.strideTo && s.frame >= markFrame(s.plan, def.strideTo))) return 0
  return def.stride
}

/** The feet keep walking under a move that leaves them free, eased so that nothing jerks. */
function walkUnder(f: BendFighter, dt: number, wishX: number, wishZ: number): void {
  const U = FIGHT.under
  const v = strideNow(f.state) * FIGHT.walk
  const len = Math.max(1, Math.hypot(wishX, wishZ))
  const k = 1 - Math.exp(-U.ease * dt)
  f.walkX += ((wishX / len) * v - f.walkX) * k
  f.walkZ += ((wishZ / len) * v - f.walkZ) * k
  if (!f.state.id || released(f.state)) f.walkX = f.walkZ = 0 // (its own legs again)
  const goes = v > 0 && Math.hypot(f.walkX, f.walkZ) > U.least ? 1 : 0
  f.legs += (goes - f.legs) * (1 - Math.exp(-U.legs * dt))
}

/** Jump while riding: the slab hops. Returns whether it did. */
export function hopRide(f: BendFighter): boolean {
  const s = f.state
  if (!isRide(s.id) || s.follow || !s.plan || f.hopY > 0) return false
  if (s.frame < markFrame(s.plan, 'go') || s.frame > markFrame(s.plan, 'brake')) return false
  f.hopV = SHAPE.ride.hop
  return true
}

/**
 * The move a player's buttons ask for this tick, or null. Held in ice or stunned hard, the buttons that would throw
 * the wave or jump tear free instead; every other move still counts as asked for (and is refused, so the HUD says why).
 */
export function askedMove(s: BendState, ctx: BendCtx, moves: readonly BendMoveId[], jump: boolean): BendMoveId | null {
  const last = moves.length ? moves[moves.length - 1] : null
  if (!isHeld(s, ctx)) return last === 'break-free' ? null : last
  return jump || FREES.some((id) => moves.includes(id)) ? 'break-free' : last
}

/** The button that tears free while held: the fourth of the last group, whatever it does otherwise. */
export const FREES: readonly BendMoveId[] = ['break-free', ...Object.values(BEND_KITS).flatMap(freeOf)]

export interface BlowEffect {
  /** the move the blow broke, or null */
  broke: BendMoveId | null
  /** the ice closed round them */
  froze: boolean
  /** the ice they were in broke */
  freed: boolean
  /** how hard it moves them: 0 while a stone move's armour holds */
  push: number
  /** whether it stops them for a moment */
  stagger: boolean
  /** what Block made of it: caught, thrown off altogether, or it went through for lack of stamina */
  guard: 'block' | 'parry' | 'break' | null
  /** the share of the damage that comes through */
  take: number
}

/** What gets round a held Block: what comes up under the feet. */
const UNDER: readonly BendSource[] = ['water-spout', 'ice-prison']

/** Whether Block, held now, is in the way of a blow from (fromX, fromZ). */
export function guardCovers(f: BendFighter, fromX: number, fromZ: number, move: BendSource | 'punch' = 'punch', under = false): boolean {
  if (!guarding(f.state) || under || UNDER.includes(move as BendSource)) return false
  const b = f.body
  const a = Math.atan2(fromX - b.x, fromZ - b.z) - b.yaw
  return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) <= BENDING.guard.half
}

/** Block takes a blow of so much damage. */
export function guardBlow(f: BendFighter, damage: number): BlowEffect {
  const G = BENDING.guard
  const none = { broke: null, froze: false, freed: false }
  if (f.state.crisp) return { ...none, push: 0, stagger: false, guard: 'parry', take: 0 }
  const open = guardTakes(f.state, damage)
  return { ...none, push: open ? 1 : G.shove, stagger: open, guard: open ? 'break' : 'block', take: G.damage }
}

/** What a blow does to the fighter it lands on, besides the damage. */
export function takeBlow(w: BendWorld, f: BendFighter, h: BendHit, side: number): BlowEffect {
  const s = f.state
  if (guardCovers(f, h.fromX, h.fromZ, h.move, h.under)) return guardBlow(f, h.damage)
  const firm = armoured(s)
  if (h.shatter) {
    thaw(s)
    f.body.frozen = f.iced = false
  }
  const under = s.id
  const broke = struck(s, h.heavy)
  if (broke) stopMove(w, f.body.id, broke)
  let froze = false
  if (h.chill > 0 && chillBy(s, h.chill)) {
    froze = true
    if (under && !broke && under !== 'break-free') stopMove(w, f.body.id, under)
    freezeOn(w, f.body, h.by, side)
    f.body.frozen = f.iced = true
  }
  return { broke, froze, freed: h.shatter, push: firm ? 0.25 : 1, stagger: h.heavy && !firm && !froze, guard: null, take: 1 }
}

/** How fast a fighter who is carried along at (vx, vz) goes after one more blow of `knock` m/s in that direction. */
export function shoved(vx: number, vz: number, dirX: number, dirZ: number, knock: number): { x: number; z: number } {
  const x = vx + dirX * knock
  const z = vz + dirZ * knock
  const now = Math.hypot(x, z)
  const most = Math.max(Math.hypot(vx, vz), knock, FIGHT.shove)
  const k = now > most ? most / now : 1
  return { x: x * k, z: z * k }
}

/** How long the world nearly stands still as a blow lands (s): a drop of water hardly, a boot of stone clearly. The
 *  hardest are long enough to be felt in the middle of an exchange (assist.ts HIT_PAUSE.big). */
export function blowStop(damage: number, heavy: boolean): number {
  return Math.min(0.12, 0.018 + Math.max(0, damage) * 0.0022 + (heavy ? 0.018 : 0))
}
