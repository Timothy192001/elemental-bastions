// Trial cinematics (Tim 17 Dec: "make the trial mode fights look even more cinematic"). Pure, no Three.js.
//
// Trial only (the Duel keeps its own look). Four layers:
//  - moments: a parry, a stagger, a knockdown, a heavy clean hit or the blow that ends a round is held
//    for a beat: the world slows, the camera eases in on the two fighters and narrows its lens, black
//    bars close in, the frame darkens at its edges. A cool-down keeps it rare, so it never feels spammy;
//    the round-ending blow always plays.
//  - the round intro: before each "Hajime!" the camera circles the two fighters, side on, low, under
//    the bars, with each fighter's name on screen, then settles behind the player's shoulder.
//  - the fight framing: locked on, the camera holds both fighters a touch more side on (a two-shot).
//  - the grade: a touch more contrast and vignette than the map's own, and a fine film grain.
// Reduce Motion: no slow motion below 0.7x, no orbit, no punch-in; the bars and the grade stay.

export type CineKind = 'parry' | 'stagger' | 'down' | 'heavy' | 'ko'

export interface MomentLook {
  /** world time scale at the moment's deepest */
  slow: number
  /** real seconds the moment lasts */
  time: number
  /** 0..1: how far the camera swings to the side-on close two-shot (`momentShot`) */
  punch: number
  /** degrees the lens narrows at the deepest */
  fov: number
  /** higher wins when two land on one frame */
  prio: number
}

export const TRIAL_CINE = {
  moments: {
    parry: { slow: 0.3, time: 0.6, punch: 0.55, fov: 5, prio: 2 },
    stagger: { slow: 0.4, time: 0.55, punch: 0.45, fov: 4, prio: 1 },
    heavy: { slow: 0.45, time: 0.45, punch: 0.35, fov: 3, prio: 0 },
    down: { slow: 0.28, time: 0.9, punch: 0.7, fov: 6, prio: 3 },
    ko: { slow: 0.18, time: 1.6, punch: 0.9, fov: 8, prio: 4 },
  } satisfies Record<CineKind, MomentLook>,
  /** real seconds after a moment before another may play (the round-ending blow ignores it) */
  gap: 3.2,
  /** a clean hit at least this heavy (`hurt.ts` hitWeight; 0.38 = about 16% of a captain's health, a combo's last blow) is a 'heavy' moment */
  heavyWeight: 0.38,
  /** share of the moment spent easing in, and easing out at the end */
  easeIn: 0.2,
  easeOut: 0.4,
  /** Reduce Motion: never slower than this, and no camera moves */
  calmSlow: 0.7,
  bars: {
    /** each bar's height as a share of the screen at full */
    height: 0.105,
    /** in the fight, between moments */
    fight: 0,
    /** during a moment, the round intro and the round's end */
    cine: 1,
    /** how fast the bars move (per second, exponential) */
    ease: 7,
  },
  intro: {
    /** metres from the middle of the two fighters: at least `radius`, else `spread` of their distance apart plus `pad` */
    radius: 4.6,
    spread: 0.75,
    pad: 1.5,
    /** camera height above the ground, and where it looks */
    height: 1.6,
    look: 1.15,
    /** the arc (radians) swept round the pair, from side on toward the player's back */
    arc: 0.75,
    /** share of the intro spent settling behind the player at the end */
    settle: 0.3,
  },
  /** names on screen in the round intro, after each Trial captain's face */
  names: { fire: 'Hale', water: 'Lin', earth: 'Okafor', air: 'Byrne' } as Record<string, string>,
  grade: {
    /** added to the map's vignette and multiplied into its contrast, always in Trial */
    vignette: 0.1,
    contrast: 1.05,
    saturation: 0.95,
    /** more at a moment's deepest */
    momentVignette: 0.22,
    momentContrast: 1.06,
    momentSaturation: 0.85,
    /** film grain strength (0 = none) */
    grain: 0.035,
  },
  /** the moment's two-shot: side on to the pair, this far from their middle (at least `near`), this high, looking at chest height */
  shot: { near: 3.4, spread: 0.6, pad: 1.6, height: 1.45, look: 1.2 },
  /** locked on, the camera swings this share further toward a side-on two-shot */
  twoShot: 0.18,
}

export interface MomentEvents {
  parry: boolean
  stagger: boolean
  down: boolean
  /** the weight of the heaviest clean hit this frame (0 = none) */
  weight: number
  ko: boolean
}

/** The moment to play for this frame's events, or null (cool-down `gap` from the last, `ko` always). */
export function pickMoment(ev: MomentEvents, now: number, lastAt: number): CineKind | null {
  if (ev.ko) return 'ko'
  if (now - lastAt < TRIAL_CINE.gap) return null
  const kinds: CineKind[] = []
  if (ev.down) kinds.push('down')
  if (ev.parry) kinds.push('parry')
  if (ev.stagger) kinds.push('stagger')
  if (ev.weight >= TRIAL_CINE.heavyWeight) kinds.push('heavy')
  if (!kinds.length) return null
  return kinds.reduce((a, b) => (TRIAL_CINE.moments[b].prio > TRIAL_CINE.moments[a].prio ? b : a))
}

const smooth = (x: number): number => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

/** 0..1: how deep into a moment `t` real seconds in is (eases in fast, holds, eases out); 0 when over. */
export function momentDepth(kind: CineKind, t: number): number {
  const m = TRIAL_CINE.moments[kind]
  if (t < 0 || t >= m.time) return 0
  const u = t / m.time
  const inK = smooth(u / TRIAL_CINE.easeIn)
  const outK = smooth((1 - u) / TRIAL_CINE.easeOut)
  return Math.min(inK, outK)
}

/** The world's time scale `t` s into a moment: 1 outside, `slow` at the deepest, never below `calmSlow` with Reduce Motion. */
export function momentScale(kind: CineKind, t: number, reduceMotion: boolean): number {
  const k = momentDepth(kind, t)
  const slow = reduceMotion ? Math.max(TRIAL_CINE.calmSlow, TRIAL_CINE.moments[kind].slow) : TRIAL_CINE.moments[kind].slow
  return 1 + (slow - 1) * k
}

/** The camera's ease-in (0..1) and lens narrowing (degrees) `t` s into a moment; none with Reduce Motion. */
export function momentCamera(kind: CineKind, t: number, reduceMotion: boolean): { punch: number; fov: number } {
  if (reduceMotion) return { punch: 0, fov: 0 }
  const k = momentDepth(kind, t)
  const m = TRIAL_CINE.moments[kind]
  return { punch: m.punch * k, fov: m.fov * k }
}

/** The bars' target: up for a moment, the round intro and the round's end; down in the fight. */
export function barsTarget(duelPhase: 'intro' | 'fight' | 'outro' | 'done', inMoment: boolean): number {
  const b = TRIAL_CINE.bars
  return inMoment || duelPhase !== 'fight' ? b.cine : b.fight
}

/** Ease the bars toward their target over `dt` real seconds. */
export function stepBars(cur: number, target: number, dt: number): number {
  const k = 1 - Math.exp(-TRIAL_CINE.bars.ease * Math.max(0, dt))
  const v = cur + (target - cur) * k
  return Math.abs(v - target) < 0.002 ? target : v
}

export interface Shot {
  x: number
  y: number
  z: number
  lx: number
  ly: number
  lz: number
}

/**
 * The round intro's camera, `u` (0..1) of the way through: a low arc round the pair's middle, from the
 * foe's side round to side on, looking at the middle. `ground` is the ground height there. `blend` (0..1)
 * is how far to hand over to the usual camera (the last `settle` share).
 */
export function introShot(u: number, px: number, pz: number, fx: number, fz: number, ground: number): { shot: Shot; blend: number } {
  const I = TRIAL_CINE.intro
  const mx = (px + fx) / 2
  const mz = (pz + fz) / 2
  // the line between them, and its side
  const ax = Math.atan2(fx - px, fz - pz)
  // the side that puts the player on the left of the picture and the foe on the right (as the names read)
  const side = ax - Math.PI / 2
  // start a little past side on toward the foe's back, sweep round toward the player's back (where the
  // shoulder camera takes over), far enough out to frame both
  const a = side + I.arc / 2 - I.arc * smooth(u)
  const r = introRadius(Math.hypot(fx - px, fz - pz))
  const shot: Shot = {
    x: mx + Math.sin(a) * r,
    y: ground + I.height,
    z: mz + Math.cos(a) * r,
    lx: mx,
    ly: ground + I.look,
    lz: mz,
  }
  const blend = smooth((u - (1 - I.settle)) / I.settle)
  return { shot, blend }
}

/**
 * The moment's camera: side on to the line between the fighters, on the side the camera (`cx`, `cz`) already
 * is, close enough to fill the frame with both, looking at their middle at chest height.
 */
export function momentShot(px: number, pz: number, fx: number, fz: number, cx: number, cz: number, ground: number): Shot {
  const S = TRIAL_CINE.shot
  const mx = (px + fx) / 2
  const mz = (pz + fz) / 2
  const dx = fx - px
  const dz = fz - pz
  const sep = Math.hypot(dx, dz)
  // the line's normal (a quarter turn), flipped to the camera's side
  let nx = sep > 1e-6 ? -dz / sep : 1
  let nz = sep > 1e-6 ? dx / sep : 0
  if ((cx - mx) * nx + (cz - mz) * nz < 0) {
    nx = -nx
    nz = -nz
  }
  const r = Math.max(S.near, sep * S.spread + S.pad)
  return { x: mx + nx * r, y: ground + S.height, z: mz + nz * r, lx: mx, ly: ground + S.look, lz: mz }
}

/** The intro camera's distance from the pair's middle for fighters `sep` metres apart. */
export function introRadius(sep: number): number {
  const I = TRIAL_CINE.intro
  return Math.max(I.radius, sep * I.spread + I.pad)
}

/**
 * The Trial's layer on top of the map's grade (`depth` = a moment's depth, 0..1): `vignette` is added,
 * `contrast` and `saturation` multiply the map's, `grain` is the film grain (`post.ts` `setCine`).
 */
export function trialGrade(depth: number): { vignette: number; contrast: number; saturation: number; grain: number } {
  const G = TRIAL_CINE.grade
  const k = Math.min(1, Math.max(0, depth))
  return {
    vignette: G.vignette + G.momentVignette * k,
    contrast: G.contrast * (1 + (G.momentContrast - 1) * k),
    saturation: G.saturation * (1 + (G.momentSaturation - 1) * k),
    grain: G.grain,
  }
}

/** No layer: what every other mode gets. */
export const NO_CINE_GRADE = { vignette: 0, contrast: 1, saturation: 1, grain: 0 }

/**
 * The lock-on camera's aim for the two-shot: the yaw toward the foe turned `share` of the way to side on,
 * on whichever side of the line the camera already is (a fixed point: feeding the result back keeps it).
 */
export function twoShotYaw(camYaw: number, toFoeYaw: number, share = TRIAL_CINE.twoShot): number {
  const d = Math.atan2(Math.sin(camYaw - toFoeYaw), Math.cos(camYaw - toFoeYaw))
  return toFoeYaw + (d >= 0 ? 1 : -1) * share * (Math.PI / 2)
}
