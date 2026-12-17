// How a captain's body moves for each move (chat B, Tim 11 Dec: "work on all of the moves ... not just the
// elements ... but the move of the character"). Pure: which karate clip (tools/rigging/kata.py) each move plays,
// when in the clip the move goes off, and how much a clip may be sped up to land on time. captain.ts reads
// `castPace`; game.ts picks clips with `bendClip` / `kitClip`.

import type { ElementId } from './elements.ts'
import type { BendDir } from './bend.ts'

export type KitMove = 'wall' | 'control' | 'utility'

/** Seconds into each kata clip where the strike lands (the move goes off there). */
export const KATA_HIT: Record<string, number> = {
  Kata_Punch: 0.23,
  Kata_Palm: 0.27,
  Kata_FrontKick: 0.26, // motion capture (tools/rigging/mocap.py)
  Kata_SpinKick: 0.31, // motion capture: a roundhouse kick
  Kata_FlyKick: 0.17, // motion capture: a jump front kick
  Kata_StompPunch: 0.55,
  // element techniques (MASTER_PLAN 8.5): the same as TECH.lead, so they play at their own pace
  Kata_AxeKick: 0.34,
  Kata_Barrage: 0.1,
  Kata_Sweep: 0.24,
  Kata_Rise: 0.44,
  Kata_LiftThrow: 0.62,
  Kata_GroundWave: 0.3,
  Kata_Chop: 0.2,
  Kata_Cannon: 0.4,
  // skill moves (8.9): one clip each, striking early (the move goes off at once)
  Kata_FireWall: 0.16,
  Kata_WaterWall: 0.25, // motion capture: the tai chi opening
  Kata_EarthWall: 0.2,
  Kata_AirWall: 0.2,
  Kata_Lightning: 0.42,
  Kata_IcePrison: 0.18,
  Kata_PillarRise: 0.2,
  Kata_Updraft: 0.2,
  Kata_Heal: 0.24,
  Kata_Armour: 0.2,
  // element bends with their own body
  Kata_WaterJet: 0.18,
  Kata_Tide: 0.3,
  Kata_AirThrow: 0.16,
  Kata_Gust: 0.25, // motion capture: a side kick
}

/** Bending is karate: which kata throws each element's bend (the Element Shot and the jab use them too). */
export const BEND_CLIP: Record<ElementId, Record<BendDir, string>> = {
  fire: { neutral: 'Kata_Punch', forward: 'Kata_FrontKick', back: 'Kata_SpinKick', air: 'Kata_FlyKick' },
  // the jet driven from the hip, the tidal wave heaved up from a crouch, the ice spear thrown like a javelin
  water: { neutral: 'Kata_Palm', forward: 'Kata_WaterJet', back: 'Kata_Tide', air: 'Kata_AirThrow' },
  // the stone wall raised with a stomp and both palms
  earth: { neutral: 'Kata_StompPunch', forward: 'Kata_FrontKick', back: 'Kata_EarthWall', air: 'Kata_FlyKick' },
  // the wind blade cut with a knife hand, the escape gust shoved down at the ground
  air: { neutral: 'Kata_Palm', forward: 'Kata_Chop', back: 'Kata_Gust', air: 'Kata_FlyKick' },
}

/** The signature moves' clips (7.1; the Fire flamethrower is held and keeps the body free): the water whip
 * sweeps round, the fissure starts with a stomp, the tornado is cut loose with a knife hand. */
export const SIG_CLIP: Record<'water' | 'earth' | 'air', string> = { water: 'Kata_Sweep', earth: 'Kata_StompPunch', air: 'Kata_Chop' }

/** The Art (6.5) and the warlord's War Slam: the ring of flame from a spinning kick, the tide heaved up, the
 * Bulwark raised with a stomp, the Gale driven out with both palms. */
export const ART_CLIP: Record<ElementId, string> = { fire: 'Kata_SpinKick', water: 'Kata_Tide', earth: 'Kata_EarthWall', air: 'Kata_Cannon' }

/** Each element's own skill-move clips (null: the move keeps the body running, as the Jet Dash and Scooter do). */
export const KIT_CLIP: Record<ElementId, Record<KitMove, string | null>> = {
  fire: { wall: 'Kata_FireWall', control: 'Kata_Lightning', utility: null },
  water: { wall: 'Kata_WaterWall', control: 'Kata_IcePrison', utility: 'Kata_Heal' },
  earth: { wall: 'Kata_EarthWall', control: 'Kata_PillarRise', utility: 'Kata_Armour' },
  air: { wall: 'Kata_AirWall', control: 'Kata_Updraft', utility: null },
}

export function bendClip(el: ElementId, dir: BendDir): string {
  return BEND_CLIP[el][dir]
}

export function kitClip(move: KitMove, el: ElementId): string | null {
  return KIT_CLIP[el][move]
}

/** Every number for playing a cast clip. */
export const CAST = {
  /** the most a clip may be sped up: past this a move looks rushed and puppet-like */
  maxPace: 2.4,
  /** ... but these clips are made to strike early and must keep their weight (the skill moves) */
  calmPace: 1.35,
  /** a clip never plays slower than its own speed */
  minPace: 1,
}

const CALM = new Set(Object.values(KIT_CLIP).flatMap((m) => Object.values(m)).filter((c): c is string => !!c))

/**
 * How fast a cast clip plays so its strike lands `lead` seconds after the cast starts: the clip's own hit time
 * over the lead, kept between `minPace` and the clip's ceiling. A skill-move clip may land up to a few hundredths
 * of a second after its effect rather than be squeezed (its effect starts small and grows).
 */
export function castPace(clip: string, lead: number): number {
  const hit = KATA_HIT[clip] ?? 0.2
  const top = CALM.has(clip) ? CAST.calmPace : CAST.maxPace
  return Math.min(top, Math.max(CAST.minPace, hit / Math.max(0.05, lead)))
}

/** Clips whose legs are the move (kicks, stomps, deep crouches): these always play on the whole body. */
export const LEG_CLIPS = new Set([
  'Kata_FrontKick', 'Kata_SpinKick', 'Kata_FlyKick', 'Kata_StompPunch', 'Kata_AxeKick', 'Kata_GroundWave', 'Kata_LiftThrow',
  'Kata_Rise', 'Kata_EarthWall', 'Kata_Armour', 'Kata_AirWall', 'Kata_PillarRise', 'Kata_Tide', 'Kata_AirThrow', 'Kata_Gust', 'Kata_WaterWall',
])

/**
 * Whether a cast started on the move plays on the upper body only, the legs keeping their run (arm moves:
 * punches, palms, the knife hand, the jet, lightning ...). Kicks and stomps stop the legs to throw them.
 */
export function castOnTheMove(clip: string): boolean {
  return !LEG_CLIPS.has(clip)
}

/** A rooted cast (Trial 17 Dec): a whole-body cast holds its ground to the strike and this follow-through after it,
 *  at most `rootMax` s, so a bot's feet do not skate under a stomp it throws on the run. */
export const ROOT_CAST = { follow: 0.25, rootMax: 0.9 }

/** Seconds a fighter casting `clip` (landing `lead` s in) stands its ground: 0 for an arm move cast on the run. */
export function rootTime(clip: string, lead: number): number {
  if (castOnTheMove(clip)) return 0
  const hit = KATA_HIT[clip] ?? 0.2
  return Math.min(ROOT_CAST.rootMax, hit / castPace(clip, lead) + ROOT_CAST.follow)
}
