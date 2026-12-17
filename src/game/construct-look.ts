// How big Earth and Water / Ice constructs stand next to a fighter (Tim 17 Dec: in a one-on-one the things a
// fighter raises should tower over them: two to four fighter heights tall, several fighter widths wide, up in a
// fraction of a second, and then stay on the field as rubble and crystals). Pure: no DOM, no three.js.
//
// One table, one switch. game.ts `start()` calls `setConstructLook(isDuelMode(mode))`, so the Trial and the Duel
// get the big look and every other mode gets the neutral values back (1 for a multiplier, 0 for "no remains"),
// exactly like `move-power.ts` `setPowerBoost`. The pooled shapes are built once in constructors and the menu
// warm-up, long before a match starts, so every reader reads where a shape is PLACED (a cast, a per-frame
// update), never where a pool is built.
//
// Why a table and not one number: the constructs start from very different sizes (the Earth Art's wall needs
// x2.5 to reach 3.5 m, the Fissure's spike x1.25, the tossed boulder and the Geyser nothing), so one multiplier
// cannot land them all at two to four fighter heights.

export type ConstructKind =
  | 'wall' | 'bulwark' | 'guard' | 'slab' | 'spike' | 'ring' | 'rock' | 'crystal' | 'sheet' | 'wave'
  | 'flamewall' | 'flamering' | 'pillar' | 'wheel' | 'fireball' | 'shield'
export type LingerKind = 'marks' | 'wet' | 'stand' | 'scorch' | 'ember' | 'burn'
export type RemainsKind = 'rubble' | 'crystal' | 'pillar' | 'smoulder' | 'devil'

/** A fighter's height (m): the measure every size here is judged against. */
export const FIGHTER = 1.8

export const CONSTRUCT = {
  /** height / width multipliers while the duel look is on; 1 in every other mode */
  wall: { h: 1.75, w: 1.3 }, //    kit Stone Wall 2.0-2.5 m tall, 4.7 m wide  -> 3.6-4.4 m tall, 6.2 m wide
  bulwark: { h: 2.5, w: 1.6 }, //  Earth Art wall 1.4-1.7 m tall, 3.4 m wide  -> 3.5-4.3 m tall, 5.4 m wide
  guard: { h: 1.3, w: 1.2 }, //    guard slabs 1.2-1.5 m -> 1.6-1.9 m: head height, never over it (they stand
  //                               between the player's camera and the foe for as long as block is held)
  slab: { h: 1.6, w: 1.15 }, //    Earth Wave slabs 1.0-1.7 m -> 1.6-2.7 m (the jump over it rises with it)
  spike: { h: 1.25, w: 1.25 }, //  Fissure spike 3.2 m -> 4.0 m; nothing past the Earth Pillar's 4.8 m
  ring: { h: 2.4, w: 1.8 }, //     combo spike ring 0.8-1.5 m -> 2.0-3.5 m; the ground pound's -> 2.7-4.7 m
  rock: { h: 1.3, w: 1.3 }, //     Rock Shot 0.7-1.6 m across -> 0.9-2.05 m; bend rocks 1.4-1.8 m -> 1.8-2.2 m
  crystal: { h: 1.7, w: 1.5 }, //  Ice Prison 1.6-2.6 m tall -> 2.65-4.4 m, 1.7 -> 2.6 m across
  sheet: { h: 1.5, w: 1.5 }, //    Water Wall 2.6 m tall, 4.1 m wide -> 3.9 m tall, 6.1 m wide
  wave: { h: 1.5, w: 1 }, //       tidal crest 1.6 -> 2.4 m, the sweep wave 0.75 -> 1.1 m
  // ---- Fire and Air (Tim 17 Dec, the same treatment) ----
  flamewall: { h: 2.2, w: 1 }, //  kit Fire Wall: a standing curtain GUARD_LOOK.height 1.85 -> 4.1 m (its width is
  //                               the kit wall's, already x1.3 through `wallHalf()`)
  flamering: { h: 2, w: 1 }, //    flame rings 0.7 / 1.25 m tall -> 1.4 / 2.5 m; the reach is the hit, unchanged
  pillar: { h: 2, w: 1 }, //       standing fire where a big fire move lands: 1.8 m x sqrt(blast) -> 3.6 m, at most 5.4 m
  wheel: { h: 1.35, w: 1.35 }, //  Fire Wheel 2.98 -> 4.0 m tall; its hit radius grows the same (`techniques.ts`)
  fireball: { h: 1.25, w: 1.25 }, // Fireball 1.3 -> 1.6 m, Volley 0.84 -> 1.05 m, full fire Shot 2.1 -> 2.6 m (look = hit)
  shield: { h: 2.2, w: 1 }, //     Wind Shield: a whirling wall 1.85 -> 4.1 m tall round the caster (radius is the rule)
  /**
   * What stays on the field. `rubble` / `crystal`: seconds a piece of remains lives (the pools reuse their oldest
   * slot, so a long life simply means "stays until pushed out"). `marks` / `wet` / `stand`: multipliers on
   * today's times (ground cracks and craters, wet ground, how long a spike or slab stands before it goes).
   */
  linger: {
    rubble: 60, crystal: 45, marks: 4, wet: 4, stand: 2.5,
    // fire: scorch x6.5 (full 32.5 s, gone at 52 s); the ember glow x3.2 (3.5 -> 11 s); small ground flames x5 (1.6 -> 8 s)
    scorch: 6.5, ember: 3.2, burn: 5,
    // s: standing fire stays tall this long (then burns low); a burn scar smoulders this long; a dust devil stands
    pillar: 1.4, smoulder: 40, devil: 3.5,
  },
  /** a spike's size is never raised past this (the Earth Pillar's own: 4.8 m) */
  spikeMax: 1.5,
  /** a thrown rock's radius is never raised past this (about 2.2 m across) */
  rockMax: 1.12,
  /** a fireball's radius is never raised past this (2 m across; the full fire Element Shot's 0.95 m -> 1 m) */
  fireballMax: 1,
  /** standing fire is never taller than this (m: three fighters) */
  pillarMax: 5.4,
} as const

let ON = false

/** The duel look on (Trial, Duel) or off (every other mode). Set at each match start. */
export function setConstructLook(on: boolean): void {
  ON = on
}

export function constructOn(): boolean {
  return ON
}

/** Height multiplier for a kind of construct (1 when the look is off). */
export function tall(k: ConstructKind): number {
  return ON ? CONSTRUCT[k].h : 1
}

/** Width (and depth) multiplier for a kind of construct (1 when the look is off). */
export function wide(k: ConstructKind): number {
  return ON ? CONSTRUCT[k].w : 1
}

/** How many times longer marks, wet ground, scorch, embers and standing spikes / slabs last (1 when the look is off). */
export function lingerK(k: LingerKind): number {
  return ON ? CONSTRUCT.linger[k] : 1
}

/** Seconds a piece of remains lives; 0 = no remains at all (the look is off). */
export function remainsLife(k: RemainsKind): number {
  return ON ? CONSTRUCT.linger[k] : 0
}

/** A rock spike's drawn size: grown by the look, never past the Earth Pillar's; one already bigger stays as it is. */
export function spikeSize(size: number): number {
  return Math.max(size, Math.min(CONSTRUCT.spikeMax, size * tall('spike')))
}

/**
 * A thrown rock's radius (the Rock Shot and Jab, the bend rocks). ONE number feeds both the rock that is drawn
 * and the rock that hits, so a bigger rock never passes through a shoulder it looks like it struck.
 */
export function rockRadius(r: number): number {
  return Math.max(r, Math.min(CONSTRUCT.rockMax, r * wide('rock')))
}

/**
 * A fireball's radius (the fire Jab and Element Shot, the Fireball and Meteor bends, the Volley's balls). Like
 * `rockRadius`: ONE number is the ball drawn and the ball that hits.
 */
export function fireballRadius(r: number): number {
  return Math.max(r, Math.min(CONSTRUCT.fireballMax, r * wide('fireball')))
}

/** Standing fire's height (m) where a fire blast of `size` lands (0 with the look off: no standing fire). */
export function pillarHeight(size: number): number {
  if (!ON || !(size > 0)) return 0
  return Math.min(CONSTRUCT.pillarMax, 1.8 * Math.sqrt(size) * tall('pillar'))
}

/** A dust devil where a big air move lands: the Tornado's funnel at this share of its height and width. */
export const DEVIL = { h: 0.6, w: 0.45, most: 1.4 } as const

/** A dust devil's height and width share of the Tornado's for an air blast of `size` (0 with the look off). */
export function devilScale(size: number): { h: number; w: number } {
  if (!ON || !(size > 0)) return { h: 0, w: 0 }
  const k = Math.min(DEVIL.most, Math.sqrt(size))
  return { h: DEVIL.h * k, w: DEVIL.w * k }
}

/**
 * The Earth Art's wall as an obstacle. Off: the one circle it always was (1.4 m). On: the wall is 5.4 m long,
 * and one circle either leaves its ends open or blocks metres of empty air in front of it, so it becomes
 * `circles` circles of `radius` m along the wall, the outer ones `span` m from the middle. Shots and blows
 * measure to that line (`nearOnSpan`), not to the middle.
 */
export const BULWARK = { off: 1.4, radius: 0.95, circles: 3, half: 1.695 }

export function bulwarkCollider(): { span: number; radius: number } {
  if (!ON) return { span: 0, radius: BULWARK.off }
  // the outer circles' rims end where the drawn wall ends
  return { span: Math.max(0, BULWARK.half * CONSTRUCT.bulwark.w - BULWARK.radius), radius: BULWARK.radius }
}

/**
 * The point of a wall's line nearest (x, z). The wall is centred on (cx, cz), turned `yaw` (three.js rotation.y:
 * its length runs along (cos yaw, -sin yaw)) and reaches `span` m each way; span 0 gives the middle.
 */
export function nearOnSpan(cx: number, cz: number, yaw: number, span: number, x: number, z: number, out: { x: number; z: number } = { x: 0, z: 0 }): { x: number; z: number } {
  if (!(span > 0)) {
    out.x = cx
    out.z = cz
    return out
  }
  const ux = Math.cos(yaw)
  const uz = -Math.sin(yaw)
  const along = Math.max(-span, Math.min(span, (x - cx) * ux + (z - cz) * uz))
  out.x = cx + ux * along
  out.z = cz + uz * along
  return out
}

/** The middles of the `n` circles along a wall's line (one, the middle, when span is 0). */
export function spanCircles(cx: number, cz: number, yaw: number, span: number, n: number = BULWARK.circles): { x: number; z: number }[] {
  if (!(span > 0) || n < 2) return [{ x: cx, z: cz }]
  const ux = Math.cos(yaw)
  const uz = -Math.sin(yaw)
  const out: { x: number; z: number }[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1)) * 2 * span - span
    out.push({ x: cx + ux * a, z: cz + uz * a })
  }
  return out
}
