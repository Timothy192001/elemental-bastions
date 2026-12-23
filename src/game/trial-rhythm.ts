// Trial mode's fight rhythm (Tim 16 Dec: "the battle is spammy, make it more technical and fluid like two people
// are actually fighting each other"), pure: no DOM, no Three.
//
// The Duel's foe is a battle bot: it swings whenever it is in reach, throws an element move whenever one is ready,
// flies when you are far, and the Duel's look sets off a blast on most blows. In the Trial the foe fights in beats
// instead, like a person:
//   measure: holds a distance just outside your reach, circling, guard ready; this is where it may throw ONE
//            element move, and only if the last one was a while ago;
//   enter:   steps in and strikes a short chain (1-3 blows);
//   exit:    steps back out to measuring distance after the chain, or after being blocked, then measures again.
// It answers a whiff: if you swing and miss close by, it enters at once (the punish). No flying in the Trial.
// game.ts holds a `TrialBeat` for the foe and asks `stepBeat` each tick; movement reads `beatWant`.

export type BeatPhase = 'measure' | 'enter' | 'exit'

export const TRIAL_RHYTHM = {
  /** distance held while measuring: this far past the foe's own reach (m) */
  measurePast: [0.9, 1.8] as const,
  /** seconds spent measuring before stepping in (the shorter end for better skill) */
  measureTime: { recruit: [1.8, 3.2], samurai: [1.3, 2.6], shogun: [0.8, 1.9], master: [0.65, 1.6] } as Record<string, readonly [number, number]>,
  /** give up stepping in after this long without reaching (s) */
  enterMax: 1.6,
  /** blows in one exchange */
  chain: [1, 3] as const,
  /** time stepping back out (s) */
  exitTime: [0.45, 0.8] as const,
  /** circling pace while measuring (share of run speed) and stepping-back pace */
  circlePace: 0.45,
  backPace: 0.7,
  /** element moves: at least this many seconds apart (rolled in the range), only while measuring, from this far */
  elementGap: [5, 8] as const,
  elementFrom: 3.4,
  /** whiff punish: the player's blow ended without landing within this range (m) */
  punishRange: 3.6,
  /** effects in the Trial: no Duel boost, no blasts on blows */
  powerCount: 1,
  powerBlast: 1,
}

export interface TrialBeat {
  phase: BeatPhase
  /** seconds left in this phase (measure / exit); seconds spent (enter) */
  t: number
  /** blows left in this exchange */
  blows: number
  /** distance to hold while measuring (m) */
  hold: number
  /** circling direction */
  side: -1 | 1
  /** seconds until an element move is allowed */
  elemT: number
}

const lerp = (r: readonly [number, number], u: number) => r[0] + (r[1] - r[0]) * u

export function newBeat(reach: number, skill: string, roll: () => number): TrialBeat {
  return {
    phase: 'measure',
    t: lerp(TRIAL_RHYTHM.measureTime[skill] ?? TRIAL_RHYTHM.measureTime.samurai, roll()),
    blows: 0,
    hold: reach + lerp(TRIAL_RHYTHM.measurePast, roll()),
    side: roll() < 0.5 ? -1 : 1,
    elemT: lerp(TRIAL_RHYTHM.elementGap, roll()) * 0.6,
  }
}

export interface BeatSense {
  dt: number
  /** distance to the player */
  dist: number
  /** the foe's own reach */
  reach: number
  skill: string
  /** the foe just swung a blow (this tick) */
  swung: boolean
  /** the foe's blow was blocked or parried this tick */
  blocked: boolean
  /** the player's blow just ended without landing (this tick) */
  whiffed: boolean
}

/** Advance the beat one tick. */
export function stepBeat(b: TrialBeat, s: BeatSense, roll: () => number): void {
  b.elemT = Math.max(0, b.elemT - s.dt)
  if (s.whiffed && s.dist < TRIAL_RHYTHM.punishRange && b.phase !== 'enter') {
    enter(b, roll, 1 + Math.floor(roll() * 2))
    return
  }
  if (b.phase === 'measure') {
    b.t -= s.dt
    if (b.t <= 0) enter(b, roll)
  } else if (b.phase === 'enter') {
    b.t += s.dt
    if (s.swung) b.blows--
    if (s.blocked || b.blows <= 0 || b.t > TRIAL_RHYTHM.enterMax) exit(b, s, roll)
  } else {
    b.t -= s.dt
    if (b.t <= 0) {
      b.phase = 'measure'
      b.t = lerp(TRIAL_RHYTHM.measureTime[s.skill] ?? TRIAL_RHYTHM.measureTime.samurai, roll())
      b.hold = s.reach + lerp(TRIAL_RHYTHM.measurePast, roll())
      if (roll() < 0.35) b.side = b.side === 1 ? -1 : 1
    }
  }
}

function enter(b: TrialBeat, roll: () => number, blows?: number): void {
  b.phase = 'enter'
  b.t = 0
  b.blows = blows ?? TRIAL_RHYTHM.chain[0] + Math.floor(roll() * (TRIAL_RHYTHM.chain[1] - TRIAL_RHYTHM.chain[0] + 1))
}

function exit(b: TrialBeat, s: BeatSense, roll: () => number): void {
  b.phase = 'exit'
  b.t = lerp(TRIAL_RHYTHM.exitTime, roll())
  b.hold = s.reach + lerp(TRIAL_RHYTHM.measurePast, roll())
}

/** May the foe start a blow now? Only while stepping in, with blows left. */
export function beatSwings(b: TrialBeat): boolean {
  return b.phase === 'enter' && b.blows > 0
}

/** May the foe throw an element move now (and from this distance)? */
export function beatElement(b: TrialBeat, dist: number): boolean {
  return b.phase === 'measure' && b.elemT <= 0 && dist >= TRIAL_RHYTHM.elementFrom
}

/** An element move was thrown: the next one waits. */
export function elementThrown(b: TrialBeat, roll: () => number): void {
  b.elemT = lerp(TRIAL_RHYTHM.elementGap, roll())
}

/**
 * Where the foe wants to move, as a velocity (null: the usual chase toward the player). `ux, uz` is the unit vector
 * from the player to the foe. Measuring: hold `hold` metres, circling; exiting: back off to it.
 */
export function beatWant(b: TrialBeat, dist: number, ux: number, uz: number, speed: number): { x: number; z: number } | null {
  if (b.phase === 'enter') return null
  // radial: toward the held distance (positive = away from the player)
  const gap = b.hold - dist
  const radial = Math.max(-1, Math.min(1, gap / 0.8)) * speed * (b.phase === 'exit' ? TRIAL_RHYTHM.backPace : TRIAL_RHYTHM.circlePace)
  const tangent = b.phase === 'measure' ? speed * TRIAL_RHYTHM.circlePace * b.side : 0
  return { x: ux * radial - uz * tangent, z: uz * radial + ux * tangent }
}
