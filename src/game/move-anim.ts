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
  Kata_FrontKick: 0.22,
  Kata_SpinKick: 0.3,
  Kata_FlyKick: 0.12,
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
  Kata_WaterWall: 0.2,
  Kata_EarthWall: 0.2,
  Kata_AirWall: 0.2,
  Kata_Lightning: 0.42,
  Kata_IcePrison: 0.18,
  Kata_PillarRise: 0.2,
  Kata_Updraft: 0.2,
  Kata_Heal: 0.24,
  Kata_Armour: 0.2,
}

/** Bending is karate: which kata throws each element's bend (the Element Shot and the jab use them too). */
export const BEND_CLIP: Record<ElementId, Record<BendDir, string>> = {
  fire: { neutral: 'Kata_Punch', forward: 'Kata_FrontKick', back: 'Kata_SpinKick', air: 'Kata_FlyKick' },
  water: { neutral: 'Kata_Palm', forward: 'Kata_Punch', back: 'Kata_SpinKick', air: 'Kata_FlyKick' },
  earth: { neutral: 'Kata_StompPunch', forward: 'Kata_FrontKick', back: 'Kata_Palm', air: 'Kata_FlyKick' },
  air: { neutral: 'Kata_Palm', forward: 'Kata_FrontKick', back: 'Kata_SpinKick', air: 'Kata_FlyKick' },
}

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
