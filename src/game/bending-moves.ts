// Trial 2 "Stone and Tide": the eighteen bending moves (and the Break-Free) as data. Pure: no DOM, no three.js.
//
// One row per move: which clip the body plays, the frames on which each effect, hit box and sound goes off, what it
// costs, how long until it can be used again. Everything else reads this table: `bending.ts` (when a move may start
// and when its frames fire), `bending-world.ts` (what it does), the visuals (how it looks), `bending-body.ts` (which
// clip of the character to play) and the HUD (names and buttons).
//
// Frames count the way the animators count them: 30 a second, frame 1 is the start (time 0).
//
// Every move lists its `plans` in order of preference. The character file (V68.glb) and the stand-in clip pack may
// carry the first kit's clips (`Bend_<code>_<name>_v01`) or the newer ones (`BendWS_<code>_<name>_v02`), and the two
// kits strike on different frames, so each plan has its own marks. `choosePlan` takes the first plan whose clip is
// really there.

import { FIRE_AIR_MOVES, type FireAirId } from './bending-fireair-moves.ts'
import { SEISMIC_SLAM } from './seismic-slam-move.ts'
import { SIGNATURE_KITS, SIGNATURE_MOVES, type SignatureId } from './bending-signature-moves.ts'

export const FPS = 30

/** The groups of buttons: four for whoever bends earth, stone, water and ice, four for Fire, four for Air. */
export type BendFamily = 'earth' | 'stone' | 'water' | 'ice' | 'fist' | 'kick' | 'blaze' | 'spark' | 'gust' | 'wind' | 'storm' | 'sky'

/** The two sides of a bender's own element: the stance says which of them the shared buttons (Q E R F T) bend. */
export type BendStance = 'earth' | 'stone' | 'water' | 'ice' | 'blaze' | 'spark' | 'storm' | 'sky'

export type BendMoveId =
  | 'splitstone'
  | 'stone-wall'
  | 'slab-shot'
  | 'rock-gauntlets'
  | 'earth-block'
  | 'mountain-spikes'
  | 'stone-ride'
  | 'dodge'
  | 'stone-kick'
  | 'water-jet'
  | 'water-wall'
  | 'water-whip'
  | 'tidal-rush'
  | 'water-spout'
  | 'ice-wall'
  | 'ice-spikes'
  | 'frost-nova'
  | 'ice-prison'
  | 'break-free'
  | 'seismic-slam'
  | FireAirId
  | SignatureId

/** What happens on a marked frame. */
export type BendMark =
  | 'gather' // the element is drawn in (dust and pebbles lift, water runs to the hands)
  | 'plant' // a foot is planted: a small thump
  | 'raise' // the defensive stone comes up (Splitstone's wedge, Earth Block's face)
  | 'split' // Splitstone: the wedge tears in two and the halves drive outward
  | 'stomp' // the rooted stomp
  | 'rise' // the wall (stone or water) starts up; Slab Shot's slab is torn out of the ground
  | 'launch' // the slab goes
  | 'gauntlets' // rock closes round the fists
  | 'uppercut'
  | 'hammer'
  | 'drop' // the rock falls off the fists, the stone face crumbles
  | 'push' // Earth Block is driven forward; a standing wall is sent off at the foe
  | 'wave1'
  | 'wave2'
  | 'wave3'
  | 'ride' // the slab breaks out under the feet
  | 'go' // ... and sets off
  | 'brake'
  | 'down' // back on the ground
  | 'kick' // Flying Kick: the stone boot lands
  | 'lash' // Water Whip: the whip goes round
  | 'swirl' // Water Spout, Ice Prison: the ground under them starts to boil (from here on it comes up there)
  | 'spout' // ... and the water shoots up; `jetoff`: it falls back
  | 'immune' // Dodge (and whoever is in the air): nothing touches the fighter from here ...
  | 'apex'
  | 'vulnerable' // ... to here
  | 'jet' // Water Jet on ...
  | 'jetoff' // ... and off
  | 'freeze' // the water wall turns to ice; the Ice Prison closes
  | 'lunge'
  | 'surge' // the overhead sphere is thrown forward as a wave
  | 'crack' // the ice round a held fighter cracks
  | 'burst' // ... and bursts (Frost Nova: ice breaks out all round)
  // Fire and Air: a move's blows in order (what each does: `acts` in bending-fireair-moves.ts)
  | 'b1' | 'b2' | 'b3' | 'b4' | 'b5' | 'b6'

/** A clip that takes over inside a move: from the move's frame `at` on, the body plays `clip` `back` frames earlier. */
export interface BendPart {
  at: number
  clip: string
  back: number
}

/** One way to play a move: a clip and its own timing. */
export interface BendPlan {
  clip: string
  /** the same clip for the other side (Dodge) */
  mirror?: string
  /**
   * Two clips joined into one move: from frame `at` on, the body plays `clip` `back` frames earlier than the move's
   * own frame. (The first kit has the uppercut and the hammer as two clips that both strike on frame 25; played 16
   * frames late, the hammer lands on the move's frame 41.)
   */
  splice?: BendPart
  /** more clips joined on, in order (a move made of the export's separate clips: motion-plans.ts) */
  then?: readonly BendPart[]
  /** how many frames the move has */
  frames: number
  /** how fast it plays (1 = as it was animated) */
  rate: number
  marks: readonly (readonly [BendMark, number])[]
  /** from this frame the fighter may walk, jump or start another move */
  cancel: number
  /** until this frame the move still turns to follow the foe */
  aim: number
  /** an early cut that leaves out what makes the move (a Dodge that only leans): the clip pack's plays in its place */
  early?: boolean
  /** where the clip carries the body: [frame, metres forward, metres to the fighter's left, metres up, degrees turned] */
  path?: readonly (readonly [number, number, number, number, number])[]
  /** while the button pressed again goes on to the move's follow-up: first and last frame */
  combo?: readonly [number, number]
  /** what that is (bending-follow.ts), with its own clip and frames */
  next?: BendPlan
  /** the same move to the side, when a way is held as it starts (Break-Free): this clip leaps to the fighter's left */
  dash?: BendPlan
  /** from the first jet of water to its end the body swings through these angles (degrees, + = to its left) */
  sweep?: readonly [number, number]
  /** how much harder or softer the export wants it felt: camera shake and hit-stop against the usual ones (1) */
  feel?: { shake: number; stop: number }
  /** what the export wants the move to cost, in place of the table's `cost` and `cooldown` */
  cost?: number
  cooldown?: number
}

export interface BendMoveDef {
  id: BendMoveId
  name: string
  family: BendFamily
  /** the kit's code (E01 ... W04): how a clip with another name is still recognised */
  code: string
  /** one plain line for the setup card and the help */
  note: string
  /** share of the 100-point stamina bar */
  cost: number
  /** seconds from the start of the move until it may start again */
  cooldown: number
  /** frames (of the plan being played) during which hits neither stop nor push the fighter */
  armour?: { from: BendMark; to: BendMark }
  /** the share of its walk the fighter keeps while the arms do the move (left out = rooted), and until which mark */
  stride?: number
  strideTo?: BendMark
  plans: readonly BendPlan[]
  /** the game's own clip for a body that has none of the above, and the mark its strike should land on */
  kata: { clip: string; on: BendMark }
}

export const BEND_MOVES: Record<BendMoveId, BendMoveDef> = {
  // ---- Earth ------------------------------------------------------------------------------------------------
  splitstone: {
    id: 'splitstone',
    name: 'Splitstone',
    family: 'earth',
    code: 'E01',
    note: 'A wedge of rock takes the hit, then splits and drives outward.',
    cost: 16,
    cooldown: 2.4,
    armour: { from: 'raise', to: 'split' },
    stride: 0.45,
    plans: [
      {
        clip: 'Bend_E01_Splitstone_v01',
        frames: 46,
        rate: 1.25,
        marks: [['gather', 6], ['raise', 12], ['split', 20]],
        cancel: 35,
        aim: 12,
      },
    ],
    kata: { clip: 'Kata_LiftThrow', on: 'split' },
  },
  'stone-wall': {
    id: 'stone-wall',
    name: 'Stone Wall',
    family: 'earth',
    code: 'E02',
    note: 'A rooted stomp, and a wall of rock rises in front of you. Press again, and it goes at them.',
    cost: 20,
    cooldown: 5,
    armour: { from: 'stomp', to: 'rise' },
    plans: [
      {
        clip: 'Bend_E02_StoneWall_v01',
        frames: 49,
        rate: 1.3,
        marks: [['gather', 8], ['stomp', 14], ['rise', 22]],
        cancel: 38,
        aim: 14,
      },
    ],
    kata: { clip: 'Kata_EarthWall', on: 'rise' },
  },
  'slab-shot': {
    id: 'slab-shot',
    name: 'Slab Shot',
    family: 'earth',
    code: 'E03',
    note: 'Tear a slab out of the ground and drive it at them. Into your own wall, it bursts the wall at them.',
    cost: 12,
    cooldown: 1.3,
    stride: 0.6,
    plans: [
      {
        clip: 'Bend_E03_SlabShot_v01',
        frames: 37,
        rate: 1.2,
        marks: [['rise', 6], ['plant', 17], ['launch', 20]],
        cancel: 29,
        aim: 19,
      },
    ],
    kata: { clip: 'Kata_StompPunch', on: 'launch' },
  },
  'rock-gauntlets': {
    id: 'rock-gauntlets',
    name: 'Rock Gauntlets',
    family: 'earth',
    code: 'E04',
    note: 'Fists of stone: an uppercut that lifts them, then a hammer that shakes the ground.',
    cost: 20,
    cooldown: 3.4,
    armour: { from: 'gauntlets', to: 'hammer' },
    plans: [
      {
        // the stand-in pack's own joined clip (tools/rigging/bend_pack.py)
        clip: 'Bend_E04_RockGauntlets_UppercutHammer_v01',
        frames: 58,
        rate: 1.3,
        marks: [['gather', 7], ['gauntlets', 13], ['plant', 22], ['uppercut', 25], ['hammer', 41], ['drop', 49]],
        cancel: 50,
        aim: 24,
      },
      {
        clip: 'Bend_E04_RockGauntlets_Uppercut_v01',
        splice: { at: 31, clip: 'Bend_E04_RockGauntlets_Hammer_v01', back: 16 },
        frames: 52,
        rate: 1.3,
        marks: [['gather', 7], ['gauntlets', 13], ['plant', 22], ['uppercut', 25], ['hammer', 41], ['drop', 49]],
        cancel: 50,
        aim: 24,
      },
      {
        clip: 'Bend_E04_RockGauntlets_v01',
        frames: 58,
        rate: 1.3,
        marks: [['gather', 7], ['gauntlets', 13], ['plant', 22], ['uppercut', 25], ['hammer', 41], ['drop', 49]],
        cancel: 50,
        aim: 24,
      },
    ],
    kata: { clip: 'Kata_Barrage', on: 'uppercut' },
  },

  // ---- Stone ------------------------------------------------------------------------------------------------
  'earth-block': {
    id: 'earth-block',
    name: 'Earth Block',
    family: 'stone',
    code: 'S01',
    note: 'A face of stone soaks up what they throw, then you drive it into them.',
    cost: 12,
    cooldown: 2.2,
    armour: { from: 'raise', to: 'push' },
    stride: 0.55,
    plans: [
      {
        clip: 'Bend_S01_EarthBlock_v01',
        frames: 43,
        rate: 1.3,
        marks: [['gather', 6], ['raise', 12], ['plant', 22], ['push', 30], ['drop', 36]],
        cancel: 36,
        aim: 29,
      },
    ],
    kata: { clip: 'Kata_Armour', on: 'raise' },
  },
  'mountain-spikes': {
    id: 'mountain-spikes',
    name: 'Mountain Spikes',
    family: 'stone',
    code: 'S02',
    note: 'Rows of dark rock march out of the ground, each taller than the last.',
    cost: 24,
    cooldown: 4.5,
    armour: { from: 'wave1', to: 'wave2' },
    plans: [
      {
        clip: 'Bend_S02_MountainSpikes_v01',
        frames: 50,
        rate: 1.2,
        marks: [['gather', 8], ['stomp', 14], ['wave1', 18], ['wave2', 29]],
        cancel: 40,
        aim: 17,
      },
    ],
    kata: { clip: 'Kata_GroundWave', on: 'wave1' },
  },
  'stone-ride': {
    id: 'stone-ride',
    name: 'Stone Ride',
    family: 'stone',
    code: 'S03',
    note: 'Ride a floating slab: steer it, jump it, ram them with it.',
    cost: 22,
    cooldown: 6,
    armour: { from: 'ride', to: 'down' },
    plans: [
      {
        clip: 'BendWS_S03_StoneRide_v02',
        frames: 73,
        rate: 1.1,
        marks: [['stomp', 13], ['ride', 14], ['go', 20], ['brake', 47], ['down', 60]],
        cancel: 62,
        aim: 20,
        path: [
          [1, 0, 0, 0, 0], [19, 0, 0, 0, 0], [25, 0.09, -0.04, 0.09, 3.6], [31, 0.5, -0.25, 0.19, 63], [37, 1.15, -0.32, 0.2, 157],
          [43, 1.62, -0.19, 0.2, 250], [49, 1.9, -0.12, 0.18, 336], [55, 2.07, -0.03, 0.07, 360], [61, 2.1, 0, 0, 360], [73, 2.1, 0, 0, 360],
        ],
      },
      {
        clip: 'Bend_S03_StoneRide_v01',
        frames: 73,
        rate: 1.1,
        marks: [['stomp', 9], ['ride', 11], ['go', 14], ['brake', 49], ['down', 61]],
        cancel: 64,
        aim: 14,
        path: [
          [1, 0, 0, 0, 0], [13, 0.02, 0, 0.02, 0], [19, 0.23, 0.01, 0.12, 0.6], [25, 0.79, 0.07, 0.15, 2.9], [31, 1.38, 0.16, 0.15, 0],
          [37, 1.94, 0.14, 0.15, -3.8], [43, 2.42, 0.07, 0.15, -0.8], [49, 2.79, 0.01, 0.14, 0], [55, 2.96, 0, 0.1, 0], [61, 3, 0, 0.01, 0], [73, 3, 0, 0, 0],
        ],
      },
    ],
    kata: { clip: 'Kata_Fly_Surf_Loop', on: 'ride' },
  },
  dodge: {
    id: 'dodge',
    name: 'Dodge',
    family: 'stone',
    code: 'S04',
    note: 'A full spin of the body out of the way, and back on guard.',
    cost: 9,
    cooldown: 0.95,
    plans: [
      {
        clip: 'BendWS_S04_DodgeSpin_v02',
        mirror: 'BendWS_S04_DodgeSpinMirror_v02',
        frames: 38,
        rate: 1.55,
        marks: [['immune', 3], ['apex', 25], ['vulnerable', 28]],
        cancel: 31,
        aim: 38,
        path: [[1, 0, 0, 0, 0], [7, -0.01, -0.02, 0, 0], [13, -0.06, -0.1, 0, 0], [19, -0.12, -0.21, 0, 0], [25, -0.18, -0.32, 0, 0], [31, -0.22, -0.39, 0, 0], [38, -0.22, -0.4, 0, 0]],
      },
      {
        clip: 'BendWS_S04_Dodge_v02',
        mirror: 'BendWS_S04_DodgeMirror_v02',
        early: true,
        frames: 31,
        rate: 1.35,
        marks: [['immune', 3], ['apex', 18], ['vulnerable', 23]],
        cancel: 26,
        aim: 31,
        path: [[1, 0, 0, 0, 0], [7, -0.01, -0.03, 0, 0], [13, -0.08, -0.14, 0, 0], [19, -0.15, -0.27, 0, 0], [25, -0.2, -0.36, 0, 0], [31, -0.2, -0.37, 0, 0]],
      },
      {
        clip: 'Bend_S04_Dodge_Mirror_v01',
        mirror: 'Bend_S04_Dodge_v01',
        early: true,
        frames: 31,
        rate: 1.35,
        marks: [['immune', 3], ['apex', 12], ['vulnerable', 21]],
        cancel: 25,
        aim: 31,
        path: [[1, 0, 0, 0, 0], [7, -0.01, -0.03, 0, 0], [13, -0.04, -0.15, 0, 0], [19, -0.07, -0.3, 0, 0], [25, -0.1, -0.4, 0, 0], [31, -0.1, -0.42, 0, 0]],
      },
    ],
    kata: { clip: 'Roll', on: 'immune' },
  },

  'stone-kick': {
    id: 'stone-kick',
    name: 'Flying Kick',
    family: 'stone',
    code: 'S06',
    note: 'Leap in over what runs along the ground, and land a boot of stone.',
    cost: 18,
    cooldown: 2.6,
    plans: [
      {
        clip: 'Stone_Aerial_Kick',
        frames: 58,
        rate: 1.35,
        marks: [['lunge', 14], ['immune', 16], ['vulnerable', 25], ['kick', 29], ['down', 38]],
        cancel: 47,
        aim: 26,
        path: [[1, 0, 0, 0, 0], [13, 0.06, 0, 0, 0], [21, 0.3, 0, 0, 0], [25, 0.41, 0, 0, 0], [49, 0.47, 0, 0, 0], [58, 0.55, 0, 0, 0]],
      },
    ],
    kata: { clip: 'Kata_FlyKick', on: 'kick' },
  },

  // ---- Water ------------------------------------------------------------------------------------------------
  'water-jet': {
    id: 'water-jet',
    name: 'Water Jet',
    family: 'water',
    code: 'W01',
    note: 'Water runs to the palm and leaves it as a hard, narrow jet.',
    cost: 12,
    cooldown: 1.5,
    stride: 0.6,
    plans: [
      {
        clip: 'BendWS_W01_WaterJet_v02',
        frames: 43,
        rate: 1.15,
        marks: [['gather', 8], ['plant', 19], ['jet', 21], ['jetoff', 29]],
        cancel: 34,
        aim: 29,
      },
      {
        clip: 'Bend_W01_WaterJet_v01',
        frames: 43,
        rate: 1.15,
        marks: [['gather', 8], ['plant', 19], ['jet', 21], ['jetoff', 29]],
        cancel: 34,
        aim: 29,
      },
    ],
    kata: { clip: 'Kata_WaterJet', on: 'jet' },
  },
  'ice-wall': {
    id: 'ice-wall',
    name: 'Ice Wall',
    family: 'ice',
    code: 'W02',
    note: 'A long sheet of water sweeps up and freezes hard. Press again, and it slides at them.',
    cost: 20,
    cooldown: 5,
    stride: 0.35,
    plans: [
      {
        clip: 'BendWS_W02_IceWall_v02',
        frames: 49,
        rate: 1.35,
        marks: [['gather', 8], ['plant', 15], ['rise', 20], ['freeze', 30]],
        cancel: 38,
        aim: 19,
      },
      {
        clip: 'Bend_W02_IceWall_v01',
        frames: 49,
        rate: 1.3,
        marks: [['gather', 8], ['plant', 14], ['rise', 18], ['freeze', 23]],
        cancel: 37,
        aim: 17,
      },
    ],
    kata: { clip: 'Kata_WaterWall', on: 'rise' },
  },
  'ice-spikes': {
    id: 'ice-spikes',
    name: 'Ice Spikes',
    family: 'ice',
    code: 'W03',
    note: 'Three lines of ice run along the ground. The third one that lands freezes them.',
    cost: 20,
    cooldown: 3.2,
    stride: 0.55,
    plans: [
      {
        clip: 'BendWS_W03_IceSpikes_v02',
        frames: 46,
        rate: 1.15,
        marks: [['gather', 6], ['wave1', 16], ['wave2', 21], ['wave3', 26]],
        cancel: 36,
        aim: 25,
      },
      {
        clip: 'Bend_W03_IceSpikes_v01',
        frames: 46,
        rate: 1.15,
        marks: [['gather', 6], ['wave1', 16], ['wave2', 22], ['wave3', 29]],
        cancel: 37,
        aim: 28,
      },
    ],
    kata: { clip: 'Kata_Rise', on: 'wave1' },
  },
  'tidal-rush': {
    id: 'tidal-rush',
    name: 'Tidal Rush',
    family: 'water',
    code: 'W04',
    note: 'Gather a sphere of water overhead, then throw the whole tide forward.',
    cost: 30,
    cooldown: 6,
    armour: { from: 'surge', to: 'surge' },
    stride: 0.4,
    strideTo: 'lunge',
    plans: [
      {
        clip: 'BendWS_W04_TidalRush_v02',
        frames: 61,
        rate: 1.1,
        marks: [['gather', 5], ['lunge', 17], ['surge', 27]],
        cancel: 46,
        aim: 26,
        path: [[1, 0, 0, 0, 0], [13, 0.01, 0, 0, 0], [19, 0.06, 0, 0, 0], [25, 0.12, 0, 0, 0], [31, 0.2, 0, 0, 0], [37, 0.27, 0, 0, 0], [43, 0.32, 0, 0, 0], [49, 0.34, 0, 0, 0], [61, 0.34, 0, 0, 0]],
      },
      {
        clip: 'Bend_W04_TidalRush_v01',
        frames: 61,
        rate: 1.1,
        marks: [['gather', 8], ['lunge', 17], ['surge', 27]],
        cancel: 48,
        aim: 26,
        path: [[1, 0, 0, 0, 0], [13, 0.01, 0, 0, 0], [19, 0.04, 0, 0, 0], [25, 0.11, 0, 0, 0], [31, 0.19, 0, 0, 0], [37, 0.28, 0, 0, 0], [43, 0.36, 0, 0, 0], [49, 0.42, 0, 0, 0], [55, 0.46, 0, 0, 0], [61, 0.46, 0, 0, 0]],
      },
    ],
    kata: { clip: 'Kata_Tide', on: 'surge' },
  },
  'water-spout': {
    id: 'water-spout',
    name: 'Water Spout',
    family: 'water',
    code: 'W05',
    note: 'The ground boils under them, then a column of water throws them into the air. No wall stops it.',
    cost: 22,
    cooldown: 5,
    stride: 0.35,
    strideTo: 'spout',
    plans: [
      {
        clip: 'Water_Spout',
        frames: 54,
        rate: 1.15,
        marks: [['gather', 7], ['swirl', 13], ['spout', 26], ['jetoff', 37]],
        cancel: 39,
        aim: 13,
      },
    ],
    kata: { clip: 'Kata_Tide', on: 'spout' },
  },
  'water-wall': {
    id: 'water-wall',
    name: 'Water Wall',
    family: 'water',
    code: 'W06',
    note: 'A standing sheet of water that closes up again after every hit. Press again, and it rolls over them.',
    cost: 15,
    cooldown: 4,
    stride: 0.5,
    plans: [
      { clip: 'water.ring', frames: 52, rate: 1.4, marks: [['gather', 8], ['rise', 14]], cancel: 27, aim: 13 },
    ],
    kata: { clip: 'Kata_WaterWall', on: 'rise' },
  },
  'water-whip': {
    id: 'water-whip',
    name: 'Water Whip',
    family: 'water',
    code: 'W07',
    note: 'A quick lash all across the front. It pulls them in.',
    cost: 8,
    cooldown: 0.9,
    stride: 0.6,
    plans: [
      {
        clip: 'water.whip.1', frames: 28, rate: 1.15, marks: [['gather', 3], ['lash', 10]], cancel: 19, aim: 9,
        path: [[1, 0, 0, 0, 0], [6, 0.05, 0, 0, 0], [12, 0.26, 0, 0, 0], [28, 0.3, 0, 0, 0]],
      },
    ],
    kata: { clip: 'Kata_WaterJet', on: 'lash' },
  },
  // ---- Ice (on Water's buttons, in the ice stance) --------------------------------------------------------------
  'frost-nova': {
    id: 'frost-nova',
    name: 'Frost Nova',
    family: 'ice',
    code: 'I03',
    note: 'Ice breaks out of the ground all round, and runs on at them from beyond your own wall.',
    cost: 13,
    cooldown: 3.6,
    stride: 0.35,
    plans: [
      { clip: 'ice.nova', frames: 52, rate: 1.65, marks: [['gather', 6], ['burst', 30]], cancel: 42, aim: 24 },
    ],
    kata: { clip: 'Kata_GroundWave', on: 'burst' },
  },
  'ice-prison': {
    id: 'ice-prison',
    name: 'Ice Prison',
    family: 'ice',
    code: 'I04',
    note: 'Frost gathers under their feet, then the ice closes round whoever still stands there.',
    cost: 22,
    cooldown: 7,
    stride: 0.35,
    strideTo: 'freeze',
    plans: [
      { clip: 'ice.prison', frames: 54, rate: 1.15, marks: [['gather', 4], ['swirl', 10], ['freeze', 28]], cancel: 38, aim: 10 },
    ],
    kata: { clip: 'Kata_IcePrison', on: 'freeze' },
  },
  // on the Tidal Rush button (or Jump) while held in ice or stunned
  'break-free': {
    id: 'break-free',
    name: 'Break-Free',
    family: 'water',
    code: 'S05',
    note: 'Held in ice or knocked silly: burst out of it.',
    cost: 0,
    cooldown: 3,
    armour: { from: 'crack', to: 'burst' },
    plans: [
      {
        clip: 'BendWS_S05_BreakFree_v02',
        frames: 66,
        rate: 1.7,
        marks: [['crack', 8], ['burst', 32]],
        cancel: 46,
        aim: 31,
      },
      {
        clip: 'Bend_R01_BreakFree_v01',
        frames: 54,
        rate: 1.5,
        marks: [['crack', 6], ['burst', 26]],
        cancel: 42,
        aim: 25,
      },
    ],
    kata: { clip: 'Kata_Charge_Air_Loop', on: 'burst' },
  },
  'seismic-slam': SEISMIC_SLAM,
  ...FIRE_AIR_MOVES,
  ...SIGNATURE_MOVES,
}

/** All of the first eighteen, and Earth's signature: Earth's four and Stone's five (an earth bender's), Water's five and Ice's four (a water bender's). */
export const BEND_ORDER: readonly BendMoveId[] = [
  'splitstone', 'stone-wall', 'slab-shot', 'rock-gauntlets',
  'earth-block', 'mountain-spikes', 'stone-ride', 'dodge', 'stone-kick',
  'water-jet', 'water-wall', 'water-whip', 'tidal-rush', 'water-spout',
  // (each of Ice's lies on the button of the Water move above it: the walls share one)
  'ice-spikes', 'ice-wall', 'frost-nova', 'ice-prison',
  // Earth's fifth, last here so the places above stay where they are
  'seismic-slam',
]

export const FAMILY_ORDER: readonly BendFamily[] = ['earth', 'stone', 'water', 'ice']

export const FAMILY_NAME: Record<BendFamily, string> = {
  earth: 'Earth', stone: 'Stone', water: 'Water', ice: 'Ice', fist: 'Fists', kick: 'Kicks', blaze: 'Blaze', spark: 'Lightning', gust: 'Gusts', wind: 'Kicks', storm: 'Storm', sky: 'Sky',
}

/**
 * What a bender has under the fingers: their own element and nothing else. Three rows of keys, the same for everybody:
 * the first two are groups of their own, the third (Q E R F T) is whichever side the stance is on. Fire and Air have
 * two groups that are always there and a pair of stances; Earth's and Water's two groups are their two stances.
 */
export type BendKitId = 'earth' | 'water' | 'fire' | 'air'
export interface BendButtons {
  families: readonly BendFamily[]
  order: readonly BendMoveId[]
  /** the two sides of the stance, the one a fight begins in first */
  stances: readonly [BendStance, BendStance]
  /** the moves of the first two rows, in button order (the Dodge is always the second row's fourth) */
  rows: readonly [readonly BendMoveId[], readonly BendMoveId[]]
  /** the plain shot, that has a button of its own on a controller */
  shot: BendMoveId
  /** the three big ones (bending-signature-moves.ts): on no row of their own, last in the order */
  signatures: readonly BendMoveId[]
}
const of = (from: number, to: number): readonly BendMoveId[] => BEND_ORDER.slice(from, to)
const EARTH_ROW: readonly BendMoveId[] = [...of(0, 4), 'seismic-slam']
const FIRE_ORDER: readonly BendMoveId[] = [
  'fire-jabs', 'fire-whip', 'fire-ball', 'fire-wall',
  'fire-roundhouse', 'fire-axe', 'fire-dash', 'dodge', 'fire-spin',
  'fire-arc', 'fire-combustion', 'fire-hover', 'fire-barrage', 'fire-finisher',
  'fire-lightning', 'fire-static', 'fire-chain', 'fire-thunder',
]
const AIR_ORDER: readonly BendMoveId[] = [
  'air-push', 'air-vacuum', 'air-blade', 'air-shield',
  'air-crescent', 'air-butterfly', 'air-scooter', 'dodge', 'air-double',
  'air-deflect', 'air-glide', 'air-leap', 'air-tunnel', 'air-hurricane',
  'air-volley', 'air-wall', 'air-cyclone', 'air-updraft',
]
export const BEND_KITS: Record<BendKitId, BendButtons> = {
  earth: { families: ['earth', 'stone'], order: [...EARTH_ROW, ...of(4, 9), ...SIGNATURE_KITS.earth], stances: ['earth', 'stone'], rows: [EARTH_ROW, of(4, 9)], shot: 'slab-shot', signatures: SIGNATURE_KITS.earth },
  water: {
    families: ['water', 'ice'], order: [...of(9, 18), 'dodge', ...SIGNATURE_KITS.water], stances: ['water', 'ice'],
    rows: [of(9, 14), ['ice-spikes', 'ice-wall', 'frost-nova', 'dodge', 'ice-prison']], shot: 'water-jet', signatures: SIGNATURE_KITS.water,
  },
  fire: { families: ['fist', 'kick', 'blaze', 'spark'], order: [...FIRE_ORDER, ...SIGNATURE_KITS.fire], stances: ['blaze', 'spark'], rows: [FIRE_ORDER.slice(0, 4), FIRE_ORDER.slice(4, 9)], shot: 'fire-ball', signatures: SIGNATURE_KITS.fire },
  air: { families: ['gust', 'wind', 'storm', 'sky'], order: [...AIR_ORDER, ...SIGNATURE_KITS.air], stances: ['storm', 'sky'], rows: [AIR_ORDER.slice(0, 4), AIR_ORDER.slice(4, 9)], shot: 'air-blade', signatures: SIGNATURE_KITS.air },
}

export const kitFor = (el: string): BendKitId => (el in BEND_KITS ? (el as BendKitId) : 'earth')

/** The moves of each family, in button order (the Dodge is with Stone's and with the kicks). */
const FAMILY: Record<BendFamily, readonly BendMoveId[]> = {
  earth: EARTH_ROW, stone: of(4, 9), water: of(9, 14), ice: of(14, 18),
  fist: FIRE_ORDER.slice(0, 4), kick: FIRE_ORDER.slice(4, 9), blaze: FIRE_ORDER.slice(9, 14), spark: FIRE_ORDER.slice(14, 18),
  gust: AIR_ORDER.slice(0, 4), wind: AIR_ORDER.slice(4, 9), storm: AIR_ORDER.slice(9, 14), sky: AIR_ORDER.slice(14, 18),
}
export const familyMoves = (f: BendFamily): BendMoveId[] => [...FAMILY[f]]

/** What a group shows in a bender's own kit: the family's moves, and Water's Dodge among Ice's. */
export function groupMoves(kit: BendButtons, f: BendFamily): readonly BendMoveId[] {
  const i = kit.families.indexOf(f)
  return i === 0 || i === 1 ? kit.rows[i] : FAMILY[f]
}

/** The walls: with one standing, the same button sends it off at the foe. */
export const WALL_MOVES: readonly BendMoveId[] = ['stone-wall', 'water-wall', 'ice-wall', 'fire-wall', 'air-wall']

/** Whether a move is made of water or ice. */
export function isWet(id: BendMoveId): boolean {
  const f = BEND_MOVES[id].family
  return f === 'water' || f === 'ice'
}

/** The two stances of a kit, the one a fight begins in first. */
export const stancesOf = (kit: BendButtons): readonly [BendStance, BendStance] => kit.stances

/** Which moves take their stance along when they are thrown. (Earth and Stone are both always at hand: they do not.) */
const PAIRS: readonly (readonly [BendStance, BendStance])[] = [['water', 'ice'], ['blaze', 'spark'], ['storm', 'sky']]
const pairOf = (f: BendFamily): readonly [BendStance, BendStance] | undefined => PAIRS.find((p) => (p as readonly BendFamily[]).includes(f))

/** The stance a move takes along, or null. */
export function stanceOf(id: BendMoveId): BendStance | null {
  const f = BEND_MOVES[id].family
  return id !== 'break-free' && pairOf(f) ? (f as BendStance) : null
}

/** The move on the same place of the other stance's buttons as this one is on its own (the first stance's fifth has none). */
export function inStance(id: BendMoveId, stance: BendStance): BendMoveId | null {
  const own = stanceOf(id)
  if (!own || own === stance || !pairOf(own)!.includes(stance)) return id
  return FAMILY[stance][FAMILY[own].indexOf(id)] ?? null
}

/** The buttons that also tear free of the ice: the fourth of the shared row, in either stance. */
export const freeOf = (kit: BendButtons): [BendMoveId, BendMoveId] => [FAMILY[kit.stances[0]][3], FAMILY[kit.stances[1]][3]]

/** What answers a blow or carries the body goes off at the press; everything else can be held and charged. */
const AT_ONCE = new Set<BendMoveId>([...WALL_MOVES, 'dodge', 'break-free', 'earth-block', 'stone-ride', 'air-scooter', 'air-shield', 'air-glide', 'air-deflect'])
export const canCharge = (id: BendMoveId): boolean => !AT_ONCE.has(id)

/** The moves that ride something: the slab of rock, the ball of wind. */
export const isRide = (id: BendMoveId | null): boolean => id === 'stone-ride' || id === 'air-scooter'

/** Break-Free with a way held: out of the ice and off to the side in one leap, untouched until the feet are down. */
export const FREE_DASH: BendPlan = {
  clip: 'Break_Free_Dash',
  mirror: 'Break_Free_Dash~mirror',
  frames: 47,
  rate: 1.35,
  marks: [['crack', 6], ['burst', 26], ['immune', 27], ['down', 35], ['vulnerable', 37]],
  cancel: 38,
  aim: 1,
  path: [[1, 0, 0, 0, 0], [21, 0, 0.04, 0, 0], [25, 0, 0.09, 0, 0], [29, 0, 0.5, 0, 0], [33, 0, 1.23, 0, 0], [37, 0, 1.84, 0, 0], [41, 0, 2.14, 0, 0], [47, 0, 2.2, 0, 0]],
}

/** The stand-in's and V68's fighting stance clip (loops). */
export const BEND_IDLE = 'BendWS_I00_CombatIdle_v02'

// ---- frames and seconds -------------------------------------------------------------------------------------

/** Seconds into the clip of a frame (frame 1 = 0 s). */
export function frameTime(frame: number): number {
  return (frame - 1) / FPS
}

/** The frame showing `t` seconds into the clip. */
export function frameAt(t: number): number {
  return t * FPS + 1
}

/** The frame of a mark in a plan, or -1. */
export function markFrame(p: BendPlan, mark: BendMark): number {
  for (const [m, f] of p.marks) if (m === mark) return f
  return -1
}

/** Seconds of play (at the plan's own rate) from the start of the move to a mark. */
export function markDelay(p: BendPlan, mark: BendMark): number {
  const f = markFrame(p, mark)
  return f < 0 ? Infinity : frameTime(f) / p.rate
}

/** Seconds of play the whole move takes. */
export function planTime(p: BendPlan): number {
  return frameTime(p.frames) / p.rate
}

/** Which clip shows at `frame`, and the frame in it. */
export function clipAt(p: BendPlan, frame: number, mirrored = false): { clip: string; frame: number } {
  for (let i = (p.then?.length ?? 0) - 1; i >= 0; i--) {
    const q = p.then![i]
    if (frame >= q.at) return { clip: q.clip, frame: frame - q.back }
  }
  if (p.splice && frame >= p.splice.at) return { clip: p.splice.clip, frame: frame - p.splice.back }
  return { clip: mirrored && p.mirror ? p.mirror : p.clip, frame }
}

export interface PathAt {
  fwd: number
  left: number
  up: number
  /** degrees */
  turn: number
}

/** Where the clip has carried the body by `frame` (metres from where the move started). */
export function pathAt(p: BendPlan, frame: number, mirrored = false, out: PathAt = { fwd: 0, left: 0, up: 0, turn: 0 }): PathAt {
  out.fwd = out.left = out.up = out.turn = 0
  const k = p.path
  if (!k || !k.length) return out
  let i = 0
  while (i < k.length - 1 && k[i + 1][0] < frame) i++
  const a = k[i]
  const b = k[Math.min(i + 1, k.length - 1)]
  const u = b[0] > a[0] ? Math.min(1, Math.max(0, (frame - a[0]) / (b[0] - a[0]))) : 0
  out.fwd = a[1] + (b[1] - a[1]) * u
  out.left = (a[2] + (b[2] - a[2]) * u) * (mirrored ? -1 : 1)
  out.up = a[3] + (b[3] - a[3]) * u
  out.turn = (a[4] + (b[4] - a[4]) * u) * (mirrored ? -1 : 1)
  return out
}

// ---- finding a move's clip in a file ------------------------------------------------------------------------

/** A clip as the file has it: its name and how long it is. */
export interface ClipInfo {
  name: string
  seconds: number
}

/** A clip name with everything an exporter may add taken off ("Armature|Bend_E01_Splitstone_v01.001"). */
export function cleanClipName(name: string): string {
  const cut = name.slice(name.lastIndexOf('|') + 1)
  return cut.replace(/\.\d{3}$/, '').trim()
}

const bare = (s: string): string => cleanClipName(s).toLowerCase().replace(/_v\d+$/, '').replace(/[^a-z0-9]/g, '')

/** Whether a clip name is this move by its code or its plain name, whatever the prefix and version. */
export function looksLike(name: string, id: BendMoveId): boolean {
  const def = BEND_MOVES[id]
  const n = bare(name)
  if (/chain/.test(n)) return false // two moves in one clip: never one move's
  const words = def.name.toLowerCase().replace(/[^a-z0-9]/g, '')
  const codes = id === 'break-free' ? ['s05', 'r01'] : [def.code.toLowerCase()]
  return n.includes(words) || codes.some((c) => new RegExp(`(^|bend|bendws)${c}`).test(n))
}

/** A plan with its frames stretched to a clip of another length (a clip exported slower or faster still fits). */
export function fitPlan(p: BendPlan, seconds: number): BendPlan {
  const frames = Math.round(seconds * FPS) + 1
  if (frames < 8 || Math.abs(frames - p.frames) <= 1) return p
  const k = (frames - 1) / (p.frames - 1)
  const f = (n: number): number => 1 + (n - 1) * k
  return {
    ...p,
    frames,
    rate: p.rate * k, // the move still takes as long as it should in the game
    marks: p.marks.map(([m, n]) => [m, f(n)] as const),
    cancel: f(p.cancel),
    aim: f(p.aim),
    path: p.path?.map(([n, a, b, c, d]) => [f(n), a, b, c, d] as const),
  }
}

/**
 * The plan to play a move with, from the clips there are: a plan whose own clip is there (the newest kit first), else
 * one whose clip only differs in its prefix or version, else null (the body has no clip for this move).
 */
export function choosePlan(id: BendMoveId, clips: readonly ClipInfo[]): BendPlan | null {
  const def = BEND_MOVES[id]
  const find = (want: string): ClipInfo | undefined => clips.find((c) => cleanClipName(c.name) === want)
  for (const p of def.plans) {
    const c = find(p.clip)
    if (!c || (p.splice && !find(p.splice.clip))) continue
    // a joined move keeps its own frames: it only plays part of either clip
    const fit = p.splice ? p : fitPlan(p, c.seconds)
    const mirror = p.mirror ? find(p.mirror)?.name : undefined
    return { ...fit, clip: c.name, mirror, splice: p.splice ? { ...p.splice, clip: find(p.splice.clip)!.name } : undefined }
  }
  const loose = clips.filter((c) => looksLike(c.name, id) && !/mirror/i.test(c.name))
  if (!loose.length) return null
  // of several, the one nearest in length to a plan we know
  let best: { c: ClipInfo; p: BendPlan; off: number } | null = null
  for (const c of loose) {
    for (const p of def.plans) {
      if (p.splice) continue
      const off = Math.abs(c.seconds * FPS + 1 - p.frames)
      if (!best || off < best.off) best = { c, p, off }
    }
  }
  if (!best) return null
  const { c, p } = best
  const mirror = p.mirror ? clips.find((m) => looksLike(m.name, id) && /mirror/i.test(m.name))?.name : undefined
  return { ...fitPlan(p, c.seconds), clip: c.name, mirror, splice: undefined }
}

/** The first plan of a move: the timing used when the body has no clip of its own for it. */
export function defaultPlan(id: BendMoveId): BendPlan {
  return BEND_MOVES[id].plans[0]
}
