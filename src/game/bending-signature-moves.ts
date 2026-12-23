// The signature moves: three big ones for every bender, as data (numbers and frames, no code that runs). What they do is
// in bending-signature-world.ts, how the bodies do them in bending-signature-clips.ts, how they look in
// bending-signature-visuals.ts, how they sound in bending-signature-sfx.ts. Pure: types are all it imports.
//
//   Earth  Stone Jaws, Falling Mountain, Magma Rift          Fire  Twin Dragons, Ball Lightning, Fire Whirl
//   Water  Serpent Tide, Hail of Lances, Maelstrom           Air   Downburst, Sky Prison, Thunderclap
//
// Each is one `BendThing` of kind 'sign' that tells itself apart by `move` and goes through its own beats by its age `t`.
// Every one of them can be seen coming: the ground splits, a cloud gathers, a ring closes; whoever leaves the spot in
// time is not hit.

import type { BendEl } from './bending-world.ts'
import type { BendMark, BendMoveDef, BendPlan } from './bending-moves.ts'

export type SignatureId =
  | 'stone-jaws' | 'falling-mountain' | 'magma-rift'
  | 'serpent-tide' | 'hail-lances' | 'maelstrom'
  | 'twin-dragons' | 'ball-lightning' | 'fire-whirl'
  | 'downburst' | 'sky-prison' | 'thunderclap'

/** How the computer uses one, and what it reads off somebody else's wind-up. */
export interface SignatureUse {
  /** where it likes to throw it from (m), and how near and how far at all */
  hold: readonly [number, number]
  reach: readonly [number, number]
  like: number
  least?: number
  /** the mark that sets it off, and seconds from there to the blow */
  main: BendMark
  after: number
  /** what it throws travels at (m/s), or lands at once */
  speed?: number
  /** how far from the middle of it is far enough (m) */
  r: number
  worth: number
  /** what it does to cover; left out: it comes from above or below, and no cover helps */
  breaks?: number
}

export interface Signature extends Omit<BendMoveDef, 'plans'> {
  id: SignatureId
  el: BendEl
  plan: BendPlan
  use: SignatureUse
  /** a mark that only the move's own body and thing answer: held in the hands until then */
  carriedTo?: BendMark
  /** seconds its thing takes to come up, and to go */
  rise: number
  end: number
}

/** A blow (bending-world.ts Blow), with how far round its middle it catches somebody and what a jump has to clear. */
interface Area {
  r: number
  high: number
  damage: number
  knock: number
  launch?: number
  chill?: number
  soak?: boolean
  heavy?: boolean
}

const area = (a: Area): Area => a

/** Every size, time (s) and number of a blow. `near` / `far`: how near and how far the spot may lie (m). */
export const SIGN = {
  /** two slabs of the ground heave up either side of them and slam shut */
  jaws: {
    near: 1.8, far: 10,
    /** the ground is split and shaking until `up`; the slabs are up at `shut` - 0.12, and meet at `shut`; they hold until `let` */
    up: 0.26, shut: 0.5, let: 1.05,
    apart: 2.5, high: 3.5, wide: 1.55, thick: 0.75,
    bite: area({ r: 1.35, high: 2.6, damage: 31, knock: 4, launch: 4.5, heavy: true }), breaks: 90,
  },
  /** a boulder as wide as a cart torn out of the ground, hoisted, and hurled in a high arc */
  mountain: {
    near: 3, far: 17, r: 1.3, lift: 3.7,
    /** seconds in the air: `fly` + `per` a metre; the top of the arc over the straight line (m) */
    fly: 0.42, per: 0.024, arc: 3.4,
    hit: area({ r: 2.5, high: 2.4, damage: 35, knock: 14, launch: 6, heavy: true }), breaks: 130,
    shock: area({ r: 4.8, high: 0.9, damage: 9, knock: 11, launch: 2 }), lie: 0.9,
  },
  /** the ground under them sinks in and melts */
  magma: {
    near: 2, far: 9.5, r: 2.3, melt: 0.5, cool: 4.4,
    burst: area({ r: 2.3, high: 1.3, damage: 13, knock: 3, launch: 6, heavy: true }),
    /** whoever stands in it, every so often */
    every: 0.45, burn: area({ r: 2.05, high: 0.35, damage: 5, knock: 1.5, launch: 0, heavy: false }),
  },
  /** a river coils up round the bender, rears over their head and dives */
  serpent: {
    near: 2, far: 12.5, coil: 1.55, top: 4.8, r: 0.52,
    /** the coils throw off whoever is close */
    guard: area({ r: 2.1, high: 1.5, damage: 5, knock: 9, soak: true, heavy: false }),
    fly: 0.3, per: 0.02,
    dive: area({ r: 2.05, high: 2.2, damage: 32, knock: 14, launch: 5, soak: true, heavy: true }), breaks: 68, wash: 0.7,
  },
  /** cold cloud overhead, long blades of ice in it, and down they come one after the other */
  lances: {
    near: 2, far: 11, up: 5.4, spread: 1.75, count: 6, grow: 0.62, every: 0.12, fall: 0.2,
    /** it drifts after them while the ice grows (m/s) */
    drift: 2.4,
    hit: area({ r: 1.05, high: 3, damage: 8, knock: 2, chill: 0.6, heavy: false }),
    last: area({ r: 1.5, high: 3, damage: 17, knock: 7, launch: 3, chill: 1, heavy: true }), breaks: 26, stand: 0.8,
  },
  /** a pool that turns, drags them in, and goes up as a geyser */
  maelstrom: {
    near: 2, far: 10, r: 3.2, open: 0.3, spin: 1.5,
    every: 0.15, pull: area({ r: 3.2, high: 0.6, damage: 1.3, knock: 2.1, soak: true, heavy: false }),
    geyser: area({ r: 1.8, high: 3, damage: 21, knock: 3, launch: 9.5, soak: true, heavy: true }), stand: 0.45, high: 5.4,
  },
  /** two streams of fire, one round either side, that meet on them */
  dragons: {
    near: 3, far: 13, wide: 3.1, r: 0.6, y: 1.35, fly: 0.34, per: 0.028,
    graze: area({ r: 0.6, high: 2.4, damage: 7, knock: 4, heavy: false }),
    meet: area({ r: 2, high: 3, damage: 27, knock: 8, launch: 7, heavy: true }), breaks: 62, burn: 0.55,
  },
  /** a ball of lightning that drifts after them and strikes at whoever is near */
  orb: {
    off: 1.3, y: 1.5, r: 0.46, speed: 4.6, turn: 1.5, secs: 3, every: 0.42, reach: 3.1, touch: 0.75,
    zap: area({ r: 3.1, high: 9, damage: 5, knock: 2, heavy: false }),
    burst: area({ r: 2.6, high: 3.6, damage: 22, knock: 12, launch: 3, heavy: true }), breaks: 60,
  },
  /** a ring of fire closes on them and climbs into a turning column */
  whirl: {
    near: 2, far: 9.5, r: 2.35, close: 0.5, until: 1.75, high: 6.8,
    lift: area({ r: 1.9, high: 2.5, damage: 9, knock: 1, launch: 8.5, heavy: true }),
    every: 0.27, spin: area({ r: 2, high: 6, damage: 3, knock: 1.4, launch: 4.6, heavy: false }),
    flare: area({ r: 3, high: 6.5, damage: 13, knock: 13, launch: 4, heavy: true }), after: 0.4,
  },
  /** the sky falls on them: a column of cold air comes down and runs out over the ground as a wall of dust */
  downburst: {
    near: 1.5, far: 11, high: 9, gather: 0.55,
    crash: area({ r: 2.1, high: 9, damage: 25, knock: 4, heavy: true }), breaks: 60,
    out: { to: 6.6, time: 0.42 },
    front: area({ r: 0.7, high: 1.1, damage: 8, knock: 16, launch: 2.5, heavy: false }), after: 0.5,
  },
  /** picked up in a sphere of wind, turned over in it, and thrown away */
  prison: {
    near: 1.5, far: 9.5, catch: 0.22, r: 1.5,
    grab: area({ r: 1.55, high: 3, damage: 6, knock: 1, launch: 9.5, heavy: true }),
    hold: 1.25, every: 0.12, keep: area({ r: 2.6, high: 9, damage: 0.8, knock: 1.6, launch: 2.6, heavy: false }),
    hurl: area({ r: 3, high: 9, damage: 18, knock: 19, launch: 1.5, heavy: true }), y: 2.1,
  },
  /** the air drawn between two palms, and clapped out in a cone */
  clap: {
    suck: area({ r: 6.5, high: 2, damage: 0, knock: 4.5, heavy: false }),
    off: 0.8, speed: 27, range: 9.5, cone: 0.56,
    /** at arm's length and at the far end */
    blow: { damage: [27, 15], knock: [19, 10], launch: 3, high: 2.6 }, breaks: 105, through: 0.65,
  },
} as const

const marks = (...m: [BendMark, number][]): [BendMark, number][] => m

/** Which clip a signature plays: the game poses it itself. */
const plan = (clip: string, frames: number, rate: number, at: [BendMark, number][], cancel: number, aim: number): BendPlan => ({ clip, frames, rate, marks: at, cancel, aim })

export const SIGNATURES: Record<SignatureId, Signature> = {
  // ---- Earth --------------------------------------------------------------------------------------------------------
  'stone-jaws': {
    id: 'stone-jaws', name: 'Stone Jaws', family: 'earth', code: 'X01', el: 'earth',
    note: 'The ground splits either side of them, two slabs heave up and slam shut.',
    cost: 27, cooldown: 7, armour: { from: 'gather', to: 'b1' }, rise: SIGN.jaws.up, end: 0.9,
    plan: plan('Sign_StoneJaws', 58, 1.15, marks(['gather', 6], ['b1', 19]), 44, 18),
    kata: { clip: 'Kata_EarthWall', on: 'b1' },
    use: { hold: [3, 8.5], reach: [1.6, 10], like: 0.7, least: 0.42, main: 'b1', after: SIGN.jaws.shut, r: SIGN.jaws.bite.r, worth: SIGN.jaws.bite.damage },
  },
  'falling-mountain': {
    id: 'falling-mountain', name: 'Falling Mountain', family: 'earth', code: 'X02', el: 'earth',
    note: 'Tear a boulder out of the field, hoist it overhead and bring it down on them.',
    cost: 30, cooldown: 8.5, armour: { from: 'b1', to: 'b2' }, rise: 0.5, end: 1.1, carriedTo: 'b2',
    plan: plan('Sign_FallingMountain', 66, 1.2, marks(['gather', 6], ['b1', 15], ['b2', 40]), 54, 38),
    kata: { clip: 'Kata_LiftThrow', on: 'b2' },
    use: { hold: [6, 14], reach: [3, 17], like: 0.6, least: 0.42, main: 'b2', after: SIGN.mountain.fly, speed: 1 / SIGN.mountain.per, r: SIGN.mountain.hit.r, worth: SIGN.mountain.hit.damage },
  },
  'magma-rift': {
    id: 'magma-rift', name: 'Magma Rift', family: 'stone', code: 'X03', el: 'earth',
    note: 'The ground under them sinks and melts: it throws them up, and burns whoever stays.',
    cost: 28, cooldown: 9, armour: { from: 'gather', to: 'b1' }, rise: SIGN.magma.melt, end: 2.4,
    plan: plan('Sign_MagmaRift', 60, 1.15, marks(['gather', 7], ['b1', 22]), 46, 20),
    kata: { clip: 'Kata_GroundWave', on: 'b1' },
    use: { hold: [3, 7.5], reach: [1.6, 9.5], like: 0.62, least: 0.42, main: 'b1', after: SIGN.magma.melt, r: SIGN.magma.r, worth: 23 },
  },
  // ---- Water --------------------------------------------------------------------------------------------------------
  'serpent-tide': {
    id: 'serpent-tide', name: 'Serpent Tide', family: 'water', code: 'X04', el: 'water',
    note: 'A river coils up round you, rears overhead and dives on them.',
    cost: 29, cooldown: 8, rise: 0.75, end: 0.7, carriedTo: 'b2',
    plan: plan('Sign_SerpentTide', 66, 1.2, marks(['gather', 6], ['b1', 13], ['b2', 38]), 53, 36),
    kata: { clip: 'Kata_Tide', on: 'b2' },
    use: { hold: [4, 10], reach: [1.8, 12.5], like: 0.75, least: 0.42, main: 'b2', after: SIGN.serpent.fly, speed: 1 / SIGN.serpent.per, r: SIGN.serpent.dive.r, worth: SIGN.serpent.dive.damage },
  },
  'hail-lances': {
    id: 'hail-lances', name: 'Hail of Lances', family: 'ice', code: 'X05', el: 'water',
    note: 'A cold cloud grows blades of ice over their head, and lets them fall one by one.',
    cost: 28, cooldown: 8, rise: SIGN.lances.grow, end: 0.8,
    plan: plan('Sign_HailLances', 58, 1.15, marks(['gather', 6], ['b1', 19]), 43, 17),
    kata: { clip: 'Kata_IcePrison', on: 'b1' },
    use: { hold: [4, 9.5], reach: [1.8, 11], like: 0.65, least: 0.4, main: 'b1', after: SIGN.lances.grow + SIGN.lances.fall, r: SIGN.lances.spread + 0.6, worth: 34 },
  },
  maelstrom: {
    id: 'maelstrom', name: 'Maelstrom', family: 'water', code: 'X06', el: 'water',
    note: 'A whirlpool drags them in, closes over, and goes up as a geyser.',
    cost: 30, cooldown: 9, rise: SIGN.maelstrom.open, end: 0.8,
    plan: plan('Sign_Maelstrom', 62, 1.2, marks(['gather', 6], ['b1', 20]), 47, 18),
    kata: { clip: 'Kata_Tide', on: 'b1' },
    use: { hold: [3, 8], reach: [1.6, 10], like: 0.6, least: 0.42, main: 'b1', after: 0.35, r: SIGN.maelstrom.r, worth: 28 },
  },
  // ---- Fire ---------------------------------------------------------------------------------------------------------
  'twin-dragons': {
    id: 'twin-dragons', name: 'Twin Dragons', family: 'blaze', code: 'X07', el: 'fire',
    note: 'Two streams of fire sweep round either side, past any wall, and meet on them.',
    cost: 32, cooldown: 7.5, rise: 0.1, end: 0.6,
    plan: plan('Sign_TwinDragons', 58, 1.15, marks(['gather', 6], ['b1', 21]), 43, 20),
    kata: { clip: 'Kata_Cannon', on: 'b1' },
    use: { hold: [4, 10.5], reach: [2.6, 13], like: 0.7, least: 0.4, main: 'b1', after: SIGN.dragons.fly, speed: 1 / SIGN.dragons.per, r: SIGN.dragons.meet.r, worth: SIGN.dragons.meet.damage },
  },
  'ball-lightning': {
    id: 'ball-lightning', name: 'Ball Lightning', family: 'spark', code: 'X08', el: 'fire',
    note: 'A ball of lightning drifts after them, strikes at whoever is near, and goes off.',
    cost: 30, cooldown: 9, rise: 0.25, end: 0.35,
    plan: plan('Sign_BallLightning', 58, 1.15, marks(['gather', 6], ['b1', 23]), 40, 22),
    kata: { clip: 'Kata_Lightning', on: 'b1' },
    use: { hold: [3.5, 9], reach: [1.5, 13], like: 0.95, least: 0.35, main: 'b1', after: 0.1, speed: SIGN.orb.speed * 2, r: 1.4, worth: 28, breaks: SIGN.orb.breaks },
  },
  'fire-whirl': {
    id: 'fire-whirl', name: 'Fire Whirl', family: 'blaze', code: 'X09', el: 'fire',
    note: 'A ring of fire closes on them and climbs into a column that carries them up.',
    cost: 32, cooldown: 9.5, rise: SIGN.whirl.close, end: 0.6,
    plan: plan('Sign_FireWhirl', 60, 1.15, marks(['gather', 7], ['b1', 22]), 46, 20),
    kata: { clip: 'Kata_FireWall', on: 'b1' },
    use: { hold: [3, 8], reach: [1.6, 9.5], like: 0.6, least: 0.42, main: 'b1', after: SIGN.whirl.close, r: SIGN.whirl.lift.r, worth: 32 },
  },
  // ---- Air ----------------------------------------------------------------------------------------------------------
  downburst: {
    id: 'downburst', name: 'Downburst', family: 'sky', code: 'X10', el: 'air',
    note: 'Pull the sky down on them: a falling column of air, and a wall of dust running out.',
    cost: 30, cooldown: 8, rise: SIGN.downburst.gather, end: 0.7,
    plan: plan('Sign_Downburst', 58, 1.2, marks(['gather', 6], ['b1', 17]), 45, 16),
    kata: { clip: 'Kata_Updraft', on: 'b1' },
    use: { hold: [3, 9.5], reach: [1.4, 11], like: 0.75, least: 0.42, main: 'b1', after: SIGN.downburst.gather, r: SIGN.downburst.crash.r, worth: 29 },
  },
  'sky-prison': {
    id: 'sky-prison', name: 'Sky Prison', family: 'sky', code: 'X11', el: 'air',
    note: 'Close them in a sphere of wind, lift them off the ground, and throw them away.',
    cost: 32, cooldown: 10, rise: SIGN.prison.catch, end: 0.4,
    plan: plan('Sign_SkyPrison', 74, 1.2, marks(['gather', 6], ['b1', 18], ['b2', 60]), 64, 17),
    kata: { clip: 'Kata_Updraft', on: 'b1' },
    use: { hold: [3, 8], reach: [1.4, 9.5], like: 0.65, least: 0.45, main: 'b1', after: SIGN.prison.catch, r: SIGN.prison.grab.r, worth: 32 },
  },
  thunderclap: {
    id: 'thunderclap', name: 'Thunderclap', family: 'storm', code: 'X12', el: 'air',
    note: 'Draw the air between your palms and clap: a cone of pressure flattens all before it.',
    cost: 26, cooldown: 6.5, armour: { from: 'b1', to: 'b2' }, rise: 0.05, end: 0.35,
    plan: plan('Sign_Thunderclap', 54, 1.15, marks(['gather', 5], ['b1', 10], ['b2', 26]), 41, 25),
    kata: { clip: 'Kata_Palm', on: 'b2' },
    use: { hold: [2.5, 6.5], reach: [0.6, 9.2], like: 0.8, least: 0.35, main: 'b2', after: 0, speed: SIGN.clap.speed, r: 2, worth: 23, breaks: SIGN.clap.breaks },
  },
}

export const SIGNATURE_IDS = Object.keys(SIGNATURES) as SignatureId[]
export const isSignature = (id: string | null): id is SignatureId => id !== null && Object.prototype.hasOwnProperty.call(SIGNATURES, id)

/** The rows for the table of moves (bending-moves.ts). */
export const SIGNATURE_MOVES = Object.fromEntries(
  SIGNATURE_IDS.map((id) => {
    const { name, family, code, note, cost, cooldown, armour, plan: p, kata } = SIGNATURES[id]
    return [id, { id, name, family, code, note, cost, cooldown, armour, plans: [p], kata }]
  }),
) as unknown as Record<SignatureId, BendMoveDef>

/** Each bender's three, in button order. */
export const SIGNATURE_KITS: Record<BendEl, readonly SignatureId[]> = {
  earth: ['stone-jaws', 'falling-mountain', 'magma-rift'],
  water: ['serpent-tide', 'hail-lances', 'maelstrom'],
  fire: ['twin-dragons', 'ball-lightning', 'fire-whirl'],
  air: ['downburst', 'sky-prison', 'thunderclap'],
}
