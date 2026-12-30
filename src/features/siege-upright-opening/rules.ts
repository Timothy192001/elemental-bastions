// How the walk-up before a siege is framed on an upright screen. Pure: numbers only.
import type { ShotId } from '../../bases/siege/cutscene/index.ts'

export const UPRIGHT = {
  /** degrees from the left edge to the right one that each shot shows: a person, a rank, a gate between its towers */
  across: { march: 32, banners: 40, walls: 42, stance: 32, behind: 32 } satisfies Record<ShotId, number>,
  /** and how much nearer the camera goes, straight ahead (m): a tall picture has room over and under a rank, none beside it */
  nearer: { march: 0, banners: 2.6, walls: 0, stance: 0, behind: 0 } satisfies Record<ShotId, number>,
  /** the camera keeps this far over the ground (m), as in the film */
  clear: 0.45,
  /** the lens stays between these (degrees from top to bottom): the film's own, and where faces at the rim begin to stretch */
  least: 50,
  most: 74,
  /** the bars' share of the height each: still a film, and Skip lies on the upper one */
  bar: 9,
} as const

const RAD = Math.PI / 180

/** An upright picture. A square or a wide one keeps the film as it was made. */
export const isUpright = (aspect: number): boolean => aspect > 0 && aspect < 1

/** The lens (degrees from top to bottom) with which shot `id` shows what it is about on a picture `aspect` wide by 1 high. */
export function lensFor(id: ShotId, aspect: number): number {
  const fov = (2 * Math.atan(Math.tan(UPRIGHT.across[id] * RAD * 0.5) / aspect)) / RAD
  return Math.min(UPRIGHT.most, Math.max(UPRIGHT.least, fov))
}

/** The page over the film: slim bars, and a title that fits between the edges. (`!important`: the page sets the bar on the element.) */
export const CSS = `@media (orientation:portrait){
.ebsw-root{--ebsw-bar:${UPRIGHT.bar}vh!important}
.ebsw-root .ebsw-title{font-size:clamp(26px,9vw,44px)}
}`
