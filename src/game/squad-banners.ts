// Look plan Step 30.2: officers and squad leaders carry a tall banner in their side's colour, so squads read
// from far away. Pure rules; drawn by squad-banner-visuals.ts.
import type { ClassId } from './classes.ts'

export const SQUAD_BANNER = {
  /** pole height (m, for a 1.0-scale soldier) and the officer's taller pole */
  pole: 3.0,
  officerPole: 3.45,
  /** flag width and drop (m) from the crossbar */
  w: 0.44,
  h: 1.3,
  /** behind the body's middle and to the left (m) */
  back: 0.2,
  side: -0.08,
  /** a leader needs a squad this big for a banner */
  minSquad: 3,
  /** a leader keeps the banner this long after the squad stops marching (s), so it does not flicker */
  hold: 8,
  /** the flag streams back with the carrier's speed: share per m/s, most */
  stream: 0.09,
  streamMax: 0.75,
  /** at most this many banners, and none past this far from the camera (m) */
  max: 96,
  far: 170,
}

export type BannerKind = 'officer' | 'leader'

/** Which banner a soldier carries now: officers always, squad leaders while their banner is held. */
export function bannerKind(cls: ClassId, leaderUntil: number, now: number): BannerKind | null {
  if (cls === 'taisho') return 'officer'
  return now < leaderUntil ? 'leader' : null
}

/** A squad's leader takes the banner while leading a squad big enough. Returns the new hold time. */
export function holdBanner(rank: number, size: number, leaderUntil: number, now: number): number {
  return rank === 0 && size >= SQUAD_BANNER.minSquad ? now + SQUAD_BANNER.hold : leaderUntil
}

/** How far the flag streams back (0..streamMax) at this speed (m/s). */
export function streamBack(speed: number): number {
  return Math.min(SQUAD_BANNER.streamMax, Math.max(0, speed) * SQUAD_BANNER.stream)
}

/** Pole height for a banner kind. */
export function poleFor(kind: BannerKind): number {
  return kind === 'officer' ? SQUAD_BANNER.officerPole : SQUAD_BANNER.pole
}
