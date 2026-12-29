// Pure: every number of the cloth's second motion, and the small spring it is made of. No three.js, no DOM.
//
// The robe's own solver (`RobeMotion`) already lets coat, hem, sash, hood and hair hang and trail. What it has no idea of
// is *why* a body moves: the stride under the coat, the stop that swings it past the body and back, the turn that flings
// it out, a cast that throws the cloth open. That is what this layer adds, as small turns on top of everything else.

export type ElementName = 'fire' | 'water' | 'earth' | 'air'

/** What a loose bone carries. */
export type PieceKind = 'skirt' | 'hem' | 'sash' | 'hair' | 'hood' | 'sleeve'

export interface PieceTune {
  /** rad per m/s of forward speed the piece trails back */
  drag: number
  /** rad per m/s² the body's sideways acceleration (turns) flings it out */
  roll: number
  /** share of the stride spring of its side (skirt: the thigh's, hem: the thigh's and the calf's) */
  stride: number
  /** rad per m/s² of the hips' rise and fall: they drop and the cloth opens, they rise and it hangs */
  bounce: number
  /** share of the cast's throw it gets */
  cast: number
  /** rad of flutter at a full sprint (grows with the square of the speed) */
  flutter: number
  /** the most the stride's swing takes it either way, rad (reached softly, never a wall) */
  swing: number
  /** the most it may turn away from the pose it was given, rad */
  most: number
  /** the most it may turn in towards the body (the legs, the head), rad */
  inward: number
}

export const PIECES: Readonly<Record<PieceKind, PieceTune>> = {
  skirt: { drag: 0.016, roll: 0.008, stride: 1, bounce: 0.0035, cast: 0.75, flutter: 0.012, swing: 0.07, most: 0.2, inward: 0.03 },
  hem: { drag: 0.024, roll: 0.011, stride: 1.2, bounce: 0.0045, cast: 1, flutter: 0.035, swing: 0.11, most: 0.3, inward: 0.04 },
  sash: { drag: 0.03, roll: 0.016, stride: 1.5, bounce: 0.006, cast: 1.25, flutter: 0.075, swing: 0.15, most: 0.42, inward: 0.05 },
  hair: { drag: 0.028, roll: 0.012, stride: 0, bounce: 0.005, cast: 0.9, flutter: 0.03, swing: 0, most: 0.32, inward: 0.03 },
  hood: { drag: 0.006, roll: 0.004, stride: 0, bounce: 0.0015, cast: 0.3, flutter: 0.008, swing: 0, most: 0.09, inward: 0.01 },
  sleeve: { drag: 0.01, roll: 0.006, stride: 0, bounce: 0.002, cast: 0.8, flutter: 0.02, swing: 0, most: 0.17, inward: 0.03 },
}

/** The swings, as springs: `hz` how fast it swings, `damp` the share of critical damping (under 1: it goes past and back). */
export interface SpringTune {
  hz: number
  damp: number
}

export const SPRINGS = {
  /** the coat trailing a run and swinging past the body at a stop */
  drag: { hz: 1.35, damp: 0.3 },
  /** flung out in a turn */
  roll: { hz: 1.5, damp: 0.36 },
  /** thrown open by a cast, a blow or a landing */
  flare: { hz: 1.9, damp: 0.26 },
  /** the panel over each thigh, lagging the leg's swing */
  stride: { hz: 2.6, damp: 0.34 },
  /** the hem under it, later still: the swing runs down the cloth */
  hem: { hz: 2.1, damp: 0.27 },
  /** the hair and hood, bobbing with each step */
  hair: { hz: 2.4, damp: 0.3 },
} as const satisfies Record<string, SpringTune>

/** How the signals are read off the body. */
export const READ = {
  /** seconds over which the body's speed is smoothed */
  speedT: 0.06,
  /** over which its acceleration is */
  accelT: 0.08,
  /** a full sprint, m/s (the flutter's 1): the Base sprints at 5.15, a match's at about 9.8 */
  sprint: 6.5,
  /** the most of the flutter's share a faster run gets */
  sprintMost: 1.15,
  /** the coat's trail is given speed softly up to about this, m/s: a match's sprint, nearly twice the Base's, trails a
   *  little further and not twice as far (air under a coat lifts it so far, then it only flaps) */
  carry: 6,
  /** faster than this between two frames is a teleport, m/s */
  jump: 28,
  /** the most acceleration believed, m/s² (a blow that throws the body is not the cloth's business at full size) */
  accelMost: 26,
  /** the most a thigh turns a second that is believed, rad/s (held on what the panel makes of it, so a pose that jumps
   *  gives the same throw at any frame rate) */
  legMost: 16,
  /** rad per rad/s of thigh swing the panel over it lags */
  stride: 0.0075,
  /** rad per rad/s of shin swing the hem lags on top (a sprint's shin turns at up to 40 rad/s) */
  shin: 0.0024,
  /** fixed inner step of the springs, s */
  step: 1 / 120,
} as const

/** A cast: how the cloth is thrown and how it shimmers after. Per element, the faction's own air. */
export interface CastLook {
  /** rad/s given to the flare spring at the cast's start */
  throw: number
  /** rad/s given to the hair, upwards and back */
  whip: number
  /** rad of flutter on top while it lasts */
  flutter: number
  /** its rate, Hz */
  hz: number
  /** how long the flutter lasts, s (it fades over this) */
  time: number
  /** how far round the body the flutter's wave runs a second (rad/s): water rolls round, air swirls */
  run: number
  /** how much of the flutter goes into a sideways swirl (0: only open and close) */
  swirl: number
  /** a held move (charging): the share of the flare it keeps open */
  hold: number
}

export const CAST: Readonly<Record<ElementName, CastLook>> = {
  // Flame: hot air rises, fast and short, the hem licking upward
  fire: { throw: 2.3, whip: 2.4, flutter: 0.085, hz: 8.5, time: 0.75, run: 0, swirl: 0.25, hold: 0.55 },
  // Tide: one heavy slow wave that rolls round the hem
  water: { throw: 1.5, whip: 1.3, flutter: 0.06, hz: 3.2, time: 1.15, run: 5.5, swirl: 0.45, hold: 0.4 },
  // Stone: a short heavy thump from the ground, little after
  earth: { throw: 1.15, whip: 0.9, flutter: 0.03, hz: 6, time: 0.42, run: 0, swirl: 0.1, hold: 0.3 },
  // Gale: the widest throw and the longest shimmer, swirling round the body
  air: { throw: 2.9, whip: 2.9, flutter: 0.11, hz: 7, time: 1.35, run: 9, swirl: 0.7, hold: 0.65 },
}

/** A blow of a combo throws the cloth a little (a share of the cast's throw). */
export const BLOW = 0.3
/** Reduce motion: everything this much of itself, and the flutter much less. */
export const CALM = { gain: 0.35, flutter: 0.2 } as const
/** How many bodies get it, by quality: the player first, then those nearest the camera. */
export const BODIES = { low: 1, medium: 2, high: 3 } as const
/** Others than the player only this near the camera, m. */
export const NEAR = 14
/** A body not seen for this long gives its bones back, s. */
export const IDLE = 1.5

/** `v` softly held within ±`most`: as it is near nought, never past `most`, and with no corner on the way (a hard clamp
 *  stops a swinging hem dead against its limit and starts it again with a kick). */
export function soft(v: number, most: number): number {
  return most > 0 ? most * Math.tanh(v / most) : 0
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

/** Share to keep of an old value after `dt`, smoothing over `t` seconds. */
export function keep(dt: number, t: number): number {
  return Math.exp(-dt / Math.max(1e-4, t))
}

/** A damped spring: where it is (`x`) and how fast (`v`). Stepped in fixed inner steps so every frame rate swings alike. */
export class Spring {
  x = 0
  v = 0
  private readonly k: number
  private readonly c: number

  constructor(t: SpringTune) {
    const w = 2 * Math.PI * t.hz
    this.k = w * w
    this.c = 2 * t.damp * w
  }

  /** One inner step towards `to`. */
  step(to: number, h: number): void {
    this.v += (this.k * (to - this.x) - this.c * this.v) * h
    this.x += this.v * h
  }

  /** One inner step of a spring that hangs on something moving at `toV` (damped against it, not against the world): how
   *  far it lags, `x - to`, is then exactly the swing the thing's acceleration gives it, at any frame rate. */
  follow(to: number, toV: number, h: number): void {
    this.v += (this.k * (to - this.x) + this.c * (toV - this.v)) * h
    this.x += this.v * h
  }

  /** Its stiffness, (rad/s)². */
  get stiff(): number {
    return this.k
  }

  reset(to = 0): void {
    this.x = to
    this.v = 0
  }
}

/** How strongly a cast's flutter still shows `t` seconds after it began (0 once over). */
export function castEnvelope(t: number, look: CastLook): number {
  if (t < 0 || t >= look.time) return 0
  const rise = t < 0.05 ? t / 0.05 : 1
  const u = t / look.time
  // (eased out to nothing at the end, never a cut)
  return rise * (1 - u) * (1 - u)
}

/**
 * The flutter of one piece: two waves of rates that never line up, so it never looks like a loop. `turn`: the wave's
 * angle so far (rad; added up frame by frame, so a change of rate never jumps), `phase` the piece's own place round the body.
 */
export function flutterWave(turn: number, phase: number): number {
  const a = turn + phase
  return 0.62 * Math.sin(a) + 0.38 * Math.sin(a * 1.618 + 1.7 + phase * 0.6)
}

/** The coat lags the body's acceleration as much as it trails this many seconds of it (drag spring's target is
 *  speed + acceleration × this). */
export const LAG_S = 0.55

/** The flutter's rate when running: faster as the air goes past faster (Hz). */
export function runHz(share: number): number {
  return 2.6 + 4.2 * clamp(share, 0, 1.3)
}

/** Which element an element id, or faction, names. */
export function elementOf(id: string): ElementName {
  if (id === 'fire' || id === 'flame') return 'fire'
  if (id === 'water' || id === 'tide') return 'water'
  if (id === 'earth' || id === 'stone') return 'earth'
  return 'air'
}

/** What a bone's name carries, or null. Twins made by `cloth-bones.ts` of the coat are not ours (they lie flat under the
 *  robe's solver); the sash's are. */
export function pieceOf(name: string, twin: string | null): PieceKind | null {
  if (twin) return twin === 'sash' ? 'sash' : null
  if (/^skirt_(front|back)_[lr]$/.test(name)) return 'skirt'
  if (/^hem_(front|back)_[lr]$/.test(name)) return 'hem'
  if (/^sleeve_[lr]$/.test(name) || /^cuff_[lr]$/.test(name)) return 'sleeve'
  if (name === 'hood') return 'hood'
  if (/^(hair_sway|braid|ponytail)/i.test(name)) return 'hair'
  if (/cloak|cape/i.test(name)) return 'sash'
  return null
}

/** Where round the body a piece hangs (rad from the front, + = to its left), and which leg it rides on (+1 / -1 / 0). */
export function placeOf(name: string): { place: number; side: number } {
  const side = /_l$/.test(name) ? 1 : /_r$/.test(name) ? -1 : 0
  const DEG = Math.PI / 180
  if (/back/.test(name)) return { place: 160 * DEG * (side || 1), side }
  if (/front/.test(name)) return { place: 20 * DEG * side, side }
  if (/^(sleeve|cuff)/.test(name)) return { place: 90 * DEG * side, side }
  // hair, hood, a cloak: behind
  return { place: Math.PI, side }
}
