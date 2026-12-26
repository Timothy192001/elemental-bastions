// What the people feel. The front rows (`arena-crowd-atmosphere`) already read the fight: while they are there the upper tier
// feels what they feel, so a cheer and the wave run through both at once. Should they be missing, it reads the fight itself.
import front from '../arena-crowd-atmosphere/register.ts'
import { CrowdMood } from '../arena-crowd-atmosphere/rules.ts'
import { DuelWatch } from '../arena-crowd-atmosphere/watch.ts'
import type { FeatureContext } from '../types.ts'

/** seconds the front rows have to come (they are made a moment after us) */
const WAIT = 0.5

/** How stirred up the place is, 0-1: hardly by a blow, wholly by a knockout. */
export function stirOf(mood: Pick<CrowdMood, 'cheer' | 'wave'>): number {
  const { cheer } = mood
  const loud = Math.max(cheer[0], cheer[1], cheer[2], cheer[3])
  return Math.min(1, Math.max(mood.wave, (loud - 0.55) * 1.2, 0))
}

export class Mood {
  private readonly ctx: FeatureContext
  private own: { mood: CrowdMood; watch: DuelWatch } | null = null
  private t = 0
  private readonly calm = new CrowdMood()

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
  }

  /** This frame's mood. */
  update(dt: number): CrowdMood {
    const theirs = front.now?.mood
    if (theirs) return theirs
    if ((this.t += dt) < WAIT) return this.calm
    if (!this.own) {
      const mood = new CrowdMood()
      this.own = {
        mood,
        watch: new DuelWatch(this.ctx, { blow: (by, on, big) => mood.blow(by, on, big), round: (won, lost, ko) => mood.round(won, lost, ko), start: () => mood.start(), slam: () => {} }),
      }
    }
    this.own.watch.update(dt)
    this.own.mood.update(dt)
    return this.own.mood
  }
}
