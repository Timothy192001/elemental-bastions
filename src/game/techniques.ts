// Element techniques (MASTER_PLAN 8.5): two more element moves per element on the Swap cycle, after
// the Art and the signature move (7.1). Swap (R / phone Swap / controller LB) goes Art → signature →
// technique 1 → technique 2 → Art; the Art button (E / right mouse) uses whichever is showing. They
// share the signature moves' Energy bar.
//   Fire   Fire Wheel:   an axe kick; a standing wheel of fire rolls along the ground, burning all it runs
//                        through.
//          Fire Volley:  five quick punches, a fireball off every fist, each bending a little toward the
//                        foe in front.
//   Water  Ice Daggers:  a wide sweep of both arms flings a fan of seven ice daggers that slow.
//          Geyser:       the ground bubbles under the foe in front, then a column of water blasts them
//                        into the air.
//   Earth  Boulder Toss: a boulder torn out of the ground, raised to the chest and heaved; it bursts
//                        where it lands.
//          Earth Wave:   both fists into the ground; a rolling wave of rock runs out ahead and throws down
//                        everyone it passes under.
//   Air    Wind Blade:   a flat knife-hand slash sends a thin, fast crescent of air that cuts through a
//                        line of foes.
//          Air Cannon:   a ball of air cupped at the hip, drawn in and thrust out; it bursts in a blast
//                        that throws everyone round it away.
// Each has its own hand-posed karate clip (tools/rigging/kata.py) that lands when the move fires.
// Pure: no DOM, no three.js, no randomness. technique-visuals.ts draws them; techniques-run.ts runs them.
import type { ElementId } from './elements.ts'
import { tall, wide } from './construct-look.ts'

export type TechId = 'wheel' | 'volley' | 'daggers' | 'geyser' | 'boulder' | 'quake' | 'blade' | 'cannon'

/** The Swap cycle: the Art, the signature move, then the element's two techniques. */
export type MoveSlot = 'art' | 'sig' | 'tech1' | 'tech2'
export const SLOT_ORDER: readonly MoveSlot[] = ['art', 'sig', 'tech1', 'tech2']

export const TECHS: Record<ElementId, readonly [TechId, TechId]> = {
  fire: ['wheel', 'volley'],
  water: ['daggers', 'geyser'],
  earth: ['boulder', 'quake'],
  air: ['blade', 'cannon'],
}

export const TECH = {
  name: {
    wheel: 'Fire Wheel', volley: 'Fire Volley', daggers: 'Ice Daggers', geyser: 'Geyser',
    boulder: 'Boulder Toss', quake: 'Earth Wave', blade: 'Wind Blade', cannon: 'Air Cannon',
  } as Record<TechId, string>,
  button: {
    wheel: 'Wheel', volley: 'Volley', daggers: 'Daggers', geyser: 'Geyser',
    boulder: 'Boulder', quake: 'Wave', blade: 'Blade', cannon: 'Cannon',
  } as Record<TechId, string>,
  // The karate clip each move plays, and the seconds into it where the move goes off (the clip plays
  // at its own speed, so `lead` is also the wind-up).
  clip: {
    wheel: 'Kata_AxeKick', volley: 'Kata_Barrage', daggers: 'Kata_Sweep', geyser: 'Kata_Rise',
    boulder: 'Kata_LiftThrow', quake: 'Kata_GroundWave', blade: 'Kata_Chop', cannon: 'Kata_Cannon',
  } as Record<TechId, string>,
  lead: { wheel: 0.34, volley: 0.1, daggers: 0.24, geyser: 0.44, boulder: 0.62, quake: 0.3, blade: 0.2, cannon: 0.4 } as Record<TechId, number>,
  // How long the caster is busy (can not start another technique), seconds from the start.
  busy: { wheel: 0.6, volley: 0.66, daggers: 0.5, geyser: 0.7, boulder: 0.85, quake: 0.6, blade: 0.4, cannon: 0.6 } as Record<TechId, number>,
  cost: { wheel: 35, volley: 30, daggers: 30, geyser: 45, boulder: 45, quake: 40, blade: 25, cannon: 40 } as Record<TechId, number>,

  // Fire Wheel: rolls at `speed` m/s for `range` m on the ground; a wheel `radius` m tall-half; burns
  // everyone within `hit` m of its path once for `damage`, a `burn` and a `knock` along its way.
  wheel: { speed: 13, range: 17, radius: 1.15, hit: 1.25, damage: 30, burn: 2.6, knock: 9, flames: 26 },
  // Fire Volley: `shots` fireballs `every` s apart (one per punch); `speed` m/s, `range` m; each turns
  // at most `turn` rad/s toward the foe it was aimed at; a `hit` m ball; `damage` each and a small
  // `splash` round where it bursts.
  volley: { shots: 5, every: 0.1, speed: 27, range: 22, turn: 2.2, hit: 0.55, damage: 11, splash: 1.4, burn: 1.2 },
  // Ice Daggers: `count` daggers over a `fan` radian spread, `speed` m/s, `range` m, falling `gravity`
  // m/s² (a little arc); `damage` each, `slow` s; a `hit` m dagger.
  daggers: { count: 7, fan: 0.75, speed: 32, range: 24, gravity: 3, hit: 0.5, damage: 10, slow: 1.5 },
  // Geyser: on the foe nearest the aim within `range` m and the `seek` cone (or `range`·0.6 ahead); the
  // ground bubbles for `warn` s (the foe can step out), then the column rises in `rise` s, stands
  // `hold` s and falls in `fall` s. Everyone within `radius` m when it bursts: `damage`, thrown up at
  // `launch` m/s. `height` m tall.
  geyser: { range: 17, seek: 0.55, warn: 0.5, rise: 0.16, hold: 0.85, fall: 0.55, radius: 2.1, height: 7.5, damage: 34, launch: 11 },
  // Boulder Toss: the rock rises from the ground in front from `liftAt` s after the cast to `lead`,
  // then flies at `speed` m/s (horizontal) toward the aim, up to `range` m, under `gravity`; `size` m
  // radius. Where it lands (or what it strikes): `damage` to everyone within `blast` m (less at the
  // edge), a `knock`.
  boulder: { liftAt: 0.16, speed: 19, range: 22, gravity: 16, size: 0.85, blast: 3.2, damage: 46, knock: 16 },
  // Earth Wave: the front runs out `range` m at `speed` m/s; a `width` m half-wide band; everyone it
  // passes under takes `damage`, is thrown up at `launch` m/s and pushed on with `knock`. Slabs of rock
  // `every` m, `height` m tall at the crest; a slab lives `life` s. A foe whose feet are more than `clear` m
  // off the ground is jumped clear of it; where the slabs stand taller (a one-on-one, construct-look.ts) the
  // clearance rises with them, but never past `clearMax` (a double jump tops out near 2.2 m: move-feel.ts).
  quake: { speed: 12, range: 18, width: 2.3, damage: 26, launch: 6.5, knock: 10, every: 0.8, height: 1.3, life: 0.75, clear: 1.2, clearMax: 1.7 },
  // Wind Blade: flies `speed` m/s for `range` m; `width` m half-wide (a crescent), cuts everyone it
  // passes once for `damage` and a `knock`.
  blade: { speed: 34, range: 28, width: 1.7, damage: 28, knock: 7 },
  // Air Cannon: a `hit` m ball at `speed` m/s for `range` m; bursts on the first foe or at the end:
  // `damage` and `knock` to everyone within `blast` m (less at the edge), and a little `launch`.
  cannon: { speed: 23, range: 21, hit: 0.9, blast: 4.6, damage: 30, knock: 24, launch: 4 },
} as const

/** Swap: Art → signature → technique 1 → technique 2 → Art. */
export function nextMoveSlot(slot: MoveSlot): MoveSlot {
  const i = SLOT_ORDER.indexOf(slot)
  return SLOT_ORDER[(i + 1) % SLOT_ORDER.length]
}

/** The move before this one on the Swap cycle (simple phone controls: swipe down on the element button). */
export function prevMoveSlot(slot: MoveSlot): MoveSlot {
  const i = SLOT_ORDER.indexOf(slot)
  return SLOT_ORDER[(i + SLOT_ORDER.length - 1) % SLOT_ORDER.length]
}

/** Which technique a slot holds for an element (null for the Art and the signature move). */
export function techFor(element: ElementId, slot: string): TechId | null {
  if (slot === 'tech1') return TECHS[element][0]
  if (slot === 'tech2') return TECHS[element][1]
  return null
}

/**
 * The foe to aim at: the nearest one within `range` m whose direction is within the `minDot` cone of
 * the facing (fx, fz). Index -1 when none.
 */
export function aimAt(fx: number, fz: number, foes: readonly { dx: number; dz: number }[], range: number, minDot: number): number {
  let best = -1
  let bd = Infinity
  for (let i = 0; i < foes.length; i++) {
    const o = foes[i]
    const d = Math.hypot(o.dx, o.dz)
    if (d < 0.5 || d > range) continue
    if ((o.dx * fx + o.dz * fz) / d < minDot) continue
    if (d < bd) {
      bd = d
      best = i
    }
  }
  return best
}

/** The yaw of each of `n` shots fanned evenly over `fan` radians round `yaw`. */
export function fanYaws(yaw: number, n: number, fan: number): number[] {
  if (n <= 1) return [yaw]
  const out: number[] = []
  for (let i = 0; i < n; i++) out.push(yaw - fan / 2 + (fan * i) / (n - 1))
  return out
}

/**
 * Whether a circle (cx, cz, r) touches the segment a→b: a fast shot's step between two frames, so a
 * thin foe is not skipped.
 */
export function sweptHit(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, r: number): boolean {
  const ex = bx - ax
  const ez = bz - az
  const l2 = ex * ex + ez * ez
  let t = l2 > 0 ? ((cx - ax) * ex + (cz - az) * ez) / l2 : 0
  t = Math.max(0, Math.min(1, t))
  const px = ax + ex * t - cx
  const pz = az + ez * t - cz
  return px * px + pz * pz <= r * r
}

/**
 * Whether a point (dx, dz from the line's start) is inside a band `half` m wide either side of a line
 * facing (fx, fz), between `from` and `to` m along it: the Wind Blade's crescent and the Earth Wave's
 * front sweeping forward a step.
 */
export function inBand(dx: number, dz: number, fx: number, fz: number, from: number, to: number, half: number): boolean {
  const along = dx * fx + dz * fz
  if (along < from || along > to) return false
  const side = Math.abs(dx * fz - dz * fx)
  return side <= half
}

/** A blast's share at `d` m from the middle of a `blast` m burst: full in the middle half, 0.4 at the edge. */
export function blastShare(d: number, blast: number): number {
  if (d > blast) return 0
  const u = d / blast
  return u <= 0.5 ? 1 : 1 - (u - 0.5) * 1.2
}

/**
 * The boulder's upward speed so that, thrown at `speed` m/s across, it comes down `dist` m away at a
 * spot `dy` m higher (negative: lower) under `gravity`.
 */
export function lobUp(dist: number, dy: number, speed: number, gravity: number): number {
  const t = Math.max(0.05, dist / speed)
  return (dy + 0.5 * gravity * t * t) / t
}

/** The geyser column's height (0..1 of full) `t` s after the bubbling starts; -1 once it is gone. */
export function geyserLevel(t: number): number {
  const g = TECH.geyser
  if (t < g.warn) return 0
  const u = t - g.warn
  if (u < g.rise) {
    const k = u / g.rise
    return 1 - (1 - k) * (1 - k)
  }
  if (u < g.rise + g.hold) return 1 + Math.sin((u - g.rise) * 14) * 0.04
  const f = (u - g.rise - g.hold) / g.fall
  if (f >= 1) return -1
  return 1 - f * f
}

/** An Earth Wave slab's height (0..1 of the crest) `t` s after it bursts up; 0 once it has sunk. */
export function slabRise(t: number, life: number = TECH.quake.life): number {
  if (t <= 0 || t >= life) return 0
  const up = 0.12
  if (t < up) return Math.sin((t / up) * Math.PI * 0.5)
  // a longer stand (a one-on-one) holds full height and sinks over the usual sink time at the end
  const from = slabSinkAt(life)
  if (t < from) return 1
  return Math.cos(((t - from) / (life - from)) * Math.PI * 0.5)
}

/** When an Earth Wave slab living `life` s starts to sink (at once after rising, with the usual life). */
export function slabSinkAt(life: number = TECH.quake.life): number {
  const up = 0.12
  return Math.max(up, life - (TECH.quake.life - up))
}

/**
 * How high off the ground (m) a foe's feet must be for the Earth Wave to pass under them. 1.2 m (a plain jump)
 * with the usual slabs; where they stand x1.6 taller it takes a double jump (1.7 m).
 */
export function quakeClear(): number {
  const q = TECH.quake
  return Math.max(q.clear, Math.min(q.clearMax, q.clear * tall('slab')))
}

/**
 * The Fire Wheel's size where it rolls: its drawn radius (the wheel's middle stands this high) and its hit
 * radius. A one-on-one grows both by the same `wide('wheel')` (construct-look.ts), so a 4 m wheel never rolls
 * visibly through a shoulder it does not hit. Both fighters' wheels; every other mode keeps 1.15 / 1.25 m.
 */
export function wheelSize(): { readonly radius: number; readonly hit: number } {
  const k = wide('wheel')
  // one shared answer, written in place: it is read every frame for every live wheel (no garbage per frame)
  WHEEL_SIZE.radius = TECH.wheel.radius * k
  WHEEL_SIZE.hit = TECH.wheel.hit * k
  return WHEEL_SIZE
}
const WHEEL_SIZE = { radius: 0, hit: 0 }

/** The wheel's spin (radians) after rolling `went` m: rolls without sliding (on the wheel's drawn radius). */
export function wheelSpin(went: number): number {
  return went / (TECH.wheel.radius * wide('wheel'))
}

/** A Fire Volley ball's drawn scale (on its 0.42 m sphere) and hit radius: ONE number grows both (construct-look.ts). */
export function volleyBall(): { readonly scale: number; readonly hit: number } {
  const k = wide('fireball')
  // one shared answer, written in place (read every frame for every live ball)
  VOLLEY_BALL.scale = k
  VOLLEY_BALL.hit = TECH.volley.hit * k
  return VOLLEY_BALL
}
const VOLLEY_BALL = { scale: 1, hit: 0 }

// ---------------- bots (MASTER_PLAN 8.5) ----------------

/**
 * Bots use the techniques too, on their own cooldown (no Energy bar). `range`: the distance to the
 * target each move suits, [near, far] m. `every`: seconds between a bot's techniques at the middle
 * skill (Samurai), for a captain and for a soldier; the enemy skill scales it (`pace`). `first`: a new
 * fighter waits a random `first` s before its first one, so a fresh wave does not fire all at once.
 * `live`: at most this many technique shots, waves and geysers out at once from every bot together (the
 * player's own always go off), so a 25-a-side battle stays light.
 */
export const BOT_TECH = {
  range: {
    wheel: [3, 14], volley: [4, 18], daggers: [3, 15], geyser: [4, 15],
    boulder: [5, 18], quake: [2, 13], blade: [4, 20], cannon: [3, 15],
  } as Record<TechId, readonly [number, number]>,
  every: { captain: 7, soldier: 15 },
  first: [2, 8] as readonly [number, number],
  live: 10,
} as const

/** A bot's next wait between techniques: `pace` scales it (1 at Samurai, more = slower), ±25%. */
export function botTechWait(captain: boolean, pace: number, roll: number): number {
  const base = captain ? BOT_TECH.every.captain : BOT_TECH.every.soldier
  return base * pace * (0.75 + roll * 0.5)
}

/**
 * Which of its element's two techniques a bot uses on a target `dist` m away: one whose range fits
 * (if both fit, `roll` < 0.5 picks the first), else null.
 */
export function botTechnique(element: ElementId, dist: number, roll: number): TechId | null {
  const [a, b] = TECHS[element]
  const fits = (id: TechId): boolean => dist >= BOT_TECH.range[id][0] && dist <= BOT_TECH.range[id][1]
  const fa = fits(a)
  const fb = fits(b)
  if (fa && fb) return roll < 0.5 ? a : b
  if (fa) return a
  if (fb) return b
  return null
}
