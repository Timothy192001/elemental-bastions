// Where in its clip a quick skill leaves the hands, and when in the fight that is (pure). README.md has the why.
import { KIT } from '../../game/kit.ts'
import { DRIVE, type StrikePlan } from '../../game/motion-drive.ts'

/** The effect each clip marks as the hands let go. The game goes by a clip's first mark, and in these that is the gathering. */
export const RELEASE: Readonly<Record<string, string>> = {
  'fire.lightning': 'lightning',
  'water.jet': 'jet',
  'ice.spikes': 'right',
  'ice.prison': 'prison',
  'ice.wall': 'waterWall',
  'earth.pillar': 'pillar',
  'air.push': 'gale',
}

/** Skills that go off later than the game tells the body: seconds after the start. (The bolt of Lightning waits for its sparks.) */
export const GOES_OFF: Readonly<Record<string, number>> = { Kata_Lightning: KIT.lightning.windup }

/** No body gets from its stance into a throw sooner than this (s): what goes off at once is shown thrown this much later. */
export const SOONEST = 0.1

/** The second of the clip at which it lets go, or -1: a clip that is right as it is, or an export without that mark. */
export function releaseAt(clip: string, fx: readonly { readonly name: string; readonly t: number }[]): number {
  const name = RELEASE[clip]
  if (name !== undefined) for (const e of fx) if (e.name === name) return e.t
  return -1
}

/** Seconds from the start until the skill `key` leaves, where the game says `lead`. */
export const leavesAfter = (key: string, lead: number): number => Math.max(GOES_OFF[key] ?? lead, SOONEST)

/** Is so much of the wind-up to be cut that the game (and `blows-on-time`) would rather show the throw late? Those are ours; what
 *  has the time for its wind-up is put right there. */
export const tooShort = (release: number, lead: number): boolean => release - lead * DRIVE.pace[1] > release * DRIVE.rushed

/** How fast the clip goes on its way to the release, on average (1 = as it was made). The drive swings into a blow `DRIVE.whip` quicker
 *  than that, so this has the arms at the clip's own speed as they let go: Lightning's sweep, hurried like a blow, jerked by 84 cm. */
export const PACE = 1 / (1 + DRIVE.whip)

/** ... and this much longer to its end than the clip has, for the same reason. */
const OUT = 1.2

/** The clip from just before it lets go, `lead` seconds after the start, and then to its end. */
export function throwPlan(release: number, length: number, lead: number): StrikePlan {
  const left = Math.max(0.05, length - release)
  return { wait: 0, from: Math.max(0, release - lead * PACE), strike: release, lead, end: length, over: lead + left * OUT }
}
