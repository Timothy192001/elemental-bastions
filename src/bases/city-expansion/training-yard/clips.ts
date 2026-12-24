// Which of the game's own movements the yard's soldiers use (pure). Every clip is motion capture or a hand-made move the
// game already ships (public/models), so elbows, knees, weight and feet are a real body's.
import type { FactionId } from '../../core/index.ts'

export type ClipId =
  | 'idle' | 'guard' | 'form' | 'cast' | 'rest' | 'walk' | 'walkBack' | 'jog'
  | 'swordIdle' | 'cutA' | 'cutARest' | 'cutB' | 'cutBRest' | 'cutC' | 'parry'
  | 'shieldGuard' | 'shove'
  | 'jump' | 'frontFlip' | 'backFlip' | 'flipLeft' | 'flipRight' | 'flyingKick' | 'spin'

/** How the fingers are held where a clip does not say so itself. */
export type Hold = 'relaxed' | 'loose' | 'fist' | 'palm' | 'grip'

export interface ClipSpec {
  /** The clip's name in the motion library; per faction where they differ. */
  source: string | Readonly<Record<FactionId, string>>
  /** Seconds it lasts, as shipped (the loader reads the real length; tests and plans use this). */
  seconds: number | Readonly<Record<FactionId, number>>
  loop: boolean
  hold: Hold
  /** Metres it carries the body: forward, left. Loops: per turn of the loop, for walking feet that do not slide. */
  travel?: readonly [forward: number, left: number]
  /** The body leaves the ground by an arc of the plan's, not the clip's. */
  air?: boolean
}

const by = <T>(stone: T, flame: T, gale: T, tide: T): Readonly<Record<FactionId, T>> => ({ stone, flame, gale, tide })

export const CLIPS: Readonly<Record<ClipId, Readonly<ClipSpec>>> = {
  idle: { source: by('Idle_Earth', 'Idle_Fire', 'Idle_Air', 'Idle_Water'), seconds: by(3.4, 2.4, 3.2, 3.4), loop: true, hold: 'relaxed' },
  guard: { source: by('Guard_Earth', 'Guard_Fire', 'Guard_Air', 'Guard_Water'), seconds: by(3, 2, 3, 3.2), loop: true, hold: 'loose' },
  form: { source: by('Parry_Earth', 'Parry_Fire', 'Parry_Air', 'Parry_Water'), seconds: by(1.2333, 1.1, 1.1, 1.3), loop: false, hold: 'palm', travel: [0, 0] },
  cast: { source: by('Earth_Slab_Shot_Quick', 'Fire_Fireball', 'Air_Wind_Blade', 'Water_Jet_Burst'), seconds: by(1.2, 1.6333, 1.3, 1.4), loop: false, hold: 'palm' },
  rest: { source: 'Stamina_Recover', seconds: 3.2333, loop: true, hold: 'relaxed' },
  walk: { source: 'Walk_Forward', seconds: 1.0667, loop: true, hold: 'relaxed' },
  walkBack: { source: 'Walk_Back', seconds: 1, loop: true, hold: 'relaxed' },
  jog: { source: 'Jog_Forward', seconds: 0.7333, loop: true, hold: 'loose' },
  swordIdle: { source: 'Sword_Idle', seconds: 1.6667, loop: true, hold: 'grip' },
  cutA: { source: 'Sword_Regular_A', seconds: 0.4333, loop: false, hold: 'grip' },
  cutARest: { source: 'Sword_Regular_A_Rec', seconds: 0.9667, loop: false, hold: 'grip' },
  cutB: { source: 'Sword_Regular_B', seconds: 0.5333, loop: false, hold: 'grip' },
  cutBRest: { source: 'Sword_Regular_B_Rec', seconds: 1.0333, loop: false, hold: 'grip' },
  cutC: { source: 'Sword_Regular_C', seconds: 2, loop: false, hold: 'grip' },
  parry: { source: 'Sword_Block', seconds: 1.2333, loop: false, hold: 'grip' },
  shieldGuard: { source: 'Guard_Earth', seconds: 3, loop: true, hold: 'fist' },
  shove: { source: 'Earth_Rock_Shield_Push', seconds: 1.5, loop: false, hold: 'fist', travel: [0.9, 0] },
  jump: { source: 'Jump_Start', seconds: 0.6333, loop: false, hold: 'loose', air: true },
  frontFlip: { source: 'DoubleJump_FrontFlip', seconds: 1.5667, loop: false, hold: 'loose', travel: [1.55, 0], air: true },
  backFlip: { source: 'Backflip', seconds: 1.4333, loop: false, hold: 'loose', travel: [-1.4, 0] },
  flipLeft: { source: 'DoubleJump_SideFlip_Left', seconds: 1.6333, loop: false, hold: 'loose', travel: [0, 1.65], air: true },
  flipRight: { source: 'DoubleJump_SideFlip_Right', seconds: 1.6, loop: false, hold: 'loose', travel: [0, -1.65], air: true },
  flyingKick: { source: 'Air_Butterfly_Kick', seconds: 1.9, loop: false, hold: 'loose', travel: [0.85, 0] },
  spin: { source: 'Dodge_Torso_Spin', seconds: 1, loop: false, hold: 'loose', travel: [-0.15, 0.55] },
}

export const CLIP_IDS = Object.keys(CLIPS) as readonly ClipId[]

export const clipSource = (id: ClipId, f: FactionId): string => {
  const s = CLIPS[id].source
  return typeof s === 'string' ? s : s[f]
}
export const clipSeconds = (id: ClipId, f: FactionId): number => {
  const s = CLIPS[id].seconds
  return typeof s === 'number' ? s : s[f]
}

/** Seconds into `cast` at which the element leaves the hands (the marks the clips were made with). */
export const LAUNCH: Readonly<Record<FactionId, number>> = by(20 / 30, 26 / 30, 16 / 30, 21 / 30)
