// Trial 2's bending controller, one per fighter (the player and the foe use the same one). Pure: no DOM, no three.js.
//
// It owns the stamina bar, the cooldowns, the short memory for a button pressed a moment too early, the move under
// way and the frame it is on, and being held (frozen or stunned) until a Break-Free. It says WHEN: `stepBend` returns
// the marks that fired in this tick, never skipping one however long the tick was, and `bending-world.ts` does what
// they mean. The clips and frames come from `bending-moves.ts`.

import {
  BEND_MOVES,
  BEND_ORDER,
  FPS,
  choosePlan,
  defaultPlan,
  markFrame,
  stanceOf,
  type BendMark,
  type BendMoveId,
  type BendPlan,
  type BendStance,
  type ClipInfo,
} from './bending-moves.ts'
import { BEND_FOLLOW, followWindow, withFollow } from './bending-follow.ts'

export const BENDING = {
  stamina: {
    max: 100,
    /** points a second once it recovers */
    regen: 24,
    /** seconds after a move is over before it starts to recover */
    wait: 0.35,
  },
  /** a press is remembered this long (s): pressed near the end of a move, the next one still comes out */
  buffer: 0.34,
  /** a Dodge may cut a move short before its first blow, but not later */
  dodgeCut: true,
  held: {
    /** seconds encased in ice when nobody breaks free */
    freeze: 2.2,
    /** a stun at least this long can be broken out of */
    stun: 0.45,
    /** after ice or a Break-Free nothing holds the fighter again for this long (s) */
    grace: 2.4,
    /** ... and right after the burst nothing hurts them either */
    safe: 0.35,
    /** a Break-Free to the side turns the body at most this far (radians) to go the way that is held */
    turn: 0.7,
  },
  /** Block held: whatever comes from the front is caught on the element. It costs stamina to hold, and more per blow */
  guard: {
    drain: 6,
    /** points of stamina per point of damage it stops */
    per: 0.6,
    /** what still comes through, of the damage and of the shove */
    damage: 0.15,
    shove: 0.35,
    /** a blow in the first moments (s) is thrown off altogether, if the guard was down this long before */
    parry: 0.18,
    again: 0.4,
    /** how far round to either side it covers (radians) */
    half: 1.15,
    /** the pace that is left behind it */
    slow: 0.42,
    /** no stamina left: it is broken, and they stand open this long (s) */
    broken: 0.8,
    /** what a parried fist costs its owner (s) */
    parried: 0.55,
  },
  /** riding the element in the air (Jump held) costs this much a second; landing a Ground Pound costs that much */
  ride: 15,
  pound: 12,
  chill: {
    /** ice hits it takes to freeze */
    toFreeze: 3,
    /** seconds until the chill is forgotten */
    time: 4,
  },
}

export type BendDeny = 'stamina' | 'cooldown' | 'held' | 'air'

/** The timing each move is played with on one body. */
export type PlanBook = Record<BendMoveId, BendPlan>

export interface BendState {
  /** the plans this fighter's body plays */
  book: PlanBook
  /** the move under way, or null */
  id: BendMoveId | null
  plan: BendPlan | null
  /** it is the move's follow-up (bending-follow.ts) */
  follow: boolean
  /** the frame it is on (30 a second of clip, frame 1 = the start) */
  frame: number
  /** the next mark to fire */
  next: number
  /** which way the move goes (radians, 0 = +Z), set when it starts, turned by the game until the `aim` frame */
  yaw: number
  /** Dodge: the way out (a unit vector); mirrored = the clip for the fighter's left */
  dirX: number
  dirZ: number
  mirrored: boolean
  /** counts moves started: tells two of the same in a row apart */
  serial: number
  /** how far the move under way was charged (hold-charge.ts), 0..1, and the waiting press */
  charge: number
  wantCharge: number
  stamina: number
  /** seconds since the last move let go */
  rest: number
  /** seconds left per move */
  cd: Record<BendMoveId, number>
  /** a press waiting for its chance */
  want: BendMoveId | null
  wantT: number
  wantX: number
  wantZ: number
  /** the last press that could not go off, for the HUD's "no" flash */
  denied: BendDeny | null
  deniedT: number
  /** held in ice (seconds left) */
  frozen: number
  /** ice hits so far, and seconds until they are forgotten */
  chill: number
  chillT: number
  /** cannot be frozen again until this runs out */
  grace: number
  /** untouchable until this runs out (just burst free) */
  safe: number
  /** what the last group's buttons bend now: Water or Ice, Blaze or Lightning, Storm or Sky */
  stance: BendStance
  /** seconds Block has been up, or -1; whether it still throws the first blow off; and seconds since it was down last */
  guard: number
  crisp: boolean
  lowered: number
  /** broken: no guard until this runs out */
  open: number
}

/** The plans for a body with these clips; a move without a clip keeps its first plan's timing. */
export function planBook(clips: readonly ClipInfo[] = []): PlanBook {
  const book = {} as PlanBook
  for (const id of Object.keys(BEND_MOVES) as BendMoveId[]) book[id] = withFollow(id, choosePlan(id, clips) ?? defaultPlan(id))
  return book
}

/** What a move costs this fighter, and seconds until it may use it again: the export's numbers when it has them. */
export function costOf(s: BendState, id: BendMoveId): number {
  return s.book[id].cost ?? BEND_MOVES[id].cost
}
export function cooldownOf(s: BendState, id: BendMoveId): number {
  return s.book[id].cooldown ?? BEND_MOVES[id].cooldown
}

export function newBend(book: PlanBook = planBook()): BendState {
  const cd = {} as Record<BendMoveId, number>
  for (const id of Object.keys(BEND_MOVES) as BendMoveId[]) cd[id] = 0
  return {
    book, id: null, plan: null, follow: false, frame: 1, next: 0, yaw: 0, dirX: 0, dirZ: 0, mirrored: false, serial: 0, charge: 0, wantCharge: 0,
    stamina: BENDING.stamina.max, rest: 9, cd, want: null, wantT: 0, wantX: 0, wantZ: 0, denied: null, deniedT: 9,
    frozen: 0, chill: 0, chillT: 0, grace: 0, safe: 0, stance: 'water', guard: -1, crisp: false, lowered: 9, open: 0,
  }
}

/** A new round: everything full and ready. The body's plans and the stance stay. */
export function resetBend(s: BendState): void {
  Object.assign(s, newBend(s.book), { serial: s.serial, stance: s.stance })
}

/** Whether the move under way has passed the frame that lets go of the fighter. */
export function released(s: BendState): boolean {
  return !s.id || !s.plan || s.frame >= s.plan.cancel
}

/** Whether the fighter's feet are taken by a move (no walking, jumping or punching). */
export function rooted(s: BendState): boolean {
  return !released(s)
}

/** Whether the first mark that hurts, blocks or carries has gone off (gathering and planting a foot do not count). */
function committed(s: BendState): boolean {
  if (!s.plan) return false
  for (const [m, f] of s.plan.marks) {
    if (m === 'gather' || m === 'plant' || m === 'lunge' || m === 'crack') continue
    return s.frame >= f
  }
  return false
}

/** Whether hits are shrugged off right now (the stone moves' armour). */
export function armoured(s: BendState): boolean {
  if (!s.id || !s.plan) return false
  const a = BEND_MOVES[s.id].armour
  if (!a || s.follow) return false
  const from = markFrame(s.plan, a.from)
  const to = markFrame(s.plan, a.to)
  return from >= 0 && s.frame >= from && s.frame <= to + 1
}

/** Whether nothing can touch the fighter right now (the Dodge's window and the like, or just burst free). */
export function untouchable(s: BendState): boolean {
  if (s.safe > 0) return true
  if (!s.id || !s.plan) return false
  const from = markFrame(s.plan, 'immune')
  return from >= 0 && s.frame >= from && s.frame < markFrame(s.plan, 'vulnerable')
}

export interface BendCtx {
  /** on the ground */
  grounded: boolean
  /** seconds of stun left */
  stun: number
  /** the round is on and the fighter is alive */
  live: boolean
  /** Block is held */
  guard?: boolean
  /** riding their element through the air */
  riding?: boolean
  /** the moves whose own wall stands: pressed now, they send it off (`readyWalls` in bending-world.ts) */
  walls?: readonly BendMoveId[]
}

/** Whether the fighter is held: only the Break-Free works. */
export function isHeld(s: BendState, ctx: BendCtx): boolean {
  return s.frozen > 0 || ctx.stun >= BENDING.held.stun
}

/** Why a move cannot start now, or null when it can (whatever move is under way aside). */
export function denies(s: BendState, id: BendMoveId, ctx: BendCtx): BendDeny | null {
  if (id === 'break-free') return isHeld(s, ctx) ? (s.cd[id] > 0 ? 'cooldown' : null) : 'held'
  if (isHeld(s, ctx) || ctx.stun > 0) return 'held'
  if (s.cd[id] > 0) return 'cooldown'
  if (s.stamina < costOf(s, id)) return 'stamina'
  if (!ctx.grounded) return 'air'
  return null
}

/** What the same button would flow on into right now: the plan of the move's follow-up, or null. */
export function followNow(s: BendState): BendPlan | null {
  const next = s.id && s.plan && !s.follow ? s.plan.next : null
  if (!next) return null
  const [from, to] = followWindow(s.id!, s.plan!)
  return s.frame >= from && s.frame <= to ? next : null
}

/** What a wall's button does while that wall stands, however long ago it was raised: the plan that sends it off. */
export function launchNow(s: BendState, id: BendMoveId, ctx: BendCtx): BendPlan | null {
  return ctx.walls?.includes(id) ? s.book[id].next ?? null : null
}

/** Whether Block is up. */
export const guarding = (s: BendState): boolean => s.guard >= 0

/** A blow met the guard: its stamina goes. Returns whether that broke it. */
export function guardTakes(s: BendState, damage: number): boolean {
  s.stamina = Math.max(0, s.stamina - damage * BENDING.guard.per)
  s.crisp = false
  if (s.stamina > 0) return false
  lower(s)
  s.open = BENDING.guard.broken
  return true
}

function lower(s: BendState): void {
  if (s.guard >= 0) s.lowered = 0
  s.guard = -1
  s.crisp = false
}

/**
 * A move's button went down. The press is kept for `BENDING.buffer` seconds and goes off as soon as it can.
 * (x, z) is the way the stick points (a world direction; 0, 0 = none), used by the Dodge and the Break-Free. `charge`:
 * how long it was held first (hold-charge.ts), 0..1.
 */
export function press(s: BendState, id: BendMoveId, x = 0, z = 0, charge = 0): void {
  s.want = id
  s.wantCharge = charge
  s.wantT = 0
  s.wantX = x
  s.wantZ = z
  // (at the press: a move that waits its turn must not turn the stance back once the player has changed it again)
  s.stance = stanceOf(id) ?? s.stance
}

function begin(s: BendState, id: BendMoveId, yaw: number, next: BendPlan | null): void {
  const cost = next ? next.cost ?? 0 : costOf(s, id)
  const again = s.id === id
  lower(s)
  s.id = id
  s.plan = next ?? s.book[id]
  s.follow = !!next
  s.charge = next ? 0 : s.wantCharge
  s.frame = 1
  s.next = 0
  s.yaw = yaw
  s.serial++
  s.stamina = Math.max(0, s.stamina - cost)
  if (!next || again) s.cd[id] = cooldownOf(s, id) // (a wall sent off later costs no new wait)
  s.rest = 0
  s.mirrored = false
  if (id === 'break-free' && s.plan.dash && Math.hypot(s.wantX, s.wantZ) > 0.3) {
    // off to the side they hold: the body turns a little so that the leap goes that way, as far as it can
    s.plan = s.plan.dash
    const way = Math.atan2(s.wantX, s.wantZ)
    s.mirrored = Math.sin(way - yaw) < 0 // (the clip goes to the fighter's left)
    const side = way - yaw - (s.mirrored ? -Math.PI / 2 : Math.PI / 2)
    s.yaw += Math.max(-BENDING.held.turn, Math.min(BENDING.held.turn, Math.atan2(Math.sin(side), Math.cos(side))))
  }
  if (id === 'dodge') {
    // the fighter's left is (cos yaw, -sin yaw); no stick = to their right
    let x = s.wantX
    let z = s.wantZ
    const len = Math.hypot(x, z)
    if (len < 0.2) {
      x = -Math.cos(yaw)
      z = Math.sin(yaw)
    } else {
      x /= len
      z /= len
    }
    s.dirX = x
    s.dirZ = z
    s.mirrored = x * Math.cos(yaw) - z * Math.sin(yaw) > 0
  }
}

export interface BendStep {
  /** a move that started in this tick */
  started: BendMoveId | null
  /** a move that was cut short by another one starting (its loose ends must be tidied up) */
  cut: BendMoveId | null
  /** a move that ran to its end */
  ended: BendMoveId | null
  /** what started is a move's follow-up */
  followed: boolean
  /** the marks that fired, in order, each with its move; `n`: how many waves came before it */
  marks: { id: BendMoveId; mark: BendMark; follow: boolean; n: number }[]
  /** a press that just failed */
  denied: BendDeny | null
}

export function newBendStep(): BendStep {
  return { started: null, cut: null, ended: null, followed: false, marks: [], denied: null }
}

/** One tick. `yaw` is the way a move that starts now should go. */
export function stepBend(s: BendState, dt: number, ctx: BendCtx, yaw: number, out: BendStep = newBendStep()): BendStep {
  out.started = out.cut = out.ended = null
  out.followed = false
  out.denied = null
  out.marks.length = 0
  s.deniedT += dt
  for (const id in s.cd) {
    const k = id as BendMoveId
    if (s.cd[k] > 0) s.cd[k] = Math.max(0, s.cd[k] - dt)
  }
  s.grace = Math.max(0, s.grace - dt)
  s.safe = Math.max(0, s.safe - dt)
  s.open = Math.max(0, s.open - dt)
  s.lowered += dt
  if (s.chillT > 0) {
    s.chillT -= dt
    if (s.chillT <= 0) s.chill = 0
  }
  if (s.frozen > 0) {
    s.frozen = Math.max(0, s.frozen - dt)
    if (s.frozen === 0) s.grace = BENDING.held.grace
  }
  if (!ctx.live) {
    s.want = null
    lower(s)
    if (s.id) {
      out.cut = s.id
      drop(s)
    }
    return out
  }

  // the move under way: every mark between the last frame and this one fires, in order
  if (s.id && s.plan) {
    s.frame += dt * FPS * s.plan.rate
    fire(s, out)
    if (s.frame >= s.plan.frames) {
      out.ended = s.id
      drop(s)
    }
  }

  // a waiting press
  if (s.want) {
    const id = s.want
    // the same button again, while the blow goes out: on into the follow-up (no waiting, only its stamina)
    // ... and a wall's button while the wall stands, whenever that is: off it goes
    const flow = id === s.id ? followNow(s) : null
    const next = flow ?? launchNow(s, id, ctx)
    const why = !next ? denies(s, id, ctx) : ctx.stun > 0 || isHeld(s, ctx) ? 'held' : s.stamina < (next.cost ?? 0) ? 'stamina' : !ctx.grounded ? 'air' : null
    const free = !!flow || released(s) || (id === 'break-free' && s.id !== 'break-free')
    const cut = !free && id === 'dodge' && BENDING.dodgeCut && s.id !== 'dodge' && !committed(s)
    if (!why && (free || cut)) {
      if (s.id && !flow) out.cut = s.id // (a follow-up keeps what the hands already hold)
      begin(s, id, yaw, next)
      out.followed = !!next
      s.want = null
      out.started = id
      fire(s, out)
    } else {
      s.wantT += dt
      // no stamina: say so at once (it will not come back within the buffer); the rest may still come good
      if (why === 'stamina' || s.wantT > BENDING.buffer) {
        s.want = null
        s.denied = out.denied = why ?? 'cooldown'
        s.deniedT = 0
      }
    }
  }

  // Block: up as soon as the hands are free, for as long as it is held and there is stamina for it
  if (ctx.guard && ctx.grounded && ctx.stun <= 0 && s.frozen <= 0 && s.open <= 0 && released(s) && s.stamina > 0) {
    if (s.guard < 0) {
      if (s.id) {
        out.cut = s.id
        drop(s)
      }
      s.guard = 0
      s.crisp = s.lowered >= BENDING.guard.again
    } else s.guard += dt
    if (s.guard > BENDING.guard.parry) s.crisp = false
    s.stamina = Math.max(0, s.stamina - BENDING.guard.drain * dt)
    s.rest = 0
    if (s.stamina <= 0) {
      lower(s)
      s.open = BENDING.guard.broken
    }
    return out
  }
  if (s.guard >= 0) lower(s)
  if (ctx.riding) {
    s.stamina = Math.max(0, s.stamina - BENDING.ride * dt)
    s.rest = 0
    return out
  }

  // stamina comes back between moves
  if (released(s)) {
    s.rest += dt
    if (s.rest >= BENDING.stamina.wait) s.stamina = Math.min(BENDING.stamina.max, s.stamina + BENDING.stamina.regen * dt)
  }
  return out
}

function fire(s: BendState, out: BendStep): void {
  const p = s.plan!
  while (s.next < p.marks.length && p.marks[s.next][1] <= s.frame) {
    let n = 0
    for (let i = 0; i < s.next; i++) if (p.marks[i][0].startsWith('wave')) n++
    out.marks.push({ id: s.id!, mark: p.marks[s.next][0], follow: s.follow, n })
    s.next++
  }
}

function drop(s: BendState): void {
  s.id = null
  s.plan = null
  s.follow = false
  s.frame = 1
  s.next = 0
  s.rest = 0
}

/**
 * A blow landed on the fighter: `stops` when it is hard enough to break a move. Returns the move it broke, or null
 * (nothing under way, armour, or a move already let go).
 */
export function struck(s: BendState, stops: boolean): BendMoveId | null {
  if (!stops || !s.id || armoured(s) || s.id === 'break-free' || released(s)) return null
  const id = s.id
  drop(s)
  s.want = null
  return id
}

/** Ice landed: `n` chills. Returns true when that froze the fighter. */
export function chillBy(s: BendState, n: number): boolean {
  if (n <= 0 || s.frozen > 0) return false
  s.chill += n
  s.chillT = BENDING.chill.time
  if (s.chill < BENDING.chill.toFreeze || s.grace > 0) return false
  s.chill = 0
  s.chillT = 0
  s.frozen = BENDING.held.freeze
  lower(s)
  if (s.id && s.id !== 'break-free') drop(s)
  s.want = null
  return true
}

/** Out of the ice (a Break-Free's burst, or a hard blow that shattered it). `safe`: nothing touches them for a moment. */
export function thaw(s: BendState, safe = false): void {
  s.frozen = 0
  s.chill = 0
  s.chillT = 0
  s.grace = BENDING.held.grace
  if (safe) s.safe = BENDING.held.safe
}

/** How far a cooldown has run down, 1 (just used) to 0 (ready). */
export function cooldownShare(s: BendState, id: BendMoveId): number {
  return Math.min(1, s.cd[id] / cooldownOf(s, id))
}

/** What the HUD draws for one fighter. */
export interface BendHudState {
  stamina: number
  /** the move under way */
  active: BendMoveId | null
  held: 'ice' | 'stun' | null
  /** seconds of ice left, as a share */
  heldShare: number
  denied: BendDeny | null
  deniedT: number
  /** `next`: pressed again now, it flows on into this follow-up */
  moves: { id: BendMoveId; cd: number; seconds: number; ready: boolean; dear: boolean; next: string | null }[]
  /** the name of what is under way */
  doing: string | null
  stance: BendStance
  /** Block is up */
  guard: boolean
}

export function hudState(s: BendState, ctx: BendCtx, order: readonly BendMoveId[] = BEND_ORDER): BendHudState {
  const held = s.frozen > 0 ? 'ice' : ctx.stun >= BENDING.held.stun ? 'stun' : null
  const launch = (id: BendMoveId): boolean => !held && s.stamina >= (launchNow(s, id, ctx)?.cost ?? Infinity)
  const follows = !held && s.stamina >= (followNow(s)?.cost ?? Infinity)
  return {
    stamina: s.stamina / BENDING.stamina.max,
    active: s.id,
    held,
    heldShare: s.frozen > 0 ? s.frozen / BENDING.held.freeze : held ? 1 : 0,
    denied: s.denied,
    deniedT: s.deniedT,
    doing: s.id ? (s.follow ? BEND_FOLLOW[s.id]?.name : undefined) ?? BEND_MOVES[s.id].name : null,
    stance: s.stance,
    guard: guarding(s),
    moves: order.map((id) => {
      const go = launch(id)
      return {
        id,
        next: go || (id === s.id && follows) ? BEND_FOLLOW[id]?.name ?? null : null,
        cd: go ? 0 : cooldownShare(s, id),
        seconds: go ? 0 : s.cd[id],
        ready: go || (s.cd[id] <= 0 && s.stamina >= costOf(s, id)),
        dear: !go && s.stamina < costOf(s, id),
      }
    }),
  }
}
