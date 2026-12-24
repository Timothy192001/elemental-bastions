// Siege squads: every number in one place. Pure. Formation spacing, ranks and leader pace are the game's own (`SQUAD` in
// src/game/squad.ts); how a hit is answered is hurt.ts, react.ts and src/combat/hit-reactions.
import { STAT } from '../../../game/elements.ts'
import { SQUAD } from '../../../game/squad.ts'

export const SQUADS = {
  maxSize: SQUAD.maxSize,
  /** a soldier unless the spec says otherwise: metres, m/s, health */
  radius: STAT.soldierRadius,
  speed: 5.2,
  hp: 100,
  /** longest step (s); a longer frame is cut into several */
  maxStep: 0.05,

  formation: {
    /** the two files of a column stand this far to either side of the leader's line (m) */
    file: 0.75,
    /** a route point narrower than this (m) is passed in a column */
    wide: 12,
    /** how fast one shape flows into another (share a second), and the least change worth laying the slots out again for */
    morph: 1.1,
    grain: 0.02,
    /** a wedge stops opening into a line while someone is this far from their slot (m) */
    loose: 1.2,
    /** how fast the formation wheels round (rad/s), and the share of the squad's speed the outermost may need for it; an
     *  about-turn (past `about` rad) is done on the spot instead */
    turn: 1.7,
    wheel: 0.6,
    about: 1.9,
    /** a column walks in the leader's footsteps: one is noted every `crumb` m, the last `crumbs` are kept */
    crumb: 0.5,
    crumbs: 24,
  },

  march: {
    /** the leader walks at this share of the squad's speed, so the others have something left to catch up with */
    pace: 0.78,
    /** a route point is passed within this many metres (in a column `passNarrow`); the last one is reached within `arrived` */
    pass: 2.2,
    passNarrow: 0.6,
    arrived: 0.35,
    /** below this speed (m/s) a soldier turns to where the squad faces, above it to where they walk */
    face: 0.7,
    /** how fast a body turns (share a second) */
    yaw: 9,
  },

  steer: {
    /** seconds to answer a change of mind, and the most a soldier can speed up or brake (m/s2) */
    answer: 0.12,
    force: 20,
    /** slows down over the last `brake` seconds of a walk; closer than `still` m is there */
    brake: 0.5,
    still: 0.05,
    /** soldiers edge away from anyone closer than this (m, middle to middle), this hard */
    room: 1.3,
    separation: 5,
    /** how far they turn off to pass someone who stands or comes in their way (rad) */
    aside: 1.1,
    /** neighbours looked at, at most */
    near: 8,
  },

  /** passes over touching bodies each step */
  pushes: 3,

  /** how fast a shove dies down (a second), as for the game's fighters */
  shoveFade: 3.2,

  /** Morale runs from 0 to 1. */
  morale: {
    /** lost when someone falls (shared out over the squad's first size), more for the leader; when someone is hit or floored */
    fallen: 0.8,
    leader: 0.2,
    hit: 0.02,
    floored: 0.05,
    /** comes back this fast (a second) once nobody was hit for `calm` s, faster back home */
    calm: 3,
    back: 0.05,
    backHome: 0.12,
    /** the most a squad with hardly anyone left can hope for */
    lone: 0.55,
    /** below `shaken` it shows; below `breaks` the squad falls back, and turns round again at `rallies` */
    shaken: 0.5,
    breaks: 0.25,
    rallies: 0.5,
  },
} as const
