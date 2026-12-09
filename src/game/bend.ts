// Element bending: hold Strike to charge, let go to bend. What you hold when you let go picks the move.
//
// Pure, like move.ts / guard.ts / combo.ts: no DOM, no three.js, no randomness. game.ts owns the
// projectiles, effects and hits; this module decides which move, how strong, and how things fly.
//
//   Tap Strike            -> sword combo (combo.ts), unchanged
//   Hold Strike           -> charge (0.6x .. 1.6x power over BEND_TUNING.chargeFull seconds)
//   Let go, no direction  -> the element's main shot
//   Let go, holding fwd   -> the long-range / multi version
//   Let go, holding back  -> the defensive move around you
//   Let go, in the air    -> the downward air attack

import type { ElementId } from './elements.ts'

export type BendDir = 'neutral' | 'forward' | 'back' | 'air'
// projectile: flies from the hands. ring: hits everyone around you. wall: earth shield in front.
// escape: throws you back and up, with a small push. slam: you dive down; the hit lands with you.
export type BendKind = 'projectile' | 'ring' | 'wall' | 'escape' | 'slam'

export interface BendMove {
  name: string
  kind: BendKind
  // Multipliers on the fighter's sword damage, and impulses in m/s.
  damage: number
  knock: number
  burn: number
  slow: number
  // Projectile: how many, fan angle between them, speed, reach, hit radius, gravity (0 = straight),
  // whether it rolls along the ground, passes through people, and explodes (area radius, 0 = no).
  count: number
  spread: number
  speed: number
  range: number
  radius: number
  gravity: number
  ground: boolean
  pierce: boolean
  blast: number
  // Ring / slam radius, escape launch (back, up), wall size and life.
  area: number
  launchBack: number
  launchUp: number
  wallWidth: number
  wallLife: number
  // Time between letting go and the move happening (earth lifts its rock first), and the rest after.
  windup: number
  cooldown: number
}

function move(name: string, kind: BendKind, o: Partial<BendMove>): BendMove {
  return {
    name,
    kind,
    damage: 1,
    knock: 3,
    burn: 0,
    slow: 0,
    count: 1,
    spread: 0,
    speed: 20,
    range: 22,
    radius: 0.45,
    gravity: 0,
    ground: false,
    pierce: false,
    blast: 0,
    area: 0,
    launchBack: 0,
    launchUp: 0,
    wallWidth: 0,
    wallLife: 0,
    windup: 0.1,
    cooldown: 1,
    ...o,
  }
}

export const BENDS: Record<ElementId, Record<BendDir, BendMove>> = {
  fire: {
    neutral: move('Fireball', 'projectile', { damage: 1.0, burn: 1.2, speed: 20, radius: 0.45, blast: 1.6, cooldown: 0.9 }),
    forward: move('Fire fan', 'projectile', { damage: 0.5, burn: 0.8, count: 3, spread: 0.18, speed: 22, radius: 0.35, cooldown: 1.1 }),
    back: move('Ring of flame', 'ring', { damage: 0.8, burn: 1.5, knock: 6, area: 3.2, cooldown: 1.6 }),
    air: move('Meteor', 'projectile', { damage: 1.3, burn: 1.2, speed: 18, gravity: 22, radius: 0.5, blast: 2.6, knock: 6, cooldown: 1.2 }),
  },
  water: {
    neutral: move('Water blast', 'projectile', { damage: 0.8, knock: 9, slow: 1.5, speed: 18, radius: 0.6, windup: 0.22, cooldown: 0.8 }),
    forward: move('Water jet', 'projectile', { damage: 0.9, slow: 1.0, speed: 34, range: 28, radius: 0.3, pierce: true, knock: 4, cooldown: 1.1 }),
    back: move('Tidal wave', 'ring', { damage: 0.5, slow: 1.3, knock: 14, area: 4.0, cooldown: 1.6 }),
    air: move('Ice spear', 'projectile', { damage: 1.2, slow: 1.6, speed: 22, gravity: 26, radius: 0.35, blast: 1.4, cooldown: 1.2 }),
  },
  earth: {
    neutral: move('Rock throw', 'projectile', { damage: 1.4, knock: 7, speed: 17, gravity: 5, radius: 0.7, blast: 1.2, windup: 0.35, cooldown: 1.3 }),
    forward: move('Rolling boulder', 'projectile', { damage: 1.1, knock: 10, speed: 12, range: 18, radius: 0.9, ground: true, pierce: true, windup: 0.3, cooldown: 1.5 }),
    back: move('Stone wall', 'wall', { damage: 0, knock: 0, wallWidth: 3, wallLife: 6, windup: 0.2, cooldown: 3 }),
    air: move('Rock drop', 'projectile', { damage: 1.5, knock: 8, speed: 14, gravity: 30, radius: 0.8, blast: 2.0, cooldown: 1.4 }),
  },
  air: {
    neutral: move('Air blast', 'projectile', { damage: 0.5, knock: 18, speed: 26, range: 14, radius: 0.8, cooldown: 0.7 }),
    forward: move('Wind blade', 'projectile', { damage: 0.9, knock: 5, speed: 32, range: 30, radius: 0.35, pierce: true, cooldown: 1.0 }),
    back: move('Escape gust', 'escape', { damage: 0.2, knock: 12, area: 2.5, launchBack: 11, launchUp: 6, cooldown: 1.6 }),
    air: move('Air slam', 'slam', { damage: 0.9, knock: 14, area: 3.0, cooldown: 1.2 }),
  },
}

export const BEND_TUNING = {
  // Holding Strike longer than this starts charging (shorter is a sword tap).
  tapMax: 0.22,
  // Seconds of charging for full power, and the power range.
  chargeFull: 1.0,
  minPower: 0.6,
  maxPower: 1.6,
  // Stick deflection that counts as "holding a direction".
  dirDead: 0.5,
  // Dive speed for the air slam (m/s, downward).
  slamSpeed: 20,
} as const

/** Power for a charge held this long (seconds of charging, after tapMax). */
export function chargePower(charging: number): number {
  const u = Math.min(1, Math.max(0, charging / BEND_TUNING.chargeFull))
  return BEND_TUNING.minPower + (BEND_TUNING.maxPower - BEND_TUNING.minPower) * u
}

/** Which move: in the air wins; otherwise forward / back on the stick (sideways = neutral). */
export function pickDir(forward: number, grounded: boolean): BendDir {
  if (!grounded) return 'air'
  if (forward > BEND_TUNING.dirDead) return 'forward'
  if (forward < -BEND_TUNING.dirDead) return 'back'
  return 'neutral'
}

/** A move with charge applied: stronger, a bit bigger and faster. */
export function charged(m: BendMove, power: number): BendMove {
  const size = 0.8 + 0.3 * power
  return {
    ...m,
    damage: m.damage * power,
    knock: m.knock * power,
    radius: m.radius * size,
    blast: m.blast * size,
    area: m.area * size,
    speed: m.speed * (0.9 + 0.15 * power),
    wallWidth: m.wallWidth * size,
  }
}

// ---- the Strike button: tap vs hold ----
export interface StrikeButton {
  down: boolean
  heldT: number
  charging: boolean
  // One-tick events.
  tapped: boolean
  chargeStarted: boolean
  released: boolean
  // Power when released (valid on the release tick).
  power: number
}

export function makeStrikeButton(): StrikeButton {
  return { down: false, heldT: 0, charging: false, tapped: false, chargeStarted: false, released: false, power: 0 }
}

/**
 * held: is Strike down now. canCharge: false while the bend is cooling down (holding then just taps).
 * The sword hit starts on the press (no added delay); a hold past tapMax also starts a charge.
 */
export function stepStrikeButton(b: StrikeButton, held: boolean, canCharge: boolean, dt: number): void {
  b.tapped = false
  b.chargeStarted = false
  b.released = false
  if (held && !b.down) {
    b.down = true
    b.heldT = 0
    b.charging = false
    b.tapped = true
  } else if (held) {
    b.heldT += dt
    if (!b.charging && canCharge && b.heldT >= BEND_TUNING.tapMax) {
      b.charging = true
      b.chargeStarted = true
    }
  } else if (b.down) {
    b.down = false
    if (b.charging) {
      b.released = true
      b.power = chargePower(b.heldT - BEND_TUNING.tapMax)
    }
    b.charging = false
    b.heldT = 0
  }
}

/** Cancel a charge (dodge, stagger, death) without bending. */
export function cancelCharge(b: StrikeButton): void {
  b.charging = false
}

// ---- projectile flight ----
export interface Shot {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  travelled: number
  gravity: number
  ground: boolean
  range: number
  alive: boolean
  // Hit the ground this tick (for blasts on landing).
  landed: boolean
}

/** Start a shot from (x, y, z) toward yaw (0 = +z), with an optional fan offset. */
export function launchShot(m: BendMove, x: number, y: number, z: number, yaw: number, fan = 0): Shot {
  const a = yaw + fan
  return {
    x,
    y: m.ground ? 0.5 : y,
    z,
    vx: Math.sin(a) * m.speed,
    vy: 0,
    vz: Math.cos(a) * m.speed,
    travelled: 0,
    gravity: m.gravity,
    ground: m.ground,
    range: m.range,
    alive: true,
    landed: false,
  }
}

/** groundAt: terrain height under a point (terrain.ts heightAt in the game; flat 0 by default). */
export function stepShot(s: Shot, dt: number, groundAt: (x: number, z: number) => number = () => 0): void {
  s.landed = false
  if (!s.alive) return
  s.vy -= s.gravity * dt
  s.x += s.vx * dt
  s.z += s.vz * dt
  s.y += s.vy * dt
  s.travelled += Math.hypot(s.vx, s.vz) * dt
  const g = groundAt(s.x, s.z)
  if (s.ground) s.y = g + 0.5
  else if (s.y <= g + 0.05) {
    s.y = g + 0.05
    s.landed = true
    s.alive = false
  }
  if (s.travelled >= s.range) s.alive = false
}

// ---- bots ----
/**
 * Should a bot bend now, and how? dist: to its target. roll01: a deterministic 0..1 roll from the
 * caller (e.g. brain.ts hash01). captain: soldiers bend less often. Returns null for "not now".
 */
export function botBendChoice(dist: number, roll01: number, captain: boolean): { dir: BendDir; power: number } | null {
  const chance = captain ? 0.5 : 0.18
  if (roll01 > chance) return null
  const r = roll01 / chance
  if (dist < 3.2) return { dir: 'back', power: 0.8 + 0.4 * r }
  if (dist > 14 || dist < 5) return null
  return { dir: dist > 10 && r > 0.5 ? 'forward' : 'neutral', power: 0.7 + 0.6 * r }
}
