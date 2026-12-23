// Trial 2: the Fire and the Air bender's moves as data. Pure: no DOM, no three.js.
//
// The same kind of rows as bending-moves.ts (which takes these in), for the clips of character-forge's fire, air and
// acrobatic packs: every mark sits on the frame the animator marked in the export. What a mark DOES stands beside it
// here (`acts`), in words that bending-fireair-world.ts carries out, so a new kick is one more row and no new code.
//
// Marks: `b1` .. `b6` are a move's blows in order; `lunge` / `down`: the feet leave the ground and are back; `gather`,
// `immune`, `vulnerable`, `ride`, `go`, `brake` mean what they mean for the other benders; `jetoff` ends whatever the
// move holds (a flame, a tunnel of wind, a shield).

import type { BendMark, BendMoveDef, BendPlan } from './bending-moves.ts'
import type { ExtraId, RoleId } from './motion-roles.ts'

export type FireMoveId =
  | 'fire-jabs' | 'fire-whip' | 'fire-ball' | 'fire-wall'
  | 'fire-roundhouse' | 'fire-axe' | 'fire-dash' | 'fire-spin'
  | 'fire-arc' | 'fire-static' | 'fire-chain' | 'fire-thunder'
  | 'fire-lightning' | 'fire-combustion' | 'fire-hover' | 'fire-barrage' | 'fire-finisher'
export type AirMoveId =
  | 'air-push' | 'air-vacuum' | 'air-blade' | 'air-shield'
  | 'air-crescent' | 'air-butterfly' | 'air-scooter' | 'air-double'
  | 'air-volley' | 'air-wall' | 'air-cyclone' | 'air-updraft'
  | 'air-deflect' | 'air-glide' | 'air-leap' | 'air-tunnel' | 'air-hurricane'
export type FireAirId = FireMoveId | AirMoveId

/** What a blow does to whoever it lands on. */
export interface Blow {
  damage: number
  /** m/s away from the caster (below 0: toward them) */
  knock: number
  launch?: number
  /** harm to cover */
  breaks?: number
  /** breaks a move under way (left out: from 14 damage on) */
  heavy?: boolean
}

/** How a flying thing looks. */
export type BoltShape = 'jab' | 'ball' | 'crescent' | 'blade' | 'gust'

export type Act =
  /** something flies: one, or a fan of them (radians to the left) */
  | (Blow & { do: 'bolt'; shape: BoltShape; speed: number; range: number; r: number; y?: number; fan?: readonly number[]; blast?: Blow & { r: number } })
  /** a kick or a fist, this far ahead */
  | (Blow & { do: 'hit'; ahead: number; r: number; size: number })
  /** everyone in front, up to `reach` m, within `half` radians either side; `low`: a jump clears it */
  | (Blow & { do: 'arc'; reach: number; half: number; low?: boolean; size: number })
  /** all round, `ahead` m in front of the caster; `low`: a jump clears it */
  | (Blow & { do: 'ring'; r: number; ahead?: number; low?: boolean; size: number })
  /** out of the hands for as long as the move holds it (a bolt of lightning: `secs`, one blow) */
  | (Blow & { do: 'stream'; shape: 'breath' | 'lightning' | 'wind'; len: number; r: number; tick: number; secs?: number })
  /** on the foe, wherever they stand between `near` and `far` m; cover on the way takes it, unless it comes from below */
  | (Blow & { do: 'at'; near: number; far: number; r: number; size: number; under?: boolean })
  /** a wall of fire or wind: stops what flies, burns or throws out who walks through */
  | (Blow & { do: 'wall'; off: number; half: number; high: number; hp: number; secs: number; every: number })
  /** ... driven at them */
  | (Blow & { do: 'drive'; speed: number; run: number })
  /** the element whirls round the caster and takes what comes, until the move lets go of it */
  | { do: 'shield'; r: number; hp: number }
  /** what the shield took is thrown back: this blow, harder by a share of it */
  | (Blow & { do: 'return'; share: number; most: number; speed: number; range: number; r: number })
  /** a whirlwind that goes after them */
  | (Blow & { do: 'twister'; speed: number; turn: number; secs: number; r: number; every: number })

export type Acts = Partial<Record<BendMark, readonly Act[]>>

/** How the computer's fighter uses it: from where, how fond, and how its blow comes (bending-ai.ts). */
export interface MoveUse {
  hold: readonly [number, number]
  reach: readonly [number, number]
  like: number
  least?: number
  /** the blow that counts, how far off it starts (m) and how fast it comes (m/s; left out: at once) */
  main: BendMark
  from?: number
  speed?: number
  /** to how far off cover does not help, and whether a jump clears it */
  low?: boolean
  worth: number
  breaks?: number
}

export interface FireAirMove {
  acts: Acts
  /** the clip it is played with, by its role */
  role: RoleId | ExtraId
  /** null: it does not hurt (the brain leaves it to other moments) */
  use: MoveUse | null
  /** the striking step or leap toward the foe: between two marks, at most so many metres, down to this far from them */
  close?: { from: BendMark; to: BendMark; max: number; gap: number }
  /** the clip itself takes the body off the ground: what runs along the ground goes by underneath */
  fly?: boolean
  /** held in the air at this height (m) between two marks */
  hold?: { up: number; from: BendMark; to: BendMark }
}

export interface FireAirFollow {
  name: string
  note: string
  role: RoleId | ExtraId
  main: BendMark
  plan: Omit<BendPlan, 'clip'> & { clip: string }
  acts: Acts
  close?: FireAirMove['close']
  fly?: boolean
  /** how near the foe must be for it to be worth it (m) */
  near: number
  /** ... how far off its blow starts, how fast it comes, how far it goes, and what it does to cover */
  from: number
  speed: number
  reach: number
  breaks: number
  low?: boolean
}

/** A straight way forward, `m` metres between two frames, and up to `up` m high on the way. */
const way = (m: number, from: number, to: number, up = 0): BendPlan['path'] => [
  [1, 0, 0, 0, 0], [from, 0, 0, 0, 0], [(from + to) / 2, m / 2, 0, up, 0], [to, m, 0, 0, 0], [to + 1, m, 0, 0, 0],
]

// ---- the rows of bending-moves.ts ---------------------------------------------------------------------------------

export const FIRE_AIR_MOVES: Record<FireAirId, BendMoveDef> = {
  // ---- Fire: fists
  'fire-jabs': {
    id: 'fire-jabs', name: 'Flame Jab', family: 'fist', code: 'F01', note: 'A quick fist of fire. Again, and the other one follows.',
    cost: 7, cooldown: 0.45, stride: 0.6,
    plans: [{ clip: 'Fire_Jab_Left', frames: 26, rate: 1.1, marks: [['b1', 10]], cancel: 16, aim: 10, combo: [11, 24], path: way(0.42, 4, 14) }],
    kata: { clip: 'Kata_Punch', on: 'b1' },
  },
  'fire-whip': {
    id: 'fire-whip', name: 'Fire Whip', family: 'fist', code: 'F02', note: 'A long lash of fire, there and back. It reaches round a guard.',
    cost: 18, cooldown: 2.2, stride: 0.45,
    plans: [{ clip: 'Fire_Whip_Lash', frames: 58, rate: 1.3, marks: [['gather', 7], ['b1', 19], ['b2', 33]], cancel: 42, aim: 31, path: way(0.52, 8, 34) }],
    kata: { clip: 'Kata_WaterJet', on: 'b1' },
  },
  'fire-ball': {
    id: 'fire-ball', name: 'Fireball', family: 'fist', code: 'F03', note: 'Fire gathered between the hands and thrown. It bursts where it lands.',
    cost: 16, cooldown: 1.8, stride: 0.55,
    plans: [{ clip: 'Fire_Fireball', frames: 50, rate: 1.3, marks: [['gather', 11], ['b1', 26]], cancel: 37, aim: 25, path: way(0.6, 14, 30) }],
    kata: { clip: 'Kata_FireBall', on: 'b1' },
  },
  'fire-wall': {
    id: 'fire-wall', name: 'Wall of Fire', family: 'fist', code: 'F04', note: 'A wall of flame: it eats what flies at you and burns who walks through. Press again and it goes at them.',
    cost: 15, cooldown: 7,
    plans: [{ clip: 'Fire_Wall', frames: 62, rate: 1.4, marks: [['stomp', 20], ['b1', 23], ['b2', 38], ['jetoff', 48]], cancel: 48, aim: 20 }],
    kata: { clip: 'Kata_FireWall', on: 'b1' },
  },
  // ---- Fire: kicks
  'fire-roundhouse': {
    id: 'fire-roundhouse', name: 'Roundhouse', family: 'kick', code: 'F05', note: 'A burning kick from the hip. Again: round once more with the heel.',
    cost: 14, cooldown: 1.2,
    plans: [{ clip: 'Fire_Roundhouse_Kick', frames: 46, rate: 1.2, marks: [['lunge', 11], ['b1', 17]], cancel: 33, aim: 15, combo: [20, 36], path: way(0.26, 6, 18) }],
    kata: { clip: 'Kata_SpinKick', on: 'b1' },
  },
  'fire-axe': {
    id: 'fire-axe', name: 'Axe Kick', family: 'kick', code: 'F06', note: 'The heel comes down and the ground bursts into flame.',
    cost: 18, cooldown: 2.4, armour: { from: 'lunge', to: 'b1' },
    plans: [{ clip: 'Fire_Axe_Kick', frames: 52, rate: 1.25, marks: [['lunge', 18], ['b1', 23], ['b2', 26]], cancel: 37, aim: 21, path: way(0.8, 10, 26) }],
    kata: { clip: 'Kata_AxeKick', on: 'b1' },
  },
  'fire-dash': {
    id: 'fire-dash', name: 'Jet Dash', family: 'kick', code: 'F07', note: 'Fire from both palms throws you at them. Nothing touches you on the way.',
    cost: 16, cooldown: 2.4,
    plans: [{ clip: 'Fire_Jet_Dash', frames: 36, rate: 1, marks: [['lunge', 8], ['immune', 9], ['vulnerable', 20], ['down', 23], ['b1', 26]], cancel: 29, aim: 24, path: way(2.6, 8, 23) }],
    kata: { clip: 'Kata_FlyKick', on: 'b1' },
  },
  'fire-spin': {
    id: 'fire-spin', name: 'Flame Spin Kick', family: 'kick', code: 'F08', note: 'Up and round: a wheel of fire at head height.',
    cost: 18, cooldown: 2.5,
    plans: [{ clip: 'Fire_Spin_Kick', frames: 48, rate: 1.2, marks: [['lunge', 13], ['b1', 22], ['down', 32]], cancel: 39, aim: 20, path: way(0.45, 13, 32, 0.5) }],
    kata: { clip: 'Kata_SpinKick', on: 'b1' },
  },
  // ---- Fire: the inner fire
  'fire-arc': {
    id: 'fire-arc', name: 'Blazing Crescent', family: 'blaze', code: 'F14', note: 'An open hand swept up, and a great blade of fire runs from it.',
    cost: 15, cooldown: 2, stride: 0.45,
    plans: [{ clip: 'Fire_Arc_Rising', frames: 44, rate: 1.05, marks: [['b1', 13], ['jetoff', 19]], cancel: 30, aim: 12, path: way(0.78, 5, 20) }],
    kata: { clip: 'Kata_FireBall', on: 'b1' },
  },
  'fire-lightning': {
    id: 'fire-lightning', name: 'Lightning', family: 'spark', code: 'F09', note: 'Drawn slowly, there at once. Too fast to step aside from.',
    cost: 30, cooldown: 6,
    plans: [{ clip: 'Fire_Lightning_Draw', frames: 70, rate: 1.9, marks: [['gather', 8], ['b1', 51]], cancel: 60, aim: 45 }],
    kata: { clip: 'Kata_Lightning', on: 'b1' },
  },
  'fire-combustion': {
    id: 'fire-combustion', name: 'Combustion', family: 'blaze', code: 'F10', note: 'A look, a breath, and the air bursts where they stand.',
    cost: 26, cooldown: 5,
    plans: [{ clip: 'Fire_Combustion_Blast', frames: 66, rate: 1.4, marks: [['gather', 10], ['b1', 29]], cancel: 48, aim: 23 }],
    kata: { clip: 'Kata_Charge_Fire_Loop', on: 'b1' },
  },
  'fire-hover': {
    id: 'fire-hover', name: 'Jet Hover', family: 'blaze', code: 'F11', note: 'Up on two jets, fire rained from above, and a hard landing.',
    cost: 26, cooldown: 6, stride: 0.75, strideTo: 'jetoff',
    plans: [{ clip: 'Fire_Jet_Hover', frames: 96, rate: 1.5, marks: [['b1', 13], ['b2', 40], ['jetoff', 68], ['b3', 77]], cancel: 83, aim: 60, path: [[1, 0, 0, 0, 0], [13, 0, 0, 0, 0], [26, 0, 0, 1.2, 0], [62, 0, 0, 1.2, 0], [77, 0, 0, 0, 0], [96, 0, 0, 0, 0]] }],
    kata: { clip: 'Kata_Fly_Jet_Loop', on: 'b1' },
  },
  'fire-barrage': {
    id: 'fire-barrage', name: 'Fire Barrage', family: 'blaze', code: 'F12', note: 'Three fists, a kick, a fist and a blast, without a breath between.',
    cost: 30, cooldown: 7, stride: 0.3,
    plans: [{ clip: 'Fire_Combo_Barrage', frames: 92, rate: 1.4, marks: [['b1', 9], ['b2', 15], ['b3', 22], ['b4', 34], ['b5', 50], ['b6', 63]], cancel: 74, aim: 62, path: way(1.3, 5, 64) }],
    kata: { clip: 'Kata_Barrage', on: 'b1' },
  },
  'fire-finisher': {
    id: 'fire-finisher', name: "Dragon's Breath", family: 'blaze', code: 'F13', note: 'Fists, a flying kick, and at the end the dragon itself.',
    cost: 40, cooldown: 11, armour: { from: 'gather', to: 'jetoff' },
    plans: [{
      clip: 'Fire_Finisher', frames: 100, rate: 1.5, cancel: 88, aim: 80, path: way(1.62, 8, 44),
      marks: [['b1', 9], ['b2', 15], ['lunge', 27], ['b3', 34], ['b4', 43], ['gather', 52], ['b5', 70], ['jetoff', 82]],
    }],
    kata: { clip: 'Kata_FireBall', on: 'b5' },
  },
  // ---- Fire: lightning (the other stance)
  'fire-static': {
    id: 'fire-static', name: 'Static Shield', family: 'spark', code: 'F15', note: 'Sparks race round you and take what they throw; then it all goes off at once.',
    cost: 18, cooldown: 4.5, stride: 0.4,
    plans: [{ clip: 'Fire_Shield_Disperse', frames: 60, rate: 1.3, marks: [['b1', 7], ['b2', 35]], cancel: 46, aim: 32 }],
    kata: { clip: 'Kata_FireWall', on: 'b1' },
  },
  'fire-chain': {
    id: 'fire-chain', name: 'Arc Flash', family: 'spark', code: 'F16', note: 'The heel draws a half circle, and lightning jumps across all of it.',
    cost: 16, cooldown: 2.4,
    plans: [{ clip: 'Fire_Arc_Sweep', frames: 46, rate: 1.1, marks: [['plant', 13], ['b1', 16], ['jetoff', 25]], cancel: 33, aim: 15 }],
    kata: { clip: 'Kata_SpinKick', on: 'b1' },
  },
  'fire-thunder': {
    id: 'fire-thunder', name: 'Thunderbolt', family: 'spark', code: 'F17', note: 'Called down on them out of a clear sky. No wall stops it, and no guard.',
    cost: 30, cooldown: 7,
    plans: [{ clip: 'Fire_Lightning_Charged', frames: 104, rate: 2.05, marks: [['gather', 10], ['gather', 46], ['b1', 70], ['jetoff', 80]], cancel: 84, aim: 64 }],
    kata: { clip: 'Kata_Lightning', on: 'b1' },
  },

  // ---- Air: gusts
  'air-push': {
    id: 'air-push', name: 'Gale Push', family: 'gust', code: 'A01', note: 'A wall of wind that sweeps them off their feet. Little harm, a long way.',
    cost: 14, cooldown: 2, stride: 0.55,
    plans: [{ clip: 'Air_Gale_Push', frames: 46, rate: 1.3, marks: [['gather', 9], ['b1', 26]], cancel: 34, aim: 25, path: way(0.45, 14, 28) }],
    kata: { clip: 'Kata_Gust', on: 'b1' },
  },
  'air-vacuum': {
    id: 'air-vacuum', name: 'Vacuum Pull', family: 'gust', code: 'A02', note: 'The air is gone between you: they come to you, like it or not.',
    cost: 14, cooldown: 3, stride: 0.35,
    plans: [{ clip: 'Air_Vacuum_Pull', frames: 52, rate: 1.2, marks: [['b1', 20]], cancel: 36, aim: 19 }],
    kata: { clip: 'Kata_AirThrow', on: 'b1' },
  },
  'air-blade': {
    id: 'air-blade', name: 'Wind Blade', family: 'gust', code: 'A03', note: 'A thin, fast edge of wind. Again: three more.',
    cost: 12, cooldown: 1.1, stride: 0.65,
    plans: [{ clip: 'Air_Wind_Blade', frames: 40, rate: 1.1, marks: [['b1', 16]], cancel: 25, aim: 15, path: way(0.55, 6, 18) }],
    kata: { clip: 'Kata_Chop', on: 'b1' },
  },
  'air-shield': {
    id: 'air-shield', name: 'Cyclone Shield', family: 'gust', code: 'A04', note: 'Wind whirls round you and takes what they throw; then it bursts outward.',
    cost: 18, cooldown: 4.5, stride: 0.4,
    plans: [{ clip: 'Air_Cyclone_Shield', frames: 70, rate: 1.25, marks: [['gather', 6], ['b1', 20], ['b2', 42], ['jetoff', 57]], cancel: 57, aim: 40 }],
    kata: { clip: 'Kata_AirWall', on: 'b1' },
  },
  // ---- Air: kicks and the way of the wind
  'air-crescent': {
    id: 'air-crescent', name: 'Crescent Kick', family: 'wind', code: 'A05', note: 'A high kick that sends its own wind on. Again: a snap to the back.',
    cost: 13, cooldown: 1.4,
    plans: [{ clip: 'Air_Crescent_Kick', frames: 54, rate: 1.4, marks: [['gather', 11], ['lunge', 16], ['b1', 25]], cancel: 40, aim: 23, combo: [28, 48], path: way(0.34, 14, 26) }],
    kata: { clip: 'Kata_FrontKick', on: 'b1' },
  },
  'air-butterfly': {
    id: 'air-butterfly', name: 'Butterfly Kick', family: 'wind', code: 'A06', note: 'Flat through the air with both legs. What runs along the ground passes below.',
    cost: 18, cooldown: 2.8,
    plans: [{ clip: 'Air_Butterfly_Kick', frames: 58, rate: 1.25, marks: [['lunge', 17], ['immune', 18], ['vulnerable', 23], ['b1', 24], ['b2', 28], ['down', 34]], cancel: 46, aim: 23, path: way(0.85, 17, 34, 0.8) }],
    kata: { clip: 'Kata_SpinKick', on: 'b1' },
  },
  'air-scooter': {
    id: 'air-scooter', name: 'Air Scooter', family: 'wind', code: 'A07', note: 'Ride a ball of wind: steer it, jump it, bowl them over with it.',
    cost: 18, cooldown: 5.5,
    plans: [{
      clip: 'Air_Scooter', then: [{ at: 49, clip: 'Air_Scooter', back: 48 }], frames: 97, rate: 1.35,
      marks: [['ride', 3], ['go', 8], ['brake', 74], ['down', 86]], cancel: 88, aim: 8,
    }],
    kata: { clip: 'Kata_Fly_Glide_Loop', on: 'ride' },
  },
  'air-double': {
    id: 'air-double', name: 'Flying Double Kick', family: 'wind', code: 'A08', note: 'A long leap and two feet, one after the other.',
    cost: 18, cooldown: 2.6,
    plans: [{ clip: 'Air_Flying_Double_Kick', frames: 58, rate: 1.2, marks: [['lunge', 16], ['b1', 20], ['b2', 27], ['down', 37]], cancel: 46, aim: 24, path: way(1.6, 16, 37, 0.9) }],
    kata: { clip: 'Kata_FlyKick', on: 'b1' },
  },
  // ---- Air: the storm
  'air-deflect': {
    id: 'air-deflect', name: 'Deflect Vortex', family: 'storm', code: 'A09', note: 'Catch what they throw in a whirl of air, and give it back.',
    cost: 13, cooldown: 2, stride: 0.45,
    plans: [{ clip: 'Air_Deflect_Vortex', frames: 48, rate: 1.1, marks: [['b1', 8], ['b2', 31]], cancel: 37, aim: 30 }],
    kata: { clip: 'Kata_AirWall', on: 'b1' },
  },
  'air-glide': {
    id: 'air-glide', name: 'Glider', family: 'storm', code: 'A10', note: 'Up on the wind, out of reach, and down again where you like.',
    cost: 16, cooldown: 5, stride: 1.15, strideTo: 'jetoff',
    plans: [{ clip: 'Air_Glider_Hover', frames: 73, rate: 1.15, marks: [['b1', 3], ['jetoff', 60], ['b2', 71]], cancel: 71, aim: 55 }],
    kata: { clip: 'Kata_Fly_Glide_Loop', on: 'b1' },
  },
  'air-leap': {
    id: 'air-leap', name: 'Wind Leap', family: 'storm', code: 'A11', note: 'A great leap over everything. Again in the air: dive on them.',
    cost: 15, cooldown: 2.8,
    plans: [{ clip: 'Air_Wind_Leap', frames: 52, rate: 1.25, marks: [['lunge', 14], ['immune', 15], ['vulnerable', 34], ['b1', 40]], cancel: 44, aim: 36, combo: [18, 44], path: way(3, 14, 40, 1.8) }],
    kata: { clip: 'Kata_FlyKick', on: 'b1' },
  },
  'air-tunnel': {
    id: 'air-tunnel', name: 'Wind Tunnel', family: 'storm', code: 'A12', note: 'A roaring tube of wind that pins them and drives them back.',
    cost: 24, cooldown: 5, stride: 0.25,
    plans: [{ clip: 'Air_Wind_Tunnel', frames: 76, rate: 1.35, marks: [['gather', 9], ['b1', 23], ['jetoff', 49]], cancel: 56, aim: 49, path: way(0.4, 12, 26) }],
    kata: { clip: 'Kata_AirThrow', on: 'b1' },
  },
  'air-hurricane': {
    id: 'air-hurricane', name: 'Hurricane', family: 'storm', code: 'A13', note: 'The whole sky, let loose on them.',
    cost: 40, cooldown: 12, armour: { from: 'lunge', to: 'b3' },
    plans: [{
      clip: 'Air_Hurricane_Finisher', frames: 124, rate: 1.65, cancel: 104, aim: 86, path: way(0.6, 60, 98, 1.6),
      marks: [['gather', 12], ['b1', 30], ['lunge', 60], ['b2', 72], ['b3', 87], ['jetoff', 98]],
    }],
    kata: { clip: 'Kata_Charge_Air_Loop', on: 'b3' },
  },
  // ---- Air: the open sky (the other stance)
  'air-volley': {
    id: 'air-volley', name: 'Blade Volley', family: 'sky', code: 'A14', note: 'Edges of wind from both hands, one after another.',
    cost: 17, cooldown: 2.6, stride: 0.45,
    plans: [{ clip: 'Air_Blade_Volley', frames: 62, rate: 1.3, marks: [['b1', 11], ['b2', 21], ['b3', 34]], cancel: 44, aim: 33, path: way(0.62, 6, 36) }],
    kata: { clip: 'Kata_Chop', on: 'b1' },
  },
  'air-wall': {
    id: 'air-wall', name: 'Wall of Wind', family: 'sky', code: 'A15', note: 'A standing storm: what flies at it is torn away, and who walks in is thrown out. Press again and it goes at them.',
    cost: 15, cooldown: 7,
    plans: [{ clip: 'Air_Cyclone_Shield', frames: 70, rate: 1.3, marks: [['gather', 6], ['b1', 20]], cancel: 38, aim: 18 }],
    kata: { clip: 'Kata_AirWall', on: 'b1' },
  },
  'air-cyclone': {
    id: 'air-cyclone', name: 'Cyclone', family: 'sky', code: 'A16', note: 'Once round, and the wind goes round with you: everyone near is off their feet.',
    cost: 18, cooldown: 3.4, stride: 0.35,
    plans: [{ clip: 'Air_Cyclone_Spin', frames: 60, rate: 1.9, marks: [['b1', 34], ['jetoff', 50]], cancel: 50, aim: 30, path: way(0.35, 20, 40) }],
    kata: { clip: 'Kata_Gust', on: 'b1' },
  },
  'air-updraft': {
    id: 'air-updraft', name: 'Updraft', family: 'sky', code: 'A17', note: 'The ground breathes out under them and up they go. No wall stops it, and no guard.',
    cost: 20, cooldown: 4.5, stride: 0.35,
    plans: [{ clip: 'Air_Updraft_Launch', frames: 56, rate: 1.15, marks: [['gather', 15], ['b1', 23]], cancel: 41, aim: 20, path: way(0.3, 14, 26) }],
    kata: { clip: 'Kata_AirThrow', on: 'b1' },
  },
}

// ---- what they do --------------------------------------------------------------------------------------------------

const jab: Act = { do: 'bolt', shape: 'jab', speed: 27, range: 10, r: 0.34, damage: 10, knock: 3, breaks: 12 }

export const FIRE_AIR: Record<FireAirId, FireAirMove> = {
  'fire-jabs': { role: 'fire.jab.l', acts: { b1: [jab] }, use: { hold: [2, 6], reach: [0.6, 10], like: 0.8, main: 'b1', from: 1, speed: 27, worth: 8 } },
  'fire-whip': {
    role: 'fire.whip',
    acts: { b1: [{ do: 'arc', reach: 5, half: 0.75, damage: 14, knock: 4, breaks: 14, size: 1 }], b2: [{ do: 'arc', reach: 5, half: 0.75, damage: 16, knock: 8, breaks: 18, size: 1.2 }] },
    use: { hold: [2.6, 4.4], reach: [0.8, 5], like: 0.9, main: 'b1', worth: 30 },
  },
  'fire-ball': {
    role: 'fire.ball',
    acts: { b1: [{ do: 'bolt', shape: 'ball', speed: 25, range: 28, r: 0.55, damage: 29, knock: 9, launch: 1.5, breaks: 44, blast: { r: 2.1, damage: 9, knock: 6 } }] },
    use: { hold: [5, 12], reach: [1.8, 18], like: 1, main: 'b1', from: 1.4, speed: 25, worth: 29, breaks: 44 },
  },
  'fire-wall': {
    role: 'fire.wall',
    acts: {
      b1: [{ do: 'wall', off: 2.2, half: 2.4, high: 2.6, hp: 130, secs: 6.5, every: 0.45, damage: 7, knock: 4 }],
      b2: [{ do: 'arc', reach: 4.6, half: 0.7, damage: 9, knock: 11, heavy: true, size: 1 }],
    },
    use: null,
  },
  'fire-roundhouse': {
    role: 'fire.roundhouse', close: { from: 'lunge', to: 'b1', max: 1.5, gap: 1.35 },
    acts: { b1: [{ do: 'hit', ahead: 1.35, r: 1.2, damage: 19, knock: 8, breaks: 30, size: 0.9 }] },
    use: { hold: [1.6, 3], reach: [0.5, 3.8], like: 1, main: 'b1', worth: 19 },
  },
  'fire-axe': {
    role: 'fire.axe', close: { from: 'lunge', to: 'b1', max: 1.8, gap: 1.35 },
    acts: {
      b1: [{ do: 'hit', ahead: 1.3, r: 1.15, damage: 17, knock: 3, breaks: 60, size: 0.9 }],
      b2: [{ do: 'ring', r: 2.7, ahead: 1.3, low: true, damage: 12, knock: 6, launch: 5, breaks: 30, size: 1.3 }],
    },
    use: { hold: [1.8, 3.4], reach: [0.5, 4.2], like: 0.9, main: 'b1', worth: 29 },
  },
  'fire-dash': {
    role: 'fire.dash', close: { from: 'lunge', to: 'down', max: 6.5, gap: 1.5 },
    acts: { b1: [{ do: 'hit', ahead: 1.4, r: 1.2, damage: 19, knock: 11, launch: 2, breaks: 34, size: 1 }] },
    use: { hold: [4, 6.5], reach: [2.4, 7.8], like: 0.9, main: 'b1', worth: 19 },
  },
  'fire-spin': {
    role: 'fire.kick', close: { from: 'lunge', to: 'b1', max: 2.2, gap: 1.4 }, fly: true,
    acts: { b1: [{ do: 'arc', reach: 2.7, half: 1.7, damage: 23, knock: 12, launch: 2, breaks: 36, size: 1.2 }] },
    use: { hold: [2, 3.8], reach: [0.5, 4.7], like: 0.9, main: 'b1', worth: 23 },
  },
  'fire-arc': {
    role: 'fire.arc.r',
    acts: { b1: [{ do: 'bolt', shape: 'crescent', speed: 21, range: 15, r: 0.85, damage: 25, knock: 9, launch: 2, breaks: 34 }] },
    use: { hold: [3.5, 9], reach: [1.2, 14], like: 0.9, main: 'b1', from: 1.4, speed: 21, worth: 25, breaks: 34 },
  },
  'fire-static': {
    role: 'fire.shield',
    acts: { b1: [{ do: 'shield', r: 1.3, hp: 110 }], b2: [{ do: 'ring', r: 3.3, damage: 15, knock: 11, launch: 2, heavy: true, breaks: 30, size: 1.3 }] },
    use: null,
  },
  'fire-chain': {
    role: 'fire.arc.l',
    acts: { b1: [{ do: 'arc', reach: 4.8, half: 1.25, damage: 25, knock: 6, heavy: true, breaks: 24, size: 1.2 }] },
    use: { hold: [2.2, 4.2], reach: [0.6, 5], like: 1.1, main: 'b1', worth: 25 },
  },
  'fire-thunder': {
    role: 'fire.lightning.charged',
    acts: { b1: [{ do: 'at', near: 2, far: 13, r: 1.5, under: true, damage: 30, knock: 5, launch: 4, size: 1.5 }] },
    use: { hold: [5, 11], reach: [2.4, 12.5], like: 0.6, least: 0.45, main: 'b1', worth: 28, breaks: Infinity },
  },
  'fire-lightning': {
    role: 'fire.lightning',
    acts: { b1: [{ do: 'stream', shape: 'lightning', len: 24, r: 0.45, tick: 9, secs: 0.24, damage: 38, knock: 9, breaks: 80 }] },
    use: { hold: [6, 13], reach: [3, 22], like: 0.9, least: 0.45, main: 'b1', worth: 36, breaks: 60 },
  },
  'fire-combustion': {
    role: 'fire.combustion',
    acts: { b1: [{ do: 'at', near: 2.4, far: 15, r: 2.4, damage: 35, knock: 12, launch: 5, breaks: 80, size: 1.7 }] },
    use: { hold: [5, 11], reach: [2.6, 14.5], like: 0.8, least: 0.4, main: 'b1', worth: 30, breaks: 80 },
  },
  'fire-hover': {
    role: 'fire.hover', fly: true,
    acts: {
      b1: [{ do: 'ring', r: 2.3, low: true, damage: 9, knock: 9, size: 1 }],
      b2: [{ do: 'bolt', shape: 'ball', speed: 20, range: 20, r: 0.42, y: 2.2, fan: [-0.07, 0.07], damage: 14, knock: 6, breaks: 26, blast: { r: 1.6, damage: 6, knock: 4 } }],
      b3: [{ do: 'ring', r: 3, low: true, damage: 16, knock: 10, launch: 4, breaks: 30, size: 1.4 }],
    },
    use: { hold: [3, 8], reach: [0.8, 11], like: 0.82, main: 'b2', from: 1.4, speed: 20, worth: 28 },
  },
  'fire-barrage': {
    role: 'fire.barrage',
    acts: {
      b1: [jab], b2: [jab], b3: [jab],
      b4: [{ do: 'arc', reach: 2.8, half: 0.9, damage: 12, knock: 3, heavy: true, breaks: 20, size: 1 }],
      b5: [jab],
      b6: [{ do: 'bolt', shape: 'ball', speed: 24, range: 18, r: 0.6, damage: 20, knock: 13, launch: 3, breaks: 40, blast: { r: 2, damage: 8, knock: 6 } }],
    },
    use: { hold: [2, 5], reach: [0.8, 8], like: 0.7, least: 0.4, main: 'b1', from: 1, speed: 27, worth: 50 },
  },
  'fire-finisher': {
    role: 'fire.finisher', close: { from: 'lunge', to: 'b3', max: 2.4, gap: 1.4 },
    acts: {
      b1: [jab], b2: [jab],
      b3: [{ do: 'hit', ahead: 1.4, r: 1.3, damage: 14, knock: 5, breaks: 34, size: 1 }],
      b4: [{ do: 'ring', r: 2.6, low: true, damage: 8, knock: 5, launch: 2, size: 1.2 }],
      b5: [{ do: 'stream', shape: 'breath', len: 10, r: 0.95, tick: 0.055, damage: 7, knock: 4.5, breaks: 12 }],
    },
    use: { hold: [2, 5], reach: [0.8, 8], like: 0.6, least: 0.55, main: 'b1', from: 1, speed: 27, worth: 70 },
  },

  'air-push': {
    role: 'air.push',
    acts: { b1: [{ do: 'bolt', shape: 'gust', speed: 19, range: 13, r: 1.15, damage: 12, knock: 18, launch: 3, heavy: true, breaks: 26 }] },
    use: { hold: [2.5, 7], reach: [0.8, 12], like: 0.9, main: 'b1', from: 1.4, speed: 19, worth: 14, breaks: 26 },
  },
  'air-vacuum': {
    role: 'air.vacuum',
    acts: { b1: [{ do: 'arc', reach: 12, half: 0.28, damage: 8, knock: -15, launch: 1.5, heavy: true, size: 1 }] },
    use: { hold: [5, 10], reach: [3.5, 11.5], like: 0.7, main: 'b1', worth: 14 },
  },
  'air-blade': {
    role: 'air.blade',
    acts: { b1: [{ do: 'bolt', shape: 'blade', speed: 29, range: 24, r: 0.5, damage: 18, knock: 5, breaks: 26 }] },
    use: { hold: [4, 11], reach: [1.2, 18], like: 1, main: 'b1', from: 1.4, speed: 29, worth: 19, breaks: 26 },
  },
  'air-shield': {
    role: 'air.shield',
    acts: { b1: [{ do: 'shield', r: 1.35, hp: 120 }], jetoff: [{ do: 'ring', r: 3.2, damage: 10, knock: 13, launch: 2, heavy: true, size: 1.2 }] },
    use: null,
  },
  'air-crescent': {
    role: 'air.crescent', close: { from: 'lunge', to: 'b1', max: 1.3, gap: 1.35 },
    acts: {
      b1: [
        { do: 'hit', ahead: 1.3, r: 1.15, damage: 14, knock: 5, breaks: 22, size: 0.9 },
        { do: 'bolt', shape: 'crescent', speed: 20, range: 8, r: 0.6, damage: 9, knock: 6, breaks: 14 },
      ],
    },
    use: { hold: [1.6, 3.4], reach: [0.5, 7], like: 0.9, main: 'b1', from: 2.4, speed: 20, worth: 19 },
  },
  'air-butterfly': {
    role: 'air.butterfly', close: { from: 'lunge', to: 'b1', max: 2.6, gap: 1.3 }, fly: true,
    acts: {
      b1: [{ do: 'hit', ahead: 1.3, r: 1.25, damage: 11, knock: 2, heavy: true, breaks: 20, size: 0.8 }],
      b2: [{ do: 'hit', ahead: 1.5, r: 1.3, damage: 16, knock: 11, launch: 2, breaks: 26, size: 1 }],
    },
    use: { hold: [2, 4.2], reach: [0.6, 5], like: 0.9, main: 'b1', worth: 27 },
  },
  'air-scooter': { role: 'air.scooter', acts: {}, use: { hold: [6, 9], reach: [4.5, 12], like: 0.7, least: 0.42, main: 'go', from: 1.9, speed: 10.5, worth: 16, breaks: 40 } },
  'air-double': {
    role: 'air.double', close: { from: 'lunge', to: 'b1', max: 4, gap: 1.35 }, fly: true,
    acts: {
      b1: [{ do: 'hit', ahead: 1.35, r: 1.2, damage: 12, knock: 2, heavy: true, breaks: 22, size: 0.8 }],
      b2: [{ do: 'hit', ahead: 1.6, r: 1.35, damage: 16, knock: 14, launch: 2.5, breaks: 30, size: 1.1 }],
    },
    use: { hold: [3, 5.4], reach: [0.8, 6.4], like: 1, main: 'b1', worth: 28 },
  },
  'air-deflect': {
    role: 'air.deflect',
    acts: {
      b1: [{ do: 'shield', r: 1.25, hp: 110 }],
      b2: [{ do: 'return', damage: 12, knock: 10, breaks: 24, share: 0.6, most: 26, speed: 24, range: 18, r: 0.8 }],
    },
    use: { hold: [3, 7], reach: [1, 12], like: 0.35, main: 'b2', from: 1.4, speed: 24, worth: 12 },
  },
  'air-glide': {
    role: 'air.glide', hold: { up: 2.6, from: 'b1', to: 'jetoff' },
    acts: {
      b1: [{ do: 'ring', r: 2.4, low: true, damage: 6, knock: 10, heavy: true, size: 0.9 }],
      b2: [{ do: 'ring', r: 2.6, low: true, damage: 10, knock: 9, launch: 2, heavy: true, size: 1.1 }],
    },
    use: null,
  },
  'air-leap': {
    role: 'air.leap', close: { from: 'lunge', to: 'b1', max: 6, gap: 1.6 }, fly: true,
    acts: { b1: [{ do: 'ring', r: 2.6, low: true, damage: 12, knock: 9, launch: 3, heavy: true, breaks: 16, size: 1.1 }] },
    use: { hold: [4, 7], reach: [2.5, 8], like: 0.7, main: 'b1', low: true, worth: 12 },
  },
  'air-tunnel': {
    role: 'air.tunnel',
    acts: { b1: [{ do: 'stream', shape: 'wind', len: 12, r: 0.9, tick: 0.09, damage: 5, knock: 4.6, breaks: 9 }] },
    use: { hold: [3, 8], reach: [0.8, 11.5], like: 0.8, main: 'b1', from: 1, speed: 45, worth: 32, breaks: 40 },
  },
  'air-volley': {
    role: 'air.volley',
    acts: {
      b1: [{ do: 'bolt', shape: 'blade', speed: 28, range: 22, r: 0.45, damage: 9, knock: 3, breaks: 14 }],
      b2: [{ do: 'bolt', shape: 'blade', speed: 28, range: 22, r: 0.45, damage: 9, knock: 3, breaks: 14 }],
      b3: [{ do: 'bolt', shape: 'blade', speed: 28, range: 22, r: 0.55, fan: [-0.09, 0.09], damage: 9, knock: 6, breaks: 14 }],
    },
    use: { hold: [4, 10], reach: [1.2, 16], like: 0.8, main: 'b1', from: 1.4, speed: 28, worth: 27, breaks: 28 },
  },
  'air-wall': { role: 'air.shield', acts: { b1: [{ do: 'wall', off: 2.2, half: 2.5, high: 2.7, hp: 115, secs: 6.5, every: 0.5, damage: 4, knock: 10 }] }, use: null },
  'air-cyclone': {
    role: 'air.cyclone',
    acts: { b1: [{ do: 'ring', r: 4.1, damage: 23, knock: 9, launch: 6.5, breaks: 34, size: 1.6 }] },
    use: { hold: [1.4, 3.8], reach: [0.4, 4.2], like: 1.15, main: 'b1', worth: 23 },
  },
  'air-updraft': {
    role: 'air.updraft',
    acts: { b1: [{ do: 'at', near: 1.2, far: 9, r: 1.35, under: true, damage: 22, knock: 2, launch: 9, size: 1.3 }] },
    use: { hold: [3, 7.5], reach: [1, 9], like: 0.6, least: 0.35, main: 'b1', worth: 22, breaks: Infinity },
  },
  'air-hurricane': {
    role: 'air.hurricane', fly: true,
    acts: {
      b1: [{ do: 'ring', r: 3.4, damage: 12, knock: 12, launch: 3, heavy: true, size: 1.5 }],
      b2: [{ do: 'arc', reach: 11, half: 0.5, damage: 6, knock: -8, heavy: true, size: 1 }],
      b3: [{ do: 'twister', speed: 8.5, turn: 1.7, secs: 2.6, r: 1.9, every: 0.34, damage: 11, knock: 3, launch: 4.5, breaks: 22, heavy: true }],
    },
    use: { hold: [4, 9], reach: [1.5, 13], like: 0.96, least: 0.5, main: 'b3', from: 1.6, speed: 8.5, worth: 50, breaks: 60 },
  },
}

// ---- pressed again: the follow-ups ----------------------------------------------------------------------------------

export const FIRE_AIR_FOLLOW: Partial<Record<FireAirId, FireAirFollow>> = {
  'fire-jabs': {
    name: 'Flame Cross', note: 'The other fist, with the hip behind it.', role: 'fire.jab.r', main: 'b1', near: 9, from: 1, speed: 27, reach: 10, breaks: 14,
    plan: { clip: 'Fire_Jab_Right', frames: 28, rate: 1.1, marks: [['b1', 11]], cancel: 18, aim: 11, cost: 7, path: way(0.34, 4, 14) },
    acts: { b1: [{ do: 'bolt', shape: 'jab', speed: 27, range: 10, r: 0.36, damage: 14, knock: 7, breaks: 14 }] },
  },
  'fire-whip': {
    name: 'Rising Arc', note: 'The lash comes up as a blade of fire.', role: 'fire.arc.r', main: 'b1', near: 10, from: 1.4, speed: 20, reach: 13, breaks: 30,
    plan: { clip: 'Fire_Arc_Rising', frames: 44, rate: 1.1, marks: [['b1', 13], ['jetoff', 19]], cancel: 33, aim: 12, cost: 12, path: way(0.78, 5, 20) },
    acts: { b1: [{ do: 'bolt', shape: 'crescent', speed: 20, range: 13, r: 0.75, damage: 22, knock: 9, launch: 4, breaks: 30 }] },
  },
  'fire-ball': {
    name: 'Sweeping Arc', note: 'Fire along the ground, wide to both sides. Jump it.', role: 'fire.arc.l', main: 'b1', near: 9, from: 1.4, speed: 17, reach: 11, breaks: 22, low: true,
    plan: { clip: 'Fire_Arc_Sweep', frames: 46, rate: 1.15, marks: [['plant', 13], ['b1', 16], ['jetoff', 25]], cancel: 34, aim: 15, cost: 12 },
    acts: { b1: [{ do: 'bolt', shape: 'crescent', speed: 17, range: 11, r: 0.7, y: 0.45, fan: [-0.42, 0, 0.42], damage: 15, knock: 7, breaks: 22 }] },
  },
  'fire-wall': {
    name: 'Flame Dispersal', note: 'A shield of fire, thrown outward: the wall goes with it.', role: 'fire.shield', main: 'b2', near: 9, from: 1.8, speed: 14, reach: 14, breaks: 40,
    plan: { clip: 'Fire_Shield_Disperse', frames: 60, rate: 1.4, marks: [['b1', 7], ['b2', 35]], cancel: 44, aim: 32, cost: 14 },
    acts: {
      b1: [{ do: 'shield', r: 1.25, hp: 70 }],
      b2: [{ do: 'ring', r: 3.6, damage: 17, knock: 12, launch: 2, breaks: 40, size: 1.5 }, { do: 'drive', speed: 14, run: 14, damage: 20, knock: 12, launch: 2, breaks: 40 }],
    },
  },
  'fire-roundhouse': {
    name: 'Spinning Heel', note: 'Round again, and the heel this time.', role: 'fire.heel', main: 'b1', near: 4, from: 0, speed: 99, reach: 3.6, breaks: 40,
    close: { from: 'lunge', to: 'b1', max: 1.8, gap: 1.35 },
    plan: { clip: 'Fire_Spinning_Heel_Kick', frames: 54, rate: 1.3, marks: [['lunge', 11], ['b1', 20], ['down', 33]], cancel: 41, aim: 18, cost: 12, path: way(0.34, 8, 22) },
    acts: { b1: [{ do: 'arc', reach: 2.8, half: 1.1, damage: 25, knock: 13, launch: 2, breaks: 40, size: 1.2 }] },
  },
  'fire-dash': {
    name: 'Tornado Kick', note: 'Off the same leg, up and all the way round.', role: 'fire.tornado', main: 'b1', near: 5, from: 0, speed: 99, reach: 4.4, breaks: 44,
    close: { from: 'lunge', to: 'b1', max: 2.2, gap: 1.35 }, fly: true,
    plan: { clip: 'Fire_Tornado_Kick', frames: 64, rate: 1.45, marks: [['lunge', 19], ['b1', 29], ['b2', 37]], cancel: 47, aim: 27, cost: 14, path: way(1.05, 19, 37, 0.8) },
    acts: {
      b1: [{ do: 'arc', reach: 2.9, half: 1.4, damage: 25, knock: 11, launch: 3, breaks: 44, size: 1.3 }],
      b2: [{ do: 'ring', r: 2.3, low: true, damage: 8, knock: 5, size: 1 }],
    },
  },
  'fire-spin': {
    name: 'Low Sweep', note: 'Down at once and round at the ankles. Jump it.', role: 'fire.sweep', main: 'b2', near: 3.4, from: 0, speed: 99, reach: 3.2, breaks: 20, low: true,
    plan: { clip: 'Fire_Low_Sweep_Kick', frames: 50, rate: 1.35, marks: [['b1', 11], ['b2', 19], ['jetoff', 28]], cancel: 36, aim: 15, cost: 9 },
    acts: { b2: [{ do: 'ring', r: 2.7, low: true, damage: 16, knock: 4, launch: 6, breaks: 20, size: 1.1 }] },
  },
  'fire-lightning': {
    name: 'Charged Lightning', note: 'All of it, drawn from the sky.', role: 'fire.lightning.charged', main: 'b1', near: 20, from: 0, speed: 99, reach: 24, breaks: 110,
    plan: { clip: 'Fire_Lightning_Charged', frames: 104, rate: 1.65, marks: [['gather', 10], ['gather', 46], ['b1', 70], ['jetoff', 80]], cancel: 88, aim: 64, cost: 30 },
    acts: { b1: [{ do: 'stream', shape: 'lightning', len: 26, r: 0.7, tick: 9, secs: 0.4, damage: 32, knock: 15, launch: 4, breaks: 110 }] },
  },

  'air-push': {
    name: 'Cyclone Spin', note: 'Round with it: the wind takes everyone near off their feet.', role: 'air.cyclone', main: 'b1', near: 4.4, from: 0, speed: 99, reach: 4.6, breaks: 34,
    plan: { clip: 'Air_Cyclone_Spin', frames: 60, rate: 1.95, marks: [['b1', 34], ['jetoff', 50]], cancel: 52, aim: 30, cost: 14, path: way(0.35, 20, 40) },
    acts: { b1: [{ do: 'ring', r: 4.1, damage: 18, knock: 9, launch: 7, breaks: 34, size: 1.6 }] },
  },
  'air-vacuum': {
    name: 'Updraft', note: 'As they arrive, the ground breathes out under them.', role: 'air.updraft', main: 'b1', near: 9, from: 0, speed: 99, reach: 9, breaks: 0,
    plan: { clip: 'Air_Updraft_Launch', frames: 56, rate: 1.35, marks: [['gather', 15], ['b1', 23]], cancel: 41, aim: 20, cost: 14, path: way(0.3, 14, 26) },
    acts: { b1: [{ do: 'at', near: 1.2, far: 8.5, r: 1.25, under: true, damage: 18, knock: 2, launch: 9, size: 1.3 }] },
  },
  'air-blade': {
    name: 'Blade Volley', note: 'Three more edges of wind, one after another.', role: 'air.volley', main: 'b1', near: 14, from: 1.4, speed: 29, reach: 22, breaks: 45,
    plan: { clip: 'Air_Blade_Volley', frames: 62, rate: 1.35, marks: [['b1', 11], ['b2', 21], ['b3', 34]], cancel: 44, aim: 33, cost: 16, path: way(0.62, 6, 36) },
    acts: {
      b1: [{ do: 'bolt', shape: 'blade', speed: 29, range: 22, r: 0.45, damage: 11, knock: 4, breaks: 15 }],
      b2: [{ do: 'bolt', shape: 'blade', speed: 29, range: 22, r: 0.45, damage: 11, knock: 4, breaks: 15 }],
      b3: [{ do: 'bolt', shape: 'blade', speed: 29, range: 22, r: 0.55, fan: [-0.09, 0.09], damage: 11, knock: 7, breaks: 15 }],
    },
  },
  'air-crescent': {
    name: 'Back Snap Kick', note: 'Half a turn, and the heel straight out behind.', role: 'air.snap', main: 'b1', near: 4, from: 0, speed: 99, reach: 3.8, breaks: 34,
    close: { from: 'lunge', to: 'b1', max: 1.6, gap: 1.3 },
    plan: { clip: 'Air_Back_Snap_Kick', frames: 50, rate: 1.25, marks: [['lunge', 5], ['b1', 19]], cancel: 34, aim: 16, cost: 10, path: way(0.1, 5, 19) },
    acts: { b1: [{ do: 'hit', ahead: 1.5, r: 1.25, damage: 21, knock: 14, launch: 1.5, breaks: 34, size: 1.1 }] },
  },
  'air-butterfly': {
    name: 'Tornado Sweep', note: 'On one hand, legs round, and the wind rises with them.', role: 'air.sweep', main: 'b1', near: 4, from: 0, speed: 99, reach: 3.4, breaks: 24, low: true,
    plan: { clip: 'Air_Tornado_Sweep_Kick', frames: 62, rate: 1.4, marks: [['plant', 13], ['b1', 16], ['b2', 34], ['b3', 40]], cancel: 49, aim: 14, cost: 13 },
    acts: {
      b1: [{ do: 'ring', r: 2.6, low: true, damage: 10, knock: 1.5, launch: 4, heavy: true, breaks: 24, size: 1 }],
      b3: [{ do: 'ring', r: 3, damage: 15, knock: 9, launch: 7.5, breaks: 20, size: 1.5 }],
    },
  },
  'air-deflect': {
    name: 'Spiral Counter', note: 'Caught, wound up, and sent back as a drill of wind.', role: 'air.spiral', main: 'b3', near: 12, from: 1.4, speed: 27, reach: 18, breaks: 36,
    plan: { clip: 'Air_Spiral_Counter', frames: 56, rate: 1.35, marks: [['b1', 8], ['b2', 16], ['b3', 27]], cancel: 36, aim: 26, cost: 12, path: way(0.36, 14, 28) },
    acts: {
      b1: [{ do: 'shield', r: 1.25, hp: 90 }],
      b3: [{ do: 'return', damage: 20, knock: 13, launch: 2, breaks: 36, share: 0.6, most: 26, speed: 27, range: 18, r: 0.7 }],
    },
  },
  'air-wall': {
    name: 'Rolling Storm', note: 'A push with both hands, and the whole wall is on its way.', role: 'air.push', main: 'b1', near: 9, from: 1.8, speed: 15, reach: 14, breaks: 36,
    plan: { clip: 'Air_Gale_Push', frames: 46, rate: 1.4, marks: [['gather', 9], ['b1', 26]], cancel: 34, aim: 25, cost: 13, path: way(0.45, 14, 28) },
    acts: { b1: [{ do: 'drive', speed: 15, run: 14, damage: 16, knock: 19, launch: 4, heavy: true, breaks: 36 }] },
  },
  'air-leap': {
    name: 'Dive Slam', note: 'From the top of the leap, straight down.', role: 'air.slam', main: 'b1', near: 7, from: 0, speed: 99, reach: 4.6, breaks: 40, low: true,
    close: { from: 'lunge', to: 'b1', max: 4.5, gap: 0.9 }, fly: true,
    plan: { clip: 'Air_Dive_Slam', frames: 60, rate: 1.6, marks: [['lunge', 14], ['b1', 41]], cancel: 51, aim: 38, cost: 16, path: way(1.1, 14, 41, 2) },
    acts: { b1: [{ do: 'ring', r: 3.7, low: true, damage: 27, knock: 11, launch: 5, breaks: 40, size: 1.8 }] },
  },
}

export const isFireAir = (id: string): id is FireAirId => Object.prototype.hasOwnProperty.call(FIRE_AIR, id)

/** Everything a full hit of a list of acts does (for the brain, the tests and the docs). */
export function actsDamage(acts: Acts): number {
  let n = 0
  for (const list of Object.values(acts)) for (const a of list ?? []) if ('damage' in a && a.do !== 'wall') n += a.damage
  return n
}

