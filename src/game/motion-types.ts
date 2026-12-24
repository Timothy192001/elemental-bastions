/**
 * What the parts of the 100-clip motion library say to each other (types only, nothing runs here):
 *
 *   manifest + GLB packs --> MotionLibrary (a clip for every role) --> MotionGraph (what the body does now) --> Pose
 *        motion-manifest.ts       motion-library.ts                          motion-graph.ts              motion-body.ts
 *
 * Space: a figure's own space is x = its left, y = up, z = the way it faces; yaw turns about y, + = toward its left.
 */
import type { ClipFeet, PoseClip } from './motion-clip.ts'
import type { Pose } from './motion-pose.ts'
import type { Bend, ExtraId, RoleId } from './motion-roles.ts'
import type { RigRest } from './motion-rig.ts'

// ---- clips -------------------------------------------------------------------------------------------------

/** Something an animator marked in a clip: the frame an effect leaves the hand, a foot stamps, water freezes. */
export interface ClipMark {
  /** seconds from the clip's start */
  t: number
  name: string
}

/** One playable clip and everything known about it. All times are seconds from its start. */
export interface MotionClip {
  /** the role it plays, null for a clip that is only ever asked for by its own name */
  role: RoleId | null
  clip: PoseClip
  /** pack: from character-forge's packs · character: came inside the character's own GLB · game: one the game already
   *  had · made: worked out from others (mirrored, turned, cut, posed by numbers) */
  from: 'pack' | 'character' | 'game' | 'made'
  feet: ClipFeet
  /** the marks the export names, in order (never empty for a move: the strike stands in) */
  fx: readonly ClipMark[]
  /** while the blow can land */
  hit: readonly [number, number] | null
  /** from when on something else may take over (until: usually the end) */
  cancel: readonly [number, number] | null
  /** while pressing again goes on to the next in a combo */
  combo: readonly [number, number] | null
  stamina: number | null
  cooldown: number | null
  /** how hard the blow is felt, where the export says so: camera shake (0..1), seconds the picture holds still */
  shake?: number | null
  hitStop?: number | null
  /** the part that is kept up for as long as the game wants (a guard that came as one raise-and-lower), and the part the
   *  game's own time is for (a dodge, a fall): motion-fit.ts */
  hold?: readonly [number, number] | null
  go?: readonly [number, number] | null
  /** the moment that matters most: the first effect, else when the hand or foot reaches furthest */
  strike: number
}

/** A clip for every one of the 100 roles, always: the export's where there is one, else the best stand-in. */
export interface MotionLibrary {
  /** the body the clips were fitted to */
  readonly rest: RigRest
  get(role: RoleId): MotionClip
  /** any clip by its own name (the bending moves `Bend_*`, the game's `Kata_*`), or null */
  named(name: string): MotionClip | null
  /** the role is played by an exported clip, not a stand-in */
  real(role: RoleId): boolean
  /** a clip an export brought beside the 100 (`EXTRAS` in motion-roles.ts), cut to what the game does with it, or null */
  extra(id: ExtraId): MotionClip | null
  /** counts goes up when clips are added (a pack arrives late): whoever keeps a MotionClip should ask again */
  readonly version: number
}

// ---- what the game wants of a body -------------------------------------------------------------------------

/** A move on the game's own clock: the body shows this clip at this second (the game never asks the body what time it is). */
export interface MoveShow {
  /** a role, or a clip's own name */
  clip: string
  /** seconds into the clip */
  t: number
  /** changes with every new move, so the same one twice in a row starts afresh */
  serial: number
  /** how much of the legs the move gives back while the figure is carried along (0 = its own planted feet, 1 = all) */
  legs: number
  /** metres the whole body is held above its floor */
  lift: number
}

/** One tick of a body, in the figure's own space. */
export interface MotionInput {
  /** how fast it really goes over the ground (m/s): to its left, forward */
  vx: number
  vz: number
  /** where it wants to go (each -1..1; length 0 = stand): starts, stops and pivots are read from this */
  wishX: number
  wishZ: number
  sprint: boolean
  grounded: boolean
  /** height above the ground (m), and how fast it rises (m/s) */
  y: number
  vy: number
  bend: Bend
  /** 0 = at ease .. 1 = ready to fight */
  ready: number
  guard: boolean
  /** bending the knees to jump: about to leave the ground */
  crouch?: boolean
  /** at home, nobody to fight (the city): it stands and walks at ease, tall, and starts and stops without a lunge */
  calm?: boolean
  /** the direction to look, against the way the body faces (radians; + = left, + = up) */
  lookYaw: number
  lookPitch: number
  /** the move under way, or null */
  move: MoveShow | null
}

/** The figure's place in the world, for keeping feet where they stand. `ground` gives the ground's height. */
export interface MotionPlace {
  x: number
  y: number
  z: number
  yaw: number
  ground: (x: number, z: number) => number
}

export type HitSide = 'front' | 'back' | 'left' | 'right'

/** Something that happens to a body all at once; the graph times it itself. */
export type MotionEvent =
  | { kind: 'hit'; side: HitSide; /** 0..1 */ strength: number }
  | { kind: 'knockback'; /** seconds it should take */ seconds?: number }
  /** the fall, `lie` seconds on the ground, then the kip-up. `seconds`: from the blow until it stands again (the end of the
   *  fall, which only lies there, is cut so that the kip-up is done by then) */
  | { kind: 'knockdown'; lie: number; seconds?: number }
  /** a blow that threw it off its feet: it hangs in the air until it lands */
  | { kind: 'flung' }
  /** a blow on the guard; `parry`: turned away with a gesture of its own */
  | { kind: 'blocked'; side: HitSide; strength: number; parry?: boolean }
  | { kind: 'evade'; role: RoleId; seconds?: number }
  | { kind: 'jump'; /** the second jump in the air */ again?: boolean; /** ... turned over by the body itself (captain.ts): its own clip is not wanted */ flip?: boolean }
  | { kind: 'land'; /** m/s */ fall: number; roll?: boolean }
  /** any role once, whole body or only from the waist up */
  | { kind: 'play'; role: RoleId | ExtraId; upper?: boolean; seconds?: number }
  | { kind: 'die' }
  | { kind: 'reset' }

export interface MotionGraph {
  /** the finished pose of this tick (feet planted, look applied) */
  readonly pose: Pose
  /** how high the figure is held by its own clip (m), on top of where the game puts it */
  readonly lift: number
  /** what it is doing, for tests and the lab: `idle`, `loco`, `start`, `stop`, `pivot`, `air`, `move:earth.wall`... */
  readonly state: string
  /** how much the arms only hang and swing now (0..1): somebody at ease (arm-bend.ts) */
  readonly loose: number
  /** the clip that leads the upper body this tick, and its second (effects an export marks go off by this) */
  readonly shown: { clip: MotionClip | null; t: number }
  /** how far the body's own travel should carry the figure this tick, in its own space: left, up, forward (m), yaw.
   *  Only for clips the graph times itself; the game may use it or not. */
  readonly step: Float32Array
  event(e: MotionEvent): void
  update(dt: number, input: MotionInput, place: MotionPlace): void
  /** the clips changed: look every one of them up again */
  refresh(): void
}

// ---- the export --------------------------------------------------------------------------------------------

/** One clip as the manifest describes it. Everything but the name may be missing. */
export interface ManifestClip {
  /** the exact animation name inside the GLB */
  name: string
  role: RoleId | null
  /** the GLB it is in, against the manifest's folder; null = whichever has it */
  file: string | null
  /** seconds; null = as long as the animation */
  seconds: number | null
  loop: boolean | null
  /** the whole clip's travel in the figure's own space: left, up, forward (m), yaw (radians) */
  travel: readonly [number, number, number, number] | null
  fx: readonly ClipMark[]
  hit: readonly [number, number] | null
  cancel: readonly [number, number] | null
  combo: readonly [number, number] | null
  stamina: number | null
  cooldown: number | null
  shake?: number | null
  hitStop?: number | null
  /** while the clip itself holds a blow off (a guard raised and lowered again in one clip) */
  hold?: readonly [number, number] | null
}

export interface ManifestCharacter {
  /** short id: `v68`, `earth`, `fire` */
  id: string
  name: string
  file: string
  /** what it bends (any number of them), empty = whoever wants it */
  bends: readonly Bend[]
  /** it wears no clothes of its own yet, only a training suit */
  plain?: boolean
}

export interface Manifest {
  fps: number
  clips: readonly ManifestClip[]
  characters: readonly ManifestCharacter[]
  /** the GLBs that hold clips */
  packs: readonly string[]
  /** plain lines about anything that was left out or guessed */
  notes: readonly string[]
}
