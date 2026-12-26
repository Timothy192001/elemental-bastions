// The hero's weight: steps that are heard and raise dust in the walkable city (a match has had both all along), and in the
// city and every match a small give of the knees after a landing and after a heavy charged move. No buttons, nothing on
// the page. See README.md.
import { BaseHero } from '../../bases/hero/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import type { Tier } from '../../game/foot-kick.ts'
import { chargeNow, type ChargeView } from '../../game/hold-charge.ts'
import { MotionDrive } from '../../game/motion-drive.ts'
import { ramp } from '../../game/motion-math.ts'
import { copyPose, makePose } from '../../game/motion-pose.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CityBoots, cityScene } from './city.ts'
import { Fall, Settle, WEIGHT, landDepth, releaseDepth } from './rules.ts'
import { laySettle } from './settle.ts'
import { WeightSound } from './sound.ts'

/** Screens without a hero of the player's own. */
const ELSEWHERE: readonly string[] = ['menu', 'base', 'visit']
/** The player's body stands exactly where the player does (m), and is looked for this often (s). */
const NEAR = 0.06
const LOOK = 0.5

const tierOf = (q: string | undefined): Tier => (q === 'high' || q === 'medium' ? q : 'low')

/** The Citadel's level, 1 to 10: a base that cannot be read is a starter's. */
function citadel(ctx: FeatureContext): number {
  try {
    const { profile } = ctx.hook<{ profile?: { levels?: Record<string, number> } }>('baseInfo')
    return Math.max(1, Math.min(10, Math.floor(profile?.levels?.['citadel-vault'] ?? 1)))
  } catch {
    return 1
  }
}

export interface HeroImpactWeight extends FeaturePlugin {
  /** for checks */
  readonly now: { readonly boots: CityBoots | null; readonly settle: Settle; readonly sound: WeightSound; readonly mine: MotionDrive | null }
}

export function createHeroImpactWeight(): HeroImpactWeight {
  const settle = new Settle()
  const fall = new Fall()
  const sound = new WeightSound()
  const kept = makePose()
  let mine: MotionDrive | null = null
  let since = LOOK
  let blows = -1
  let boots: CityBoots | null = null
  let walker: BaseHero | null = null
  let refused: BaseHero | null = null
  let broken = false

  const viewOf = (mode: string): ChargeView => (mode === 'city' ? chargeNow.wall : chargeNow.match)

  const forget = (): void => {
    mine = null
    since = LOOK
    blows = -1
    settle.reset()
    fall.reset()
  }
  const leaveCity = (): void => {
    boots?.dispose()
    boots = walker = null
    sound.stop()
  }

  /** Is this the player's own body? In a match everybody is moved the same way: theirs is the one where they stand. */
  const isMine = (ctx: FeatureContext, drive: MotionDrive): boolean => {
    if (ctx.mode === 'city') return !!walker && walker.captain.animator.motion === drive
    if (drive === mine ? since < LOOK : mine && since < LOOK * 2) return drive === mine
    const at = ctx.player()
    const e = drive.body.root.parent?.matrixWorld.elements
    const is = !!at && !!e && Math.hypot(e[12] - at.x, e[14] - at.z) < NEAR
    if (is) {
      if (mine !== drive) {
        fall.reset()
        settle.reset()
      }
      mine = drive
      since = 0
    } else if (mine === drive) mine = null
    return is
  }

  /** A charged move has gone off since the last look: its level, or 0. */
  const released = (v: ChargeView): number => {
    const went = blows >= 0 && v.blows !== blows
    blows = v.blows
    return went ? v.thrown : 0
  }

  /** The body has just been posed. This runs inside the game's own frame: it must never stop it. */
  const lay = (ctx: FeatureContext, drive: MotionDrive, dt: number, s: CaptainState): void => {
    if (broken || ELSEWHERE.includes(ctx.mode) || !isMine(ctx, drive)) return
    const { graph, rest } = drive.body
    copyPose(kept, graph.pose)
    try {
      const calm = getSettings().reduceMotion ? WEIGHT.settle.calm : 1
      const level = released(viewOf(ctx.mode))
      if (level >= WEIGHT.release.from) {
        settle.push(releaseDepth(level) * calm, WEIGHT.release.after)
        if (ctx.mode === 'city') boots?.release(level)
      }
      settle.push(landDepth(fall.step(drive.place.y, s.grounded && !s.flying)) * calm)
      // (a stride has the legs to itself: the library's own landing is all that shows on the run)
      const [from, to] = WEIGHT.settle.stride
      const down = settle.step(dt) * (1 - ramp(Math.hypot(drive.place.vx, drive.place.vz), from, to))
      // (a body that is off the ground, rolling or lying has no knees to give with)
      if (down === 0 || !s.alive || !s.grounded || s.flying || s.dodging || s.downT >= 0) return
      laySettle(graph.pose, rest, down)
      drive.body.write(graph.pose, graph.loose)
    } catch (e) {
      broken = true
      drive.body.write(kept, graph.loose)
      console.error('hero-impact-weight: the settle is switched off', e)
    }
  }

  /** The city's hero has just been posed. */
  const tread = (ctx: FeatureContext, hero: BaseHero, dt: number): void => {
    if (hero === refused || ctx.mode !== 'city') return
    try {
      if (hero !== walker) {
        const scene = cityScene(hero.root)
        if (!scene) return
        leaveCity()
        forget()
        const made = new CityBoots(hero, scene, tierOf(ctx.hook<{ quality?: string } | null>('cityInfo')?.quality), sound)
        made.ground.level = citadel(ctx)
        boots = made
        walker = hero
        sound.start()
      }
      boots?.update(dt)
      sound.update(dt)
    } catch (e) {
      refused = hero
      leaveCity()
      console.error('hero-impact-weight: the steps are switched off', e)
    }
  }

  return {
    id: 'hero-impact-weight',
    label: 'Hero impact weight',

    mount(ctx) {
      let on = true
      const drive = MotionDrive.prototype
      const base = BaseHero.prototype
      const was = { drive: drive.update, hero: base.update, gone: base.dispose }
      const posed = (drive.update = function (this: MotionDrive, dt: number, s: CaptainState): void {
        was.drive.call(this, dt, s)
        if (on && dt > 0) lay(ctx, this, dt, s)
      })
      const trod = (base.update = function (this: BaseHero, dt: number, level?: number): void {
        was.hero.call(this, dt, level)
        if (on && dt > 0) tread(ctx, this, dt)
      })
      const left = (base.dispose = function (this: BaseHero): void {
        if (this === walker) {
          leaveCity()
          forget()
        }
        was.gone.call(this)
      })
      return () => {
        on = false
        leaveCity()
        forget()
        // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
        if (drive.update === posed) drive.update = was.drive
        if (base.update === trod) base.update = was.hero
        if (base.dispose === left) base.dispose = was.gone
      }
    },

    update(_ctx, dt) {
      since += dt
    },

    onModeChange(ctx, mode) {
      forget()
      if (mode !== 'city') sound.stop()
      else if (boots) {
        // back from the base's own screens, where the Citadel may have grown
        boots.ground.level = citadel(ctx)
        sound.start()
      }
    },

    get now() {
      return { boots, settle, sound, mine }
    },
  }
}

export default createHeroImpactWeight()
