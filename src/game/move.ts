import { FLIP, type FlipDir, flipPush, flipWay } from './flip-arc.ts'
import { type LandKind, landKind } from './landing.ts'

export type { FlipDir }

// Character movement rules: jump, double jump, dodge roll, air dash and the bending dash.
//
// Pure, like sim.ts and posts.ts: no DOM, no three.js, no randomness, so it runs in plain node.
// game.ts owns one MoveState per fighter, fills a MoveIntent from input (or the bot brain) each
// sim tick, calls stepMove, then uses s.vx / s.vz as the fighter's own horizontal velocity (adding
// knockback and sliding against obstacles as it does today) and s.y as height above the ground.
//
// World units are metres (a captain is about 1.9 tall). The ground is flat at y = 0.

export const MOVE = {
  // Gravity on the way up, and a heavier pull on the way down so jumps land with weight.
  gravity: 26,
  fallGravity: 40,
  maxFall: 24,
  // Launch speeds. 8.2 up at gravity 26 gives about a 1.3 m jump. Three stages (Tim 23 Dec): the second press is a
  // clean boost, higher than the first jump; the third is the flip, the way the stick is pushed, with lift enough of its own
  // that the body is round before the ground is there, however low it is thrown.
  jumpSpeed: 8.2,
  // A ground jump crouches this long first, then pushes off (MASTER_PLAN 2.4). A jump from a roll or
  // just off a ledge (coyote time) pushes off at once.
  jumpCrouch: 0.08,
  doubleJumpSpeed: 9.4,
  flipSpeed: 6.4,
  /** ... and this much more at the ground itself, less and less up to `flipLowY` (m) */
  flipLow: 1.8,
  flipLowY: 1,
  /** the flip's own time: holding Jump through it does not start a ride until the body is round (s); the rest of it,
   *  the way it carries over the ground with it, is in flip-arc.ts */
  flipTime: FLIP.time,
  // Extra presses allowed in the air: the boost, then the flip.
  airJumps: 2,
  // Grace windows: jump still counts as a ground jump just after running off an edge, and a press
  // just before landing is remembered and fires on touchdown.
  coyote: 0.1,
  buffer: 0.12,
  // How fast the fighter's own horizontal velocity moves toward what the stick asks for (m/s²).
  // A person needs about a quarter second to reach a run and stops (or cuts) a little quicker than
  // that: groundAccel when speeding up, groundDecel when slowing down or changing direction.
  groundAccel: 30,
  groundDecel: 44,
  // Look plan Step 34 (feel numbers in move-feel.ts): whatever the top speed, reach it in `runRamp` s (never
  // slower than groundAccel); a stop skids to rest over `stopTime` s from the speed it started at (never harder
  // than groundDecel, never softer than `stopMin`); a sharp turn reverses a run in about `turnTime` s.
  runRamp: 0.22,
  stopTime: 0.34,
  stopMin: 28,
  turnTime: 0.3,
  // A body has weight: the push is strongest off the mark and eases into the top speed, a brake bites at once and lets
  // go softly (times the rates above: at a standstill, at full speed; they come out at the same times). A turn of up to
  // `carve` radians is run as an arc at (nearly) full speed, a sharper one is a plant: down, round and off again.
  pushOff: [1.27, 0.74],
  brakeOff: [0.76, 1.28],
  carve: 1.95,
  carveFrom: 1.2, // m/s: slower than this there is no arc to run
  carveScrub: 0.15, // speed given up in the middle of a right-angle turn
  // Look plan Step 46: air steering is 60% of the ground's (groundAccel 30)
  airAccel: 18,
  // Step 46.1: a short hang at the top of a jump: gravity times hangG while the rise or fall is slower than hangV
  hangV: 1.6,
  hangG: 0.55,
  // Step 46.2: the double jump turns the run toward the stick, keeping at least this share of the stick's speed
  doubleTurn: 0.8,
  // Landing: any landing slows you briefly; falling faster than hardLandSpeed is a heavy landing.
  landTime: 0.1,
  heavyLandTime: 0.26,
  landSlow: 0.6,
  heavyLandSlow: 0.3,
  hardLandSpeed: 12,
  // Landing from a big fall (about 3.5 m or more) while moving turns into a forward roll that carries
  // the speed on (no invulnerability: it is a recovery, not a dodge). Standing still, it is a hard landing.
  rollLandSpeed: 17,
  rollLandMin: 2,
  // Ground dodge roll.
  dodgeTime: 0.38,
  dodgeDistance: 4.2,
  // A quick tap is a short low sidestep instead (MASTER_PLAN 2.5); holding the button past stepDecide
  // (or dodging at sprint speed) turns it into the full roll. Same invulnerable window from the start.
  stepTime: 0.22,
  stepDistance: 1.6,
  stepDecide: 0.1,
  rollSpeed: 7,
  // Invulnerable from..to seconds into a roll.
  dodgeIFrom: 0,
  dodgeITo: 0.26,
  // A roll can be cancelled into a jump after this long.
  dodgeJumpCancel: 0.26,
  // Air dash: one per time in the air, gravity paused while it runs.
  airDashTime: 0.24,
  airDashDistance: 3.4,
  // Time after a dodge or air dash ends before the next one.
  dodgeCooldown: 0.45,
  // Bend-flight: hold Jump this long while in the air to start flying; the meter must have at
  // least flightMin left (a firm tap is up to a quarter of a second: it is a jump, not a ride) to start; it refills at flightRegen per second while on the ground.
  flightHold: 0.26,
  flightMin: 0.2,
  flightRegen: 0.55,
  // Bending dash (MASTER_PLAN 8.1): a straight burst forward, or backward while still facing
  // forward, pushed by the fighter's element. Not a dodge: no invulnerable window. In the air it
  // holds your height while it runs (one per time in the air).
  dashTime: 0.28,
  dashDistance: 5.6,
  dashBackDistance: 4.4,
  dashCooldown: 0.5,
  // Share of the dash speed kept when it ends, so it glides out instead of stopping dead.
  dashExit: 0.35,
  // A dash can be jumped out of after this long (dash-jumps carry the speed).
  dashJumpCancel: 0.14,
  // Look plan Step 44: a dodge at a sprint (from slideFrom m/s, `MoveIntent.slide`) is a slide along the ground:
  // it slows by slideDecel m/s² (less downhill, more uphill: slideSlopeG per unit of rise per metre) until
  // slideEnd m/s or slideMax s. Same invulnerable window as a roll (dodgeIFrom..dodgeITo); a jump ends it.
  slideFrom: 6.4,
  slideDecel: 8,
  slideSlopeG: 6.5,
  slideEnd: 2.8,
  slideMax: 1.15,
  // Tim 14 Dec: the slide became the Element Charge (element-charge.ts): a dodge at a sprint drives forward at
  // chargeSpeed m/s, slowing by chargeDecel m/s², for chargeTime s (about 6.5 m), upright, through foes
  chargeSpeed: 14.5,
  /** a charge needs at least this run speed (a bot's run reaches it; a slide needed slideFrom) */
  chargeFrom: 3.5,
  chargeDecel: 5,
  chargeTime: 0.5,
} as const

// ---- Bend-flight: each element "flies" its own way ----
//
// Hold Jump in the air (or press it with no double jump left) to fly while the meter lasts.
// Let go, run dry, dodge or land, and you fall normally. Vertical control is one rule for all:
// vy moves toward min(climb, max(sink, (ceiling - y) * 3)), so a high ceiling climbs, a ceiling of 0
// glides down at `sink`, and a low ceiling skims the ground.
/**
 * Earth's ride starts off a pillar of rock that throws the bender up. It is a launch, not a ladder: one pillar at a time,
 * one for every time the feet leave the ground, `cooldown` seconds between two, and none carries anybody over `height`.
 */
export const PILLAR = {
  /** the highest a pillar stands, and takes the feet (m above the ground) */
  height: 4.5,
  /** seconds from one launch to the next, however soon the feet are down again */
  cooldown: 4,
  /** pillars of one bender standing at the same time */
  active: 1,
  /** it lifts by at least this much, or it does not come (m) */
  least: 0.5,
} as const

/** Why a pillar does not come: still in the air off the last one, too soon after it, or already up as high as it goes. */
export type PillarDeny = 'air' | 'cooldown' | 'high'

/** Whether the ground answers now (null), or why not. */
export function pillarDenies(s: Pick<MoveState, 'pillarUsed' | 'pillarCd' | 'y'>): PillarDeny | null {
  if (s.pillarUsed) return 'air'
  if (s.pillarCd > 0) return 'cooldown'
  return s.y > PILLAR.height - PILLAR.least ? 'high' : null
}

export type FlightKind = 'jet' | 'glide' | 'spout' | 'surf'

export interface FlightProfile {
  kind: FlightKind
  // Seconds of flight on a full meter.
  duration: number
  // Horizontal top speed (m/s) and how fast you reach it (m/s²).
  speed: number
  accel: number
  // Upward kick when flight starts (vy is raised to at least this).
  lift: number
  // Highest climb speed, lowest sink speed (negative), target height above the ground, and how
  // fast vy follows its target (m/s²).
  climb: number
  sink: number
  ceiling: number
  vyAccel: number
  // it starts off a pillar (Earth): PILLAR's limits hold
  pillar?: boolean
  // the air carries it by its speed (Air): it sinks at `slow` hanging still and only at `sink` from `full` m/s on
  wing?: { slow: number; full: number }
}

export const FLIGHT: Record<'fire' | 'water' | 'earth' | 'air', FlightProfile> = {
  // Fire: jets from hands and feet. Climbs hard and fast, short fuel.
  fire: { kind: 'jet', duration: 2.2, speed: 12, accel: 28, lift: 6, climb: 6.5, sink: -3, ceiling: 7, vyAccel: 30 },
  // Air: flat on the wind. An updraft throws you up, then the speed itself carries you (`wing`); fastest and longest.
  air: { kind: 'glide', duration: 5, speed: 13, accel: 24, lift: 9, climb: 0, sink: -1, ceiling: 0, vyAccel: 14, wing: { slow: -1.7, full: 9 } },
  // Water: a water spout rises under you and carries you at hover height.
  water: { kind: 'spout', duration: 3.2, speed: 8.5, accel: 20, lift: 5, climb: 5, sink: -3, ceiling: 4.5, vyAccel: 16 },
  // Earth: rides a floating slab of rock, skimming the ground; the start throws you up off a pillar.
  earth: { kind: 'surf', duration: 3, speed: 10.5, accel: 22, lift: 9, climb: 3, sink: -5, ceiling: 1.1, vyAccel: 12, pillar: true },
}

export interface MoveState {
  // Height above the ground and vertical speed (positive is up).
  y: number
  vy: number
  grounded: boolean
  // The fighter's own horizontal velocity (no knockback), m/s.
  vx: number
  vz: number
  /** speed when the current stop began (0 = not stopping; Step 34) */
  brakeFrom: number
  airJumpsUsed: number
  coyoteT: number
  bufferT: number
  // Seconds of landing recovery left, and how heavy that landing was (0 light .. 1 heavy).
  landT: number
  landImpact: number
  landKind: LandKind // Step 48: the last landing's kind (landing.ts)
  landFall: number // Step 48: the last landing's fall speed (m/s)
  // Seconds into the jump's crouch (-1 = not crouching).
  crouchT: number
  // Seconds into the current dodge, or -1 when not dodging.
  dodgeT: number
  dodgeAir: boolean
  // The current roll is a landing roll from a big fall (no invulnerable window).
  dodgeLand: boolean
  // A ground dodge is a full roll (true) or a sidestep (false); the button is still held (may become a roll).
  dodgeRoll: boolean
  dodgeHold: boolean
  // When a sidestep becomes a roll its speed ramps from the step's into the roll's (no jolt):
  // the roll's speed is scaled by dodgeKick at dodgeSwitchT, rising to full over 0.08 s.
  dodgeKick: number
  /** a held sidestep that became the roll covers the roll's full length: its rest is stretched by this */
  dodgeStretch: number
  dodgeSwitchT: number
  dodgeDirX: number
  dodgeDirZ: number
  dodgeCd: number
  airDashUsed: boolean
  // The bending dash: seconds in (-1 = not dashing), its world direction, backward or forward,
  // cool-down left, and whether the one dash allowed in the air has been used.
  dashT: number
  dashDirX: number
  dashDirZ: number
  dashBack: boolean
  dashCd: number
  dashAirUsed: boolean
  // Step 44: seconds into a slide (-1 = not sliding), its direction and speed
  slideT: number
  slideDirX: number
  slideDirZ: number
  slideV: number
  /** Tim 14 Dec: this slide is an Element Charge */
  charging: boolean
  // Bend-flight: flying now, the meter (0..1), seconds flying, seconds Jump has been held in the air.
  flying: boolean
  flightMeter: number
  flightT: number
  jumpHoldT: number
  // One-tick events for sound, effects and animation. Cleared at the start of every stepMove.
  jumped: boolean
  /** the second press: the boost */
  doubleJumped: boolean
  /** the third press: over, this way */
  flipped: boolean
  flipDir: FlipDir
  crouched: boolean // a ground jump's crouch started
  landed: boolean
  landRolled: boolean // this landing turned into a roll
  dodged: boolean
  dodgeRolled: boolean // a sidestep turned into a roll this tick
  dashed: boolean // a dash started this tick
  dashEnded: boolean
  slid: boolean // a slide started this tick
  slideEnded: boolean
  flightStarted: boolean
  /** Jump was held for a pillar that does not come (once a hold), and why */
  pillarDenied: PillarDeny | null
  pillarTold: boolean
  /** seconds until the next pillar; one has been used since the feet left the ground */
  pillarCd: number
  pillarUsed: boolean
  /** a ride has thrown them up since the feet left the ground: starting it again only goes on */
  kickUsed: boolean
  /** seconds into the flip (-1 = none), the way over the ground it carries and how far (m) */
  flipT: number
  flipX: number
  flipZ: number
  flipReach: number
  flightSpent: boolean // Step 47: the flight ended this tick because the meter ran out (the tumble)
  flightEnded: boolean
}

/** A flip from a push of the stick (any scale; `right` below 0 = to the left): the stronger way counts, none = front. */
export function flipOf(forward: number, right: number): FlipDir {
  const most = Math.max(Math.abs(forward), Math.abs(right))
  if (most < 0.2) return 'front'
  if (Math.abs(right) > Math.abs(forward) + 1e-6) return right < 0 ? 'left' : 'right'
  return forward < 0 ? 'back' : 'front'
}

/** The way the stick was last pushed: a push let go of just before the third press still counts (`AIM.keep` s), and a
 *  small one does too (`AIM.least`, after the stick's own curve). */
export const AIM = { keep: 0.25, least: 0.1 } as const
export interface FlipAim {
  dir: FlipDir
  t: number
}
export function stepFlipAim(aim: FlipAim, forward: number, right: number, dt: number): FlipDir {
  const most = Math.max(Math.abs(forward), Math.abs(right))
  if (most >= AIM.least) {
    aim.dir = flipOf(forward / most, right / most)
    aim.t = AIM.keep
  } else if ((aim.t -= dt) <= 0) {
    aim.dir = 'front'
    aim.t = 0
  }
  return aim.dir
}

export interface MoveIntent {
  /** the way the flip turns over (left out: by the way they want to go), and the way they face for it (else `face`) */
  flip?: FlipDir
  flipX?: number
  flipZ?: number
  // Horizontal velocity the stick asks for, m/s, already scaled by speed, sprint and swing slow.
  wantX: number
  wantZ: number
  // True only on the tick the button went down.
  jump: boolean
  dodge: boolean
  // Facing direction, used for a backstep when dodging with the stick centred.
  faceX: number
  faceZ: number
  // Jump is held down right now (for bend-flight), and this fighter's flight (none = cannot fly).
  jumpHeld?: boolean
  // Dodge is held down right now (a held dodge rolls, a tap sidesteps). Left out = always roll (bots).
  dodgeHeld?: boolean
  flight?: FlightProfile | null
  // The dash button went down this tick, which way the body faces (the dash goes along it), and
  // whether it is the backward dash.
  dash?: boolean
  dashBack?: boolean
  // Step 44: a dodge now slides (the game sets it at a sprint), and the ground's rise per metre along the move
  slide?: boolean
  slope?: number
  /** Tim 14 Dec: the dodge at a sprint is an Element Charge instead of a slide */
  charge?: boolean
}

export function makeMoveState(): MoveState {
  return {
    y: 0,
    vy: 0,
    grounded: true,
    vx: 0,
    vz: 0,
    brakeFrom: 0,
    airJumpsUsed: 0,
    coyoteT: 0,
    bufferT: 0,
    landT: 0,
    landImpact: 0,
    landKind: 'soft',
    landFall: 0,
    crouchT: -1,
    dodgeT: -1,
    dodgeAir: false,
    dodgeLand: false,
    dodgeRoll: true,
    dodgeHold: false,
    dodgeKick: 1,
    dodgeStretch: 1,
    dodgeSwitchT: 0,
    dodgeDirX: 0,
    dodgeDirZ: 1,
    dodgeCd: 0,
    airDashUsed: false,
    dashT: -1,
    dashDirX: 0,
    dashDirZ: 1,
    dashBack: false,
    dashCd: 0,
    dashAirUsed: false,
    slideT: -1,
    slideDirX: 0,
    slideDirZ: 1,
    slideV: 0,
    charging: false,
    flying: false,
    flightMeter: 1,
    flightT: 0,
    jumpHoldT: 0,
    jumped: false,
    doubleJumped: false,
    flipped: false,
    flipDir: 'front',
    crouched: false,
    landed: false,
    landRolled: false,
    dodged: false,
    dodgeRolled: false,
    dashed: false,
    dashEnded: false,
    slid: false,
    slideEnded: false,
    flightStarted: false,
    pillarDenied: null,
    pillarTold: false,
    pillarCd: 0,
    pillarUsed: false,
    kickUsed: false,
    flipT: -1,
    flipX: 0,
    flipZ: 0,
    flipReach: 0,
    flightSpent: false,
    flightEnded: false,
  }
}

/** Back to standing still on the ground (respawn, match start). */
export function resetMove(s: MoveState): void {
  Object.assign(s, makeMoveState())
}

// Fraction of the dodge distance covered by fraction u of its time. Fast out, slow finish.
function dodgeEase(u: number): number {
  const t = u < 0 ? 0 : u > 1 ? 1 : u
  return t * (1.6 - 0.6 * t)
}

// Move (vx, vz) toward (wx, wz) as one vector: speeding up uses `up`, slowing or turning uses `down`.
function approachVel(s: MoveState, wx: number, wz: number, up: number, down: number, dt: number): void {
  const dx = wx - s.vx
  const dz = wz - s.vz
  const d = Math.hypot(dx, dz)
  if (d < 1e-9) return
  const speeding = wx * wx + wz * wz > s.vx * s.vx + s.vz * s.vz + 1e-6 && dx * s.vx + dz * s.vz >= 0
  const step = (speeding ? up : down) * dt
  if (d <= step) {
    s.vx = wx
    s.vz = wz
  } else {
    s.vx += (dx / d) * step
    s.vz += (dz / d) * step
  }
}

// Step 34: ground speed-up, stop and turn rates from times, so every top speed feels the same.
function groundVel(s: MoveState, wx: number, wz: number, dt: number): void {
  const want = Math.hypot(wx, wz)
  const cur = Math.hypot(s.vx, s.vz)
  // how far on the way to the wished speed: the push falls off as it gets there
  const push = MOVE.pushOff[0] + (MOVE.pushOff[1] - MOVE.pushOff[0]) * Math.min(1, cur / Math.max(0.05, want))
  const up = Math.max(MOVE.groundAccel, want / MOVE.runRamp) * push
  if (want < 0.05) {
    // a stop: skid down from the speed it began at
    if (s.brakeFrom <= 0) s.brakeFrom = cur
    const bite = MOVE.brakeOff[0] + (MOVE.brakeOff[1] - MOVE.brakeOff[0]) * Math.min(1, cur / Math.max(0.05, s.brakeFrom))
    const down = Math.min(MOVE.groundDecel, Math.max(MOVE.stopMin, s.brakeFrom / MOVE.stopTime)) * bite
    approachVel(s, wx, wz, up, down, dt)
    if (Math.hypot(s.vx, s.vz) < 1e-3) s.brakeFrom = 0
    return
  }
  s.brakeFrom = 0
  // turning or slowing while still moving: brake hard enough to reverse a run in turnTime
  const down = Math.max(MOVE.groundDecel, (2 * Math.max(want, cur)) / MOVE.turnTime)
  if (cur > MOVE.carveFrom) {
    const off = Math.atan2(s.vz * wx - s.vx * wz, s.vx * wx + s.vz * wz)
    const a = Math.abs(off)
    if (a > 0.02 && a < MOVE.carve) {
      // an arc: the way turns as hard as the feet can push sideways, the speed is kept but for a little
      const to = off - Math.sign(off) * Math.min(a, (down / cur) * dt)
      const scrub = 1 - MOVE.carveScrub * Math.sin(Math.min(Math.PI / 2, a)) ** 2
      const v = approach(cur, want * scrub, (want * scrub > cur ? up : down * 0.6) * dt)
      const w = Math.atan2(wx, wz) - to
      s.vx = Math.sin(w) * v
      s.vz = Math.cos(w) * v
      return
    }
  }
  approachVel(s, wx, wz, up, down, dt)
}

function approach(cur: number, want: number, maxStep: number): number {
  if (cur < want) return Math.min(want, cur + maxStep)
  return Math.max(want, cur - maxStep)
}

function launch(s: MoveState, speed: number): void {
  s.vy = speed
  s.grounded = false
  s.coyoteT = 0
  s.bufferT = 0
  s.landT = 0
}

/** Step 46.2: the double jump can change direction: the run turns to the stick (no slower than it was). */
export function redirect(s: MoveState, wantX: number, wantZ: number): void {
  const w = Math.hypot(wantX, wantZ)
  if (w < 0.5) return
  const sp = Math.max(Math.hypot(s.vx, s.vz), w * MOVE.doubleTurn)
  s.vx = (wantX / w) * sp
  s.vz = (wantZ / w) * sp
}

/** Is the fighter in a roll's invulnerable window right now? */
export function isInvulnerable(s: MoveState): boolean {
  if (s.slideT >= 0) return s.slideT >= MOVE.dodgeIFrom && s.slideT <= MOVE.dodgeITo
  if (s.dodgeT < 0 || s.dodgeLand) return false
  if (s.dodgeAir) return s.dodgeT < MOVE.airDashTime * 0.6
  return s.dodgeT >= MOVE.dodgeIFrom && s.dodgeT <= MOVE.dodgeITo
}

/** Is a slide running (Step 44)? */
export function isSliding(s: MoveState): boolean {
  return s.slideT >= 0
}

/** Is an Element Charge running (Tim 14 Dec)? */
export function isCharging(s: MoveState): boolean {
  return s.slideT >= 0 && s.charging
}

function startSlide(s: MoveState, charge = false): void {
  const v = Math.hypot(s.vx, s.vz) || 1
  s.slideDirX = s.vx / v
  s.slideDirZ = s.vz / v
  s.slideV = charge ? Math.max(v, MOVE.chargeSpeed) : v
  s.charging = charge
  s.slideT = 0
  s.slid = true
  s.crouchT = -1
}

function endSlide(s: MoveState): void {
  s.slideT = -1
  s.charging = false
  s.slideEnded = true
  s.dodgeCd = MOVE.dodgeCooldown
}

/** Is a dodge or air dash running (the game should not start a swing during one)? */
export function isDodging(s: MoveState): boolean {
  return s.dodgeT >= 0
}

/** Speed multiplier from landing recovery, for the game's own use (e.g. bots). */
export function landingSlow(s: MoveState): number {
  if (s.landT <= 0) return 1
  return MOVE.landSlow + (MOVE.heavyLandSlow - MOVE.landSlow) * s.landImpact
}

function startDodge(s: MoveState, it: MoveIntent): void {
  endFlip(s)
  let dx = it.wantX
  let dz = it.wantZ
  let len = Math.hypot(dx, dz)
  if (len < 0.5) {
    // Stick centred: step back away from where you face.
    dx = -it.faceX
    dz = -it.faceZ
    len = Math.hypot(dx, dz)
  }
  if (len < 1e-6) {
    dx = 0
    dz = -1
    len = 1
  }
  s.dodgeDirX = dx / len
  s.dodgeDirZ = dz / len
  s.dodgeT = 0
  s.dodgeAir = !s.grounded
  s.dodgeLand = false
  s.dodgeHold = it.dodgeHeld ?? true
  s.dodgeKick = 1
  s.dodgeStretch = 1
  s.dodgeRoll = it.dodgeHeld === undefined || Math.hypot(s.vx, s.vz) >= MOVE.rollSpeed
  s.crouchT = -1
  s.dodged = true
  s.landT = 0
  if (s.flying) endFlight(s)
  if (s.dodgeAir) {
    s.airDashUsed = true
    s.vy = 0
  }
}

/** How long the current dodge lasts (air dash, roll or sidestep). */
export function dodgeDuration(s: MoveState): number {
  return s.dodgeAir ? MOVE.airDashTime : s.dodgeRoll ? MOVE.dodgeTime : MOVE.stepTime
}

function dodgeLength(s: MoveState): number {
  return s.dodgeAir ? MOVE.airDashDistance : s.dodgeRoll ? MOVE.dodgeDistance : MOVE.stepDistance
}

function endDodge(s: MoveState): void {
  const dur = dodgeDuration(s)
  const dist = dodgeLength(s)
  // Carry a little of the exit speed so it does not stop dead (a sidestep stops almost at once).
  const exit = (dist / dur) * (s.dodgeAir || s.dodgeRoll ? 0.4 : 0.08)
  s.vx = s.dodgeDirX * exit
  s.vz = s.dodgeDirZ * exit
  s.dodgeT = -1
  s.dodgeLand = false
  s.dodgeCd = MOVE.dodgeCooldown
}

/** Is the bending dash running? */
export function isDashing(s: MoveState): boolean {
  return s.dashT >= 0
}

/** Fraction of the dash distance covered by fraction u of its time: a hard burst that eases out. */
export function dashEase(u: number): number {
  const v = Math.min(1, Math.max(0, u))
  return 1 - (1 - v) * (1 - v) * (1 - v)
}

function dashLength(s: MoveState): number {
  return s.dashBack ? MOVE.dashBackDistance : MOVE.dashDistance
}

function startDash(s: MoveState, it: MoveIntent): void {
  endFlip(s)
  const len = Math.hypot(it.faceX, it.faceZ) || 1
  const back = !!it.dashBack
  s.dashDirX = ((back ? -1 : 1) * it.faceX) / len
  s.dashDirZ = ((back ? -1 : 1) * it.faceZ) / len
  s.dashBack = back
  s.dashT = 0
  s.dashed = true
  s.crouchT = -1
  if (!s.grounded) {
    s.dashAirUsed = true
    s.vy = 0
  }
}

function endDash(s: MoveState): void {
  const exit = (dashLength(s) / MOVE.dashTime) * MOVE.dashExit
  s.vx = s.dashDirX * exit
  s.vz = s.dashDirZ * exit
  s.dashT = -1
  s.dashCd = MOVE.dashCooldown
  s.dashEnded = true
}

function startCrouch(s: MoveState): void {
  s.crouchT = 0
  s.bufferT = 0
  s.crouched = true
}

function endFlight(s: MoveState): void {
  s.flying = false
  s.flightEnded = true
  s.jumpHoldT = 0
}

/** Stop flying now (an air slam dives out of flight, a stagger knocks you out of it). */
export function stopFlight(s: MoveState): void {
  if (s.flying) endFlight(s)
}

/** How fast a flight may sink at `speed` m/s over the ground (m/s, below 0): a wing is carried by its speed. */
export function sinkAt(f: FlightProfile, speed: number): number {
  if (!f.wing) return f.sink
  const u = Math.min(1, Math.max(0, speed) / f.wing.full)
  return f.wing.slow + (f.sink - f.wing.slow) * u * (2 - u)
}

/** Seconds of flight left on the meter (0 if this fighter cannot fly). */
export function flightLeft(s: MoveState, f: FlightProfile | null | undefined): number {
  return f ? s.flightMeter * f.duration : 0
}

/** A flip's lift: close over the ground it takes more, so the body is always round before the feet are down. */
export function flipLift(y: number): number {
  return MOVE.flipSpeed + MOVE.flipLow * Math.max(0, 1 - y / MOVE.flipLowY)
}

function startFlip(s: MoveState, it: MoveIntent, dir: FlipDir): void {
  s.flipT = 0
  s.flipDir = dir
  const way = flipWay(dir, it.wantX, it.wantZ, it.flipX ?? it.faceX, it.flipZ ?? it.faceZ)
  s.flipX = way.x
  s.flipZ = way.z
  s.flipReach = way.pushed ? FLIP.reach : FLIP.drift
}

/** The body goes no further over: something else has it now (a dash, a ride, the Ground Pound). */
export function endFlip(s: MoveState): void {
  s.flipT = -1
}

export function stepMove(s: MoveState, it: MoveIntent, dt: number): void {
  s.jumped = false
  s.doubleJumped = false
  s.flipped = false
  s.pillarDenied = null
  s.crouched = false
  s.landed = false
  s.landRolled = false
  s.dodged = false
  s.dodgeRolled = false
  s.dashed = false
  s.dashEnded = false
  s.slid = false
  s.slideEnded = false
  s.flightStarted = false
  s.flightSpent = false
  s.flightEnded = false
  if (dt <= 0) return
  const fl = it.flight ?? null

  s.dodgeCd = Math.max(0, s.dodgeCd - dt)
  s.pillarCd = Math.max(0, s.pillarCd - dt)
  const flipFrom = s.flipT
  if (s.flipT >= 0 && (s.flipT += dt) >= MOVE.flipTime) s.flipT = -1
  s.dashCd = Math.max(0, s.dashCd - dt)
  s.coyoteT = Math.max(0, s.coyoteT - dt)
  s.bufferT = Math.max(0, s.bufferT - dt)
  s.landT = Math.max(0, s.landT - dt)
  if (it.jump) s.bufferT = MOVE.buffer

  // Step 44: a dodge at a sprint on the ground slides instead
  const slideNow = !!it.dodge && !!it.slide && s.grounded && s.slideT < 0 && s.dodgeT < 0 && s.dashT < 0 && s.dodgeCd <= 0 && !s.flying && Math.hypot(s.vx, s.vz) >= (it.charge ? MOVE.chargeFrom : MOVE.slideFrom)
  if (slideNow) startSlide(s, !!it.charge)
  // a jump or leaving the ground ends a slide (the jump keeps its speed)
  if (s.slideT >= 0 && (s.bufferT > 0 || !s.grounded)) endSlide(s)
  // Start a dodge.
  if (!slideNow && s.slideT < 0 && it.dodge && s.dodgeT < 0 && s.dashT < 0 && s.dodgeCd <= 0 && (s.grounded || !s.airDashUsed)) startDodge(s, it)
  // Start a dash (not while dodging or flying).
  if (it.dash && s.dashT < 0 && s.dodgeT < 0 && !s.flying && s.dashCd <= 0 && (s.grounded || !s.dashAirUsed)) startDash(s, it)

  // The jump's crouch: push off when it is done (or at once if the ground went away).
  if (s.crouchT >= 0) {
    s.crouchT += dt
    if (s.crouchT >= MOVE.jumpCrouch || !s.grounded) {
      s.crouchT = -1
      launch(s, MOVE.jumpSpeed)
      s.jumped = true
    }
  }

  // Jumps. During a ground roll, only after the cancel point (which ends the roll).
  // A dash can be jumped out of once it is under way: the jump keeps the dash's speed.
  // (no crouch: it leaves the ground at once, or the crouch would brake the dash)
  if (s.dashT >= MOVE.dashJumpCancel && s.bufferT > 0 && s.grounded) {
    endDash(s)
    s.vx = s.dashDirX * (dashLength(s) / MOVE.dashTime) * 0.6
    s.vz = s.dashDirZ * (dashLength(s) / MOVE.dashTime) * 0.6
    s.bufferT = 0
    launch(s, MOVE.jumpSpeed)
    s.jumped = true
  }
  const rolling = s.dodgeT >= 0 || s.dashT >= 0
  const canCancel = s.dodgeT >= 0 && !s.dodgeAir && s.dodgeT >= MOVE.dodgeJumpCancel
  if (s.bufferT > 0 && s.crouchT < 0 && !s.jumped && (!rolling || canCancel)) {
    if (s.grounded && !canCancel) startCrouch(s)
    else if (s.grounded || s.coyoteT > 0) {
      if (canCancel) endDodge(s)
      launch(s, MOVE.jumpSpeed)
      s.jumped = true
    } else if (!rolling && s.airJumpsUsed < MOVE.airJumps) {
      // the first press in the air is the boost, the next the flip (never less lift than there was already)
      s.airJumpsUsed++
      const over = s.airJumpsUsed > 1
      launch(s, Math.max(s.flying ? 0 : s.vy, over ? flipLift(s.y) : MOVE.doubleJumpSpeed))
      redirect(s, it.wantX, it.wantZ)
      s.doubleJumped = !over
      s.flipped = over
      // by the stick where the game says how it is pushed, else by the way they want to go against the way they face
      if (over) startFlip(s, it, it.flip ?? flipOf(it.wantX * it.faceX + it.wantZ * it.faceZ, it.wantZ * it.faceX - it.wantX * it.faceZ))
    }
  }

  // Bend-flight: start on a long hold in the air, or a press with no jump and no flip left.
  const held = !!it.jumpHeld
  if (fl && !s.grounded && held) s.jumpHoldT += dt
  else s.jumpHoldT = 0
  if (!held || it.jump) s.pillarTold = false
  if (s.flying) {
    s.flightT += dt
    // a flight can lose its settings mid-air (a bot's intent without one): it just ends (8.3 found this)
    if (fl) s.flightMeter = Math.max(0, s.flightMeter - dt / fl.duration)
    if (!fl || !held || s.flightMeter <= 0 || s.grounded) {
      s.flightSpent = !!fl && held && s.flightMeter <= 0 && !s.grounded
      endFlight(s)
    }
  } else if (fl && !s.grounded && s.dodgeT < 0 && s.dashT < 0 && s.flightMeter >= MOVE.flightMin) {
    const pressedSpent = it.jump && !s.jumped && !s.doubleJumped && !s.flipped && s.airJumpsUsed >= MOVE.airJumps
    const asks = (s.jumpHoldT >= MOVE.flightHold || pressedSpent) && s.flipT < 0
    const no = asks && fl.pillar ? pillarDenies(s) : null
    if (no) {
      // no pillar: they fall as they would have. Said once a hold
      if (!s.pillarTold) s.pillarDenied = no
      s.pillarTold = true
    } else if (asks) {
      s.flying = true
      s.flightStarted = true
      s.flightT = 0
      s.bufferT = 0
      if (!s.kickUsed) {
        // (what is left of the way up to the top: the kick runs out exactly there)
        const most = fl.pillar ? Math.sqrt(2 * fl.vyAccel * Math.max(0, PILLAR.height - s.y)) : Infinity
        s.vy = Math.min(most, Math.max(s.vy, fl.lift))
      }
      s.kickUsed = true
      if (fl.pillar) {
        s.pillarUsed = true
        s.pillarCd = PILLAR.cooldown
      }
    }
  }
  if (s.grounded && !s.flying) s.flightMeter = Math.min(1, s.flightMeter + MOVE.flightRegen * dt)

  // Horizontal motion.
  if (s.flying && fl) {
    const len = Math.hypot(it.wantX, it.wantZ)
    const k = len > 0.1 ? (fl.speed * Math.min(1, len / 3)) / len : 0
    const a = fl.accel * dt
    s.vx = approach(s.vx, it.wantX * k, a)
    s.vz = approach(s.vz, it.wantZ * k, a)
  } else if (s.slideT >= 0) {
    // Step 44: the slide slows by friction, less downhill
    s.slideV -= (s.charging ? MOVE.chargeDecel : MOVE.slideDecel + (it.slope ?? 0) * MOVE.slideSlopeG) * dt
    s.slideT += dt
    s.vx = s.slideDirX * Math.max(0, s.slideV)
    s.vz = s.slideDirZ * Math.max(0, s.slideV)
    if (s.charging ? s.slideT >= MOVE.chargeTime : s.slideV <= MOVE.slideEnd || s.slideT >= MOVE.slideMax) endSlide(s)
  } else if (s.dashT >= 0) {
    // Exact distance this tick, whatever the frame rate (like the dodge).
    const t0 = s.dashT
    const t1 = Math.min(MOVE.dashTime, t0 + dt)
    const speed = (dashLength(s) * (dashEase(t1 / MOVE.dashTime) - dashEase(t0 / MOVE.dashTime))) / dt
    s.vx = s.dashDirX * speed
    s.vz = s.dashDirZ * speed
    s.dashT = t1
    if (!s.grounded) s.vy = 0
    if (t1 >= MOVE.dashTime) endDash(s)
  } else if (s.dodgeT >= 0) {
    // a sidestep whose button is still held at stepDecide becomes the full roll
    if (!s.dodgeRoll && !s.dodgeAir) {
      if (s.dodgeT < MOVE.stepDecide) s.dodgeHold = s.dodgeHold && (it.dodgeHeld ?? true)
      else if (s.dodgeHold) {
        s.dodgeRoll = true
        s.dodgeRolled = true
        const u = s.dodgeT / MOVE.dodgeTime
        const rollV = (MOVE.dodgeDistance / MOVE.dodgeTime) * (1.6 - 1.2 * u)
        s.dodgeKick = Math.min(1, Math.hypot(s.vx, s.vz) / rollV)
        s.dodgeSwitchT = s.dodgeT
        // the sidestep already covered part of the way: stretch the rest so the whole roll is dodgeDistance
        const done = MOVE.stepDistance * dodgeEase(s.dodgeT / MOVE.stepTime)
        const rest = MOVE.dodgeDistance * (1 - dodgeEase(u))
        s.dodgeStretch = rest > 0 ? Math.min(1.5, Math.max(1, (MOVE.dodgeDistance - done) / rest)) : 1
      }
    }
    const dur = dodgeDuration(s)
    const dist = dodgeLength(s)
    const t0 = s.dodgeT
    const t1 = Math.min(dur, t0 + dt)
    // Exact distance this tick, whatever the frame rate.
    const ramp = s.dodgeKick + (1 - s.dodgeKick) * Math.min(1, (t0 + dt * 0.5 - s.dodgeSwitchT) / 0.08)
    const speed = ((dist * (dodgeEase(t1 / dur) - dodgeEase(t0 / dur))) / dt) * ramp * (s.dodgeRoll ? s.dodgeStretch : 1)
    s.vx = s.dodgeDirX * speed
    s.vz = s.dodgeDirZ * speed
    s.dodgeT = t1
    if (s.dodgeAir) s.vy = 0
    if (t1 >= dur) endDodge(s)
  } else {
    const slow = landingSlow(s)
    if (s.grounded) groundVel(s, it.wantX * slow, it.wantZ * slow, dt)
    else {
      // a flip swells the speed the way it goes and lets it die away again: added as it is, never steered against
      const was = flipFrom >= 0 ? flipPush(flipFrom, s.flipReach) : 0
      const push = flipFrom >= 0 ? flipPush(flipFrom + dt, s.flipReach) : 0
      s.vx += s.flipX * (push - was)
      s.vz += s.flipZ * (push - was)
      approachVel(s, it.wantX * slow + s.flipX * push, it.wantZ * slow + s.flipZ * push, MOVE.airAccel, MOVE.airAccel, dt)
    }
  }

  // Vertical motion.
  const airDashing = (s.dodgeT >= 0 && s.dodgeAir) || s.dashT >= 0
  if (!s.grounded && !airDashing) {
    if (s.flying && fl) {
      const target = Math.min(fl.climb, Math.max(sinkAt(fl, Math.hypot(s.vx, s.vz)), (fl.ceiling - s.y) * 3))
      s.vy = approach(s.vy, target, fl.vyAccel * dt)
    } else {
      const g = (s.vy > 0 ? MOVE.gravity : MOVE.fallGravity) * (Math.abs(s.vy) < MOVE.hangV ? MOVE.hangG : 1) * (s.flipT >= 0 ? FLIP.float : 1)
      s.vy = Math.max(-MOVE.maxFall, s.vy - g * dt)
    }
    s.y += s.vy * dt
    if (s.flying && fl?.pillar && s.y > PILLAR.height) {
      s.y = PILLAR.height
      s.vy = Math.min(0, s.vy)
    }
    if (s.y <= 0) {
      const fall = -s.vy
      s.y = 0
      s.vy = 0
      s.grounded = true
      s.airJumpsUsed = 0
      s.airDashUsed = false
      s.pillarUsed = s.kickUsed = false
      s.flipT = -1
      s.dashAirUsed = false
      s.landed = true
      if (s.flying) endFlight(s)
      const impact = Math.min(1, Math.max(0, fall / MOVE.hardLandSpeed))
      s.landImpact = impact
      s.landT = impact >= 1 ? MOVE.heavyLandTime : MOVE.landTime * impact
      const hs = Math.hypot(s.vx, s.vz)
      if (fall >= MOVE.rollLandSpeed && hs >= MOVE.rollLandMin && s.dodgeT < 0) {
        // a big fall while moving: roll out of it the way you were going
        s.dodgeDirX = s.vx / hs
        s.dodgeDirZ = s.vz / hs
        s.dodgeT = 0
        s.dodgeAir = false
        s.dodgeLand = true
        s.dodgeRoll = true
        s.dodged = true
        s.landRolled = true
        s.landT = 0
        s.bufferT = 0
      } else if (s.bufferT > 0 && s.dodgeT < 0) {
        // A jump pressed just before touchdown: the landing's bend becomes the jump's crouch.
        startCrouch(s)
      }
      // Step 48: a run-out landing keeps the run going (a dip, no slow-down)
      s.landFall = fall
      s.landKind = landKind(impact, fall, hs, s.landRolled, false)
      if (s.landKind === 'runout') s.landT = 0
    }
  }
}

/**
 * The ground dropped away under a grounded fighter (walked off a ledge). Starts the fall with the
 * coyote window open. Not needed on today's flat map; here for when the map gets height.
 */
export function leaveGround(s: MoveState, groundGap: number): void {
  if (!s.grounded || s.vy > 0) return
  s.grounded = false
  s.y = groundGap
  s.coyoteT = MOVE.coyote
}

/**
 * Throw the fighter upward (Air's rising finisher). Keeps the double jump and air dash available,
 * so the finisher can lead into them. Does nothing if already rising faster.
 */
export function launchUp(s: MoveState, speed: number): void {
  if (s.vy >= speed) return
  s.vy = speed
  s.grounded = false
  s.coyoteT = 0
  s.landT = 0
}
