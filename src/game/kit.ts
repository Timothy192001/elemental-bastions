// The move kit (MASTER_PLAN 8.9): two element buttons, each with its own list of moves that Swap (or a
// swipe up / down on the phone button) steps through, plus the ground pound.
//
//   Button 1, Attack:  Element Shot (tap: a quick shot; hold: charge it, more Energy for a bigger hit),
//                      the quick Jab, the signature move (7.1) and the two techniques (8.5).
//   Button 2, Skill:   Bending Wall (block), the control move, the utility move, the Art (6.5).
//
// New moves, three per element, each with its own speed, power and use:
//   Fire   Fire Jab (quick shot, a short stun), Lightning (slow wind-up, a long bolt that stuns hard),
//          Jet Dash (fire jets throw you forward, burning whoever you pass).
//   Water  Water Jab (quick, pushes and slows), Ice Prison (freezes the foe in front in place),
//          Healing Water (heals you over two seconds).
//   Earth  Rock Shot (quick, staggers), Earth Pillar (a column bursts up under the foe and throws them),
//          Stone Armour (half damage for six seconds, a little slower).
//   Air    Air Jab (quick, little damage, big push), Updraft (lifts everyone in front off their feet),
//          Air Scooter (ride a ball of air, much faster for four seconds).
// Bending Wall: Earth a stone wall, Fire a wall of fire (burns who comes through), Water a wall of
// water (pushes back and slows), Air a sphere of wind all round you (weaker, but every side).
// Ground pound: double jump, then Punch: you dive and hit the ground with your fist; each element
// bursts out round you (air gust, earth cracks and boulders, a ring of fire, a splash of water).
//
// Pure: no DOM, no three.js, no randomness.
import type { ElementId } from './elements.ts'
import { rockRadius, wide } from './construct-look.ts'

/** What a button holds. 'sig' / 'tech1' / 'tech2' / 'art' are the older moves. */
export type KitSlot = 'shot' | 'jab' | 'sig' | 'tech1' | 'tech2' | 'wall' | 'control' | 'utility' | 'art'
export type KitButton = 'attack' | 'skill'

export const KIT_LISTS: Record<KitButton, readonly KitSlot[]> = {
  attack: ['shot', 'jab', 'sig', 'tech1', 'tech2'],
  skill: ['wall', 'control', 'utility', 'art'],
}

/** The new moves' names (the older ones keep theirs in signature.ts / techniques.ts / elements.ts). */
export const KIT_NAME: Record<'shot' | 'jab' | 'wall' | 'control' | 'utility', Record<ElementId, string>> = {
  shot: { fire: 'Fire Blast', water: 'Water Blast', earth: 'Rock Blast', air: 'Air Blast' },
  jab: { fire: 'Fire Jab', water: 'Water Jab', earth: 'Rock Shot', air: 'Air Jab' },
  wall: { fire: 'Fire Wall', water: 'Water Wall', earth: 'Stone Wall', air: 'Wind Shield' },
  control: { fire: 'Lightning', water: 'Ice Prison', earth: 'Earth Pillar', air: 'Updraft' },
  utility: { fire: 'Jet Dash', water: 'Healing Water', earth: 'Stone Armour', air: 'Air Scooter' },
}
export const KIT_BUTTON: Record<'shot' | 'jab' | 'wall' | 'control' | 'utility', Record<ElementId, string>> = {
  shot: { fire: 'Blast', water: 'Blast', earth: 'Blast', air: 'Blast' },
  jab: { fire: 'Jab', water: 'Jab', earth: 'Rock', air: 'Jab' },
  wall: { fire: 'Wall', water: 'Wall', earth: 'Wall', air: 'Shield' },
  control: { fire: 'Bolt', water: 'Freeze', earth: 'Pillar', air: 'Lift' },
  utility: { fire: 'Jet', water: 'Heal', earth: 'Armour', air: 'Scooter' },
}

/** One line on what each new move is for (the HUD shows it under the move's name). */
export const KIT_ROLE: Record<'shot' | 'jab' | 'wall' | 'control' | 'utility', string> = {
  shot: 'hold to charge',
  jab: 'quick, stuns',
  wall: 'blocks',
  control: 'stuns',
  utility: 'helps you',
}

export interface JabTune { speed: number; range: number; radius: number; damage: number; stun: number; knock: number; slow: number; burn: number }

export const KIT = {
  // Energy for each move (the Element Shot's comes from `charge`)
  cost: { jab: 10, wall: 30, control: { fire: 50, water: 40, earth: 40, air: 40 } as Record<ElementId, number>, utility: { fire: 30, water: 45, earth: 40, air: 30 } as Record<ElementId, number> },
  // seconds before another kit move can start
  busy: { jab: 0.28, wall: 0.5, control: 0.7, utility: 0.4 },
  // the jab: fast and cheap, a short stun; each element its own trade-off
  jab: {
    fire: { speed: 38, range: 24, radius: 0.32, damage: 14, stun: 0.3, knock: 4, slow: 0, burn: 0.6 },
    water: { speed: 30, range: 22, radius: 0.4, damage: 11, stun: 0.25, knock: 10, slow: 0.7, burn: 0 },
    earth: { speed: 27, range: 20, radius: 0.36, damage: 17, stun: 0.45, knock: 6, slow: 0, burn: 0 },
    air: { speed: 42, range: 24, radius: 0.55, damage: 6, stun: 0.15, knock: 20, slow: 0, burn: 0 },
  } as Record<ElementId, JabTune>,
  jabLead: 0.1,
  // Element Shot: hold to charge; `full` s for the strongest; Energy from `minCost` (a tap) to `maxCost`
  charge: { full: 1.0, max: 1.4, minCost: 10, maxCost: 40, tap: 0.18 },
  // Bending Wall: seconds up, the share of a blow it stops, and whether it covers every side
  wall: {
    life: { fire: 3.5, water: 3.5, earth: 4.5, air: 3 } as Record<ElementId, number>,
    block: { fire: 0.8, water: 0.85, earth: 1, air: 0.7 } as Record<ElementId, number>,
    round: { fire: false, water: false, earth: false, air: true } as Record<ElementId, boolean>,
    // how far in front the wall stands, its half width and half depth (the zone a foe touches); fire burns and
    // water pushes foes who touch it; an Earth wall stops covering a caster more than `leave` m past its end
    ahead: 1.6, half: 2.2, deep: 0.9, leave: 1.5, burnDps: 26, push: 13, airPush: 9, airR: 2.4,
  },
  // the wall's second stage: its button again while it stands sends it off at them. Seconds it must have stood, the
  // share of its Energy that costs, metres a second, how far, and what it does to each foe it runs over
  launch: {
    after: 0.3, cost: 0.4, speed: 15, range: 15,
    damage: { fire: 24, water: 20, earth: 32, air: 15 } as Record<ElementId, number>,
    knock: { fire: 9, water: 16, earth: 14, air: 22 } as Record<ElementId, number>,
    launch: { fire: 0, water: 2, earth: 4, air: 5 } as Record<ElementId, number>,
  },
  lightning: { windup: 0.55, range: 32, cone: 0.93, damage: 55, stun: 1.0 },
  prison: { range: 15, cone: 0.7, damage: 8, stun: 1.8 },
  pillar: { range: 16, cone: 0.72, delay: 0.25, radius: 1.5, damage: 30, launch: 12, stun: 0.9 },
  updraft: { range: 8, cone: 0.25, damage: 10, launch: 10, stun: 1.2 },
  jet: { push: 24, radius: 1.7, damage: 12, burn: 1.5, time: 0.45 },
  heal: { share: 0.3, time: 2 },
  armour: { time: 6, taken: 0.5, speed: 0.85 },
  scooter: { time: 4, speed: 1.7 },
  // the ground pound: dive speed, the least height it needs, the burst's reach and its hit
  pound: {
    // (s) the three-point landing is seen before the next blow
    settle: 0.16,
    dive: 26, minHeight: 0.6, radius: 5.5, damage: 34, edge: 0.35, knock: 16, launch: 6, stun: 0.5,
    // per element: Air pushes hardest, Earth throws highest, Fire burns, Water slows and reaches further
    knockK: { fire: 1, water: 1.1, earth: 0.8, air: 1.7 } as Record<ElementId, number>,
    launchK: { fire: 0.8, water: 0.7, earth: 1.6, air: 1.1 } as Record<ElementId, number>,
    reachK: { fire: 1, water: 1.2, earth: 1, air: 1.15 } as Record<ElementId, number>,
    burn: 2, slow: 1.4,
  },
} as const

/** The next (or previous) entry on a button's list; a slot not on the list starts it over. */
export function nextKit(button: KitButton, slot: KitSlot, back = false): KitSlot {
  const list = KIT_LISTS[button]
  const i = list.indexOf(slot)
  if (i < 0) return list[0]
  const n = list.length
  return list[(i + (back ? n - 1 : 1)) % n]
}

/** Charge level 0..1 after holding `held` seconds (a tap counts as 0). */
export function chargeLevel(held: number): number {
  const c = KIT.charge
  if (!(held > c.tap)) return 0
  return Math.min(1, (held - c.tap) / (c.full - c.tap))
}

/** Energy for an Element Shot at `level`. */
export function chargeCost(level: number): number {
  const c = KIT.charge
  const k = Math.min(1, Math.max(0, level))
  return c.minCost + (c.maxCost - c.minCost) * k
}

/** The highest charge level `energy` can pay for (the shot still goes, weaker, when Energy is short). */
export function affordLevel(level: number, energy: number): number {
  const c = KIT.charge
  if (energy >= chargeCost(level)) return level
  return Math.max(0, Math.min(level, (energy - c.minCost) / (c.maxCost - c.minCost)))
}

/** Energy for a kit move (not the shot). */
export function kitCost(slot: 'jab' | 'wall' | 'control' | 'utility', el: ElementId): number {
  if (slot === 'jab') return KIT.cost.jab
  if (slot === 'wall') return KIT.cost.wall
  if (slot === 'control') return KIT.cost.control[el]
  return KIT.cost.utility[el]
}

/**
 * Does a raised Bending Wall stop a blow? The wall faces (fx, fz); the blow comes from (dx, dz) off the
 * caster. A round wall (Air) covers every side, a straight one the front half.
 */
export function wallCovers(el: ElementId, fx: number, fz: number, dx: number, dz: number): boolean {
  if (KIT.wall.round[el]) return true
  const d = Math.hypot(dx, dz)
  if (d < 1e-6) return true
  return (fx * dx + fz * dz) / d > 0
}

// The straight Bending Wall acts as wide as it is drawn. In a one-on-one the wall is drawn x1.3 wider and deeper
// (construct-look.ts `wide('wall')`), so the zone a foe touches, how far the caster may step from an Earth wall
// before it stops covering them, and how far in front it stands (a deeper wall must not rise through the
// caster's own feet) all grow by the same number. Every other mode reads the plain `KIT.wall` numbers.

/** Half the wall's width (m): the touch zone along it, and the fire wall's spread of flames. */
export function wallHalf(): number {
  return KIT.wall.half * wide('wall')
}

/** Half the wall's depth (m): the touch zone across it. */
export function wallDeep(): number {
  return KIT.wall.deep * wide('wall')
}

/** How far in front of the caster the wall stands (m). */
export function wallAhead(): number {
  return KIT.wall.ahead * wide('wall')
}

/** An Earth wall stays where it rose: it covers its caster only within this distance of its middle (m). */
export function wallCoverDist(): number {
  return wallHalf() + KIT.wall.leave
}

/** Is a foe at (dx, dz) from the wall's middle, the wall facing (fx, fz), touching it? `r` = the foe's radius. */
export function wallTouches(dx: number, dz: number, fx: number, fz: number, r: number): boolean {
  const along = Math.abs(dx * fz - dz * fx)
  const across = Math.abs(dx * fx + dz * fz)
  return along <= wallHalf() + r && across <= wallDeep() + r
}

/**
 * A jab's or Element Shot's radius at charge `power` (0 = the jab). The same number draws the shot and finds its
 * hits. Earth's rock is bigger in a one-on-one (construct-look.ts `rockRadius`): look and hit grow together.
 */
export function jabRadius(el: ElementId, power: number): number {
  const r = KIT.jab[el].radius * (1 + power * 1.3)
  return el === 'earth' ? rockRadius(r) : r
}

/** What gets through a wall: the share of damage left. */
export function wallLeft(el: ElementId): number {
  return 1 - KIT.wall.block[el]
}

/** The pound's damage `d` m from where it lands, or 0 outside its reach. */
export function poundDamage(el: ElementId, d: number): number {
  const p = KIT.pound
  const r = p.radius * p.reachK[el]
  if (d > r) return 0
  return p.damage * (1 - (1 - p.edge) * (d / r))
}

/** Can a pound start: in the air after the double jump (any air jump used), high enough off the ground. */
export function canPound(grounded: boolean, doubleJumped: boolean, height: number): boolean {
  return !grounded && doubleJumped && height >= KIT.pound.minHeight
}

/** Is (dx, dz) within the `cone` (cosine) of the facing (fx, fz) and `range` m? */
export function inCone(fx: number, fz: number, dx: number, dz: number, range: number, cone: number): boolean {
  const d = Math.hypot(dx, dz)
  if (d > range) return false
  if (d < 0.5) return true
  return (fx * dx + fz * dz) / d >= cone
}

/** The nearest foe in a cone (index, -1 when none), like techniques.ts aimAt but by cone and range. */
export function pickInCone(fx: number, fz: number, foes: readonly { dx: number; dz: number }[], range: number, cone: number): number {
  let best = -1
  let bd = Infinity
  for (let i = 0; i < foes.length; i++) {
    const o = foes[i]
    if (!inCone(fx, fz, o.dx, o.dz, range, cone)) continue
    const d = Math.hypot(o.dx, o.dz)
    if (d < bd) {
      bd = d
      best = i
    }
  }
  return best
}

// ---------------- bots (8.9 follow-up) ----------------

/** The skill-button moves a bot can use. Bots keep their own bends and techniques for attacks. */
export type BotKitMove = 'wall' | 'control' | 'utility'

/** When bots reach for the skill button. Tuning only: damage stays the kit's. */
export const BOT_KIT = {
  /** distance band (m) for each element's control move: Lightning far, Updraft close */
  control: { fire: [9, 26], water: [3, 12], earth: [4, 14], air: [1, 7] } as Record<ElementId, readonly [number, number]>,
  /** a wall when a foe is this close and the bot's health share is under `wallHp` */
  wallNear: 10,
  wallHp: 0.75,
  /** Healing Water under this health share */
  heal: 0.5,
  /** Stone Armour when a foe is this close and health is under this share */
  armourNear: 8,
  armourHp: 0.85,
  /** Jet Dash / Air Scooter to close in on a foe this far away */
  chase: [12, 26] as readonly [number, number],
  /** seconds between skill moves (before the enemy skill's pace), captains / soldiers */
  every: { captain: 8, soldier: 18 },
  first: [4, 12] as readonly [number, number],
  /** a bot's stun or freeze on the player lasts this share (Ice Prison 1.8 s → 1.1 s) */
  onPlayer: 0.6,
  /** most bot walls, prisons and buffs at once across the field */
  live: 8,
} as const

/**
 * The skill move a bot uses, or null: heal when low (water), armour up with a foe close (earth), a wall when
 * hurt with a foe close (most of the time), the control move when the foe sits in its band, else Jet Dash /
 * Scooter to close a long gap (half the time).
 */
export function botKit(el: ElementId, dist: number, hpShare: number, roll: number): BotKitMove | null {
  if (el === 'water' && hpShare < BOT_KIT.heal) return 'utility'
  if (el === 'earth' && dist < BOT_KIT.armourNear && hpShare < BOT_KIT.armourHp) return 'utility'
  if (dist < BOT_KIT.wallNear && hpShare < BOT_KIT.wallHp && roll < 0.6) return 'wall'
  const [lo, hi] = BOT_KIT.control[el]
  if (dist >= lo && dist <= hi) return 'control'
  if ((el === 'fire' || el === 'air') && dist >= BOT_KIT.chase[0] && dist <= BOT_KIT.chase[1] && roll < 0.5) return 'utility'
  return null
}

/** A bot's next wait between skill moves: `pace` scales it (1 at Samurai), ±25%. */
export function botKitWait(captain: boolean, pace: number, roll: number): number {
  return (captain ? BOT_KIT.every.captain : BOT_KIT.every.soldier) * pace * (0.75 + roll * 0.5)
}
