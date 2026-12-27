// AI soldiers who move and look like the hero: every number, and what a soldier shows at a moment. Pure.

/**
 * The paces the hero's own stride is baked at for the crowd (m/s); `below`: a soldier takes this one up to here.
 * `clip`: what everybody else who draws with the crowd (the horde, Last Stand, the walk-up) knows it by.
 */
export const GAITS = [
  { speed: 1.5, below: 2.1, clip: 'walk' },
  { speed: 2.6, below: 3.1, clip: null },
  // (a charge is about 4 m/s: a little of the hero's sprint is in it already, knees and all)
  { speed: 4.5, below: 5, clip: 'run' },
  { speed: 5.6, below: Infinity, clip: 'sprint' },
] as const

export const STRIDE = {
  /** pictures of one whole stride, both steps; the shader blends between two */
  frames: 16,
  /** a soldier keeps their gait until this far (m/s) past its border: nobody flickers between two */
  slack: 0.25,
  /** under this pace they stand (m/s) */
  stand: 0.45,
  /** how far a foot may miss the ground it covers: slowest and fastest play of a baked stride, for those who use the
   *  crowd's own clips (`CROWD_GAIT.rate`) */
  rate: [0.3, 3.2],
} as const

/** Nothing begins from one picture to the next: seconds the old pose takes to flow into the new one. */
export const BLEND = { gait: 0.2, start: 0.22, stop: 0.26, blow: 0.09, hit: 0.06, fall: 0.1 } as const

/** Weight: a body leans into a start, back against a stop, and into a curve. */
export const WEIGHT = { settle: 0.32, lean: 0.075, most: 0.14, back: 0.09, bank: 0.55, tilt: 0.12, turn: 0.16 } as const

/**
 * How often a soldier takes a new pose, by the distance to the camera (m): each picture, then 30 and 20 a second. Where
 * they stand is new in every picture, whatever the distance. The bodies' own two levels of detail are the crowd's
 * (`Crowd.farFrom`, moved by `src/bases/perf`'s near band).
 */
export const LOD = { near: 16, far: 34, mid: 1 / 30, slow: 1 / 20 } as const

/** Most soldiers followed at once: both sides of the largest siege, the fallen included (SIEGE_LIMITS). */
export const MOST = 520

/** The gait (index in `GAITS`) for a pace; `was`: the one a soldier has now, or -1. */
export function gaitFor(pace: number, was: number): number {
  let g = 0
  while (pace >= GAITS[g].below) g++
  if (was < 0 || was === g) return g
  // (only its neighbour is held on to)
  if (g === was + 1 && pace < GAITS[was].below + STRIDE.slack) return was
  if (g === was - 1 && pace > GAITS[g].below - STRIDE.slack) return was
  return g
}

/** What is shown: the crowd's own clips, then the gaits. */
export const SHOW = { idle: 0, punch: 1, hit: 2, death: 3, stumble: 4, gait: 5 } as const

/** Seconds the pose shown takes to give way to the next. */
export function blendFor(from: number, to: number): number {
  if (to === SHOW.death) return BLEND.fall
  if (to === SHOW.hit || to === SHOW.stumble) return BLEND.hit
  if (to === SHOW.punch) return BLEND.blow
  if (to >= SHOW.gait) return from >= SHOW.gait ? BLEND.gait : BLEND.start
  return BLEND.stop
}

/** How the look reads: `kind` tells the parts apart (look.ts). Shares of what is there already, so night stays night. */
export const LOOK = {
  /** from here to here (m) the far-off help comes in: up close the hero's own materials do without it */
  from: 5,
  to: 18,
  /** faces and hands stand out from hoods and armour; hair and brows frame them */
  face: 0.62,
  hair: 0.28,
  /** an edge of light round the figure, in the faction's colour on cloth and armour */
  rim: 0.95,
  /** cloth: dark in the folds that look down, light on what looks up; the dye of each soldier a little their own */
  fold: 0.34,
  dye: 0.16,
  /** dust of the road on hems and boots, up to this height (m) */
  dust: 0.2,
  hem: 0.5,
  /** plates far off show their own colour, not a black sky in a mirror */
  plate: 0.45,
} as const
