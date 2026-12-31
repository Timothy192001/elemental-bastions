// The Base hero's breath shows in cold Tide air: while it snows over the walkable Tide city and the hero stands at rest,
// each out-breath leaves the lips as one faint puff that drifts off in the wind and is gone within a second. See README.md.
//
// No hook hands out the city's scene or its hero, so they are met where they are stepped: `BaseHero.update` (who walks
// the city) and `CityWorld.update` (its scene, its view, each step of its time) are wrapped while this feature is on,
// as city-weather-events and hero-emotes do. The breath is the motion library's own (`breathT`); the snow is the city
// weather's own clock. Without that weather feature nothing shows, and nothing else is touched.
import type * as THREE from 'three'
import { BaseHero } from '../../bases/hero/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { GRAPH } from '../../game/motion-graph.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import weatherFeature from '../city-weather-events/register.ts'
import { LOOKS, gustAt } from '../city-weather-events/rules.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { BreathMist, type MouthSource, type Release } from './mist.ts'
import { findMouth, readMouth, type MouthMarks } from './mouth.ts'
import { FAINTEST, PUFF, PuffClock, REST, depthOf, snowfall, wispsFor, type MistQuality, type Sky } from './rules.ts'

/** As much of the city's weather (city-weather-events `CityWeather`) as is read. */
export interface WeatherLike {
  readonly clock: Sky
  /** the flakes' batch: in which scene, and the weather's own time (its gusts are worked out from it) */
  readonly flakes: { readonly parent: THREE.Object3D | null; readonly material: { readonly uniforms: { readonly [name: string]: { readonly value: unknown } | undefined } } }
}

export interface MistDeps {
  /** the weather over the city now */
  weather?: () => WeatherLike | null
  /** tells whether a room of its own covers the city (the Wardrobe, the drills' yard); returns what stops watching */
  rooms?: (tell: (covered: boolean) => void) => () => void
  /** a phone: the fewest wisps */
  phone?: () => boolean
}

/** The hero of a view of the city: the Wardrobe and other rooms have a hero of their own (as hero-emotes has it). */
export function walksInCity(hero: Pick<BaseHero, 'root'>): boolean {
  return !!hero.root.parent?.children.some((o) => o.name === 'outpost' || o.name === 'city' || o.name === 'defend')
}

/** The Wardrobe's and the drills' own stage (city-stations studio.ts), and the Wardrobe's panel, are the body's children. */
const ROOMS = '.ebcs-studio, .ebwo-root:not([hidden])'
function watchRooms(tell: (covered: boolean) => void): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || !document.body) return () => {}
  const look = (): void => tell(!!document.querySelector(ROOMS))
  const watch = new MutationObserver(look)
  watch.observe(document.body, { childList: true })
  look()
  return () => watch.disconnect()
}

const coarse = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

/** The graph's count of breaths, which is not in its interface (hero-breathing-micro-motion reads it the same way). */
interface Lungs {
  readonly breathT?: unknown
  readonly state?: unknown
}

/** One Tide city's breath: its scene, its hero, and the puffs in its air. */
export class Session implements MouthSource {
  readonly mist: BreathMist
  readonly clock = new PuffClock()
  hero: BaseHero | null = null
  marks: MouthMarks | null = null
  /** how much it snows now (-1: not at all) and how long the hero has stood at rest (s) */
  snow = -1
  still = 0
  /** how quick the breath comes, against a rested one */
  rate = 1
  breaths = Number.NaN
  readonly quality: MistQuality
  /** what the next puff is set out with (made once) */
  private readonly puff: Release = { strength: 0, wisps: 0, calm: false }

  constructor(readonly world: CityWorld, quality: MistQuality) {
    this.quality = quality
    this.mist = new BreathMist({ wisps: wispsFor(quality, 1), seed: world.plan.seed * 31 + 17 })
    this.mist.into(world.scene)
  }

  read(out: Float32Array): boolean {
    if (!this.marks) return false
    readMouth(this.marks, out)
    return true
  }

  /** The hero who walks this city, the first time they are seen: their face is measured once. */
  meet(hero: BaseHero | null): void {
    if (hero === this.hero) return
    this.hero = hero
    this.marks = hero ? findMouth(hero.root) : null
    this.clock.reset()
    this.breaths = Number.NaN
    this.still = 0
  }

  /** Everything in the air goes, and the next breath is counted afresh. */
  clear(): void {
    this.mist.clear()
    this.clock.reset()
    this.still = 0
  }

  step(dt: number, weather: WeatherLike | null, particles: number, calm: boolean): void {
    const { world, mist } = this
    const sky = weather && weather.flakes.parent === world.scene ? weather.clock : null
    // (not on the walls, in a raid: the weather blows away there too)
    const snow = (this.snow = world.view === 'defend' ? -1 : snowfall(world.plan.faction, sky))
    if (snow < 0 || !weather || !sky) {
      if (mist.live || mist.mesh.visible) this.clear()
      this.clock.reset()
      return
    }
    const hero = this.hero
    const graph = hero?.captain.animator.motion?.body.graph as Lungs | undefined
    const t = graph?.breathT
    let ready = false
    if (hero && typeof t === 'number') {
      const breaths = t / GRAPH.breath.time
      const was = this.breaths
      if (was === was && breaths > was && dt > 0) {
        const now = ((breaths - was) / dt) * GRAPH.breath.time
        this.rate += (Math.min(3, Math.max(0.5, now)) - this.rate) * Math.min(1, dt * 2)
      }
      this.breaths = breaths
      const resting = hero.state.speed < REST.speed && graph?.state === 'idle' && hero.root.parent === world.scene
      this.still = resting ? this.still + dt : 0
      ready = this.still >= REST.settle && snow >= FAINTEST && !!this.marks && particles > 0
      if (this.clock.step(breaths, ready)) {
        const o = this.puff
        o.strength = snow * depthOf(this.rate) * (0.75 + 0.25 * particles)
        o.wisps = wispsFor(this.quality, particles)
        o.calm = calm
        mist.release(o)
      }
    } else this.clock.reset()
    // the snow's own wind (city-weather-events weather.ts), as much as is felt at head height in a courtyard
    const look = LOOKS.tide
    const mood = look.moods[sky.mood === 1 ? 1 : 0]
    const time = weather.flakes.material.uniforms.uTime?.value
    const gust = calm ? 1 : 0.7 + 1.1 * gustAt(typeof time === 'number' ? time : 0)
    const blow = mood.wind * gust * PUFF.wind
    mist.air[0] = look.kinds[0].go[0] * blow
    mist.air[1] = look.kinds[0].go[2] * blow
    mist.update(dt, this)
  }

  dispose(): void {
    this.mist.dispose()
    this.hero = null
    this.marks = null
  }
}

export function createTideBreathMist(deps: MistDeps = {}): FeaturePlugin & { readonly now: Session | null } {
  const weather = deps.weather ?? ((): WeatherLike | null => weatherFeature.weather)
  const rooms = deps.rooms ?? watchRooms
  const phone = deps.phone ?? coarse
  let session: Session | null = null
  let walker: BaseHero | null = null
  let covered = false
  let particles = 1
  let calm = false
  let wrapCity: (() => void) | null = null

  const end = (): void => {
    const was = session
    session = null
    was?.dispose()
  }

  return {
    id: 'astra-tide-breath-mist',
    label: 'Breath in cold Tide air',

    mount(ctx: FeatureContext) {
      let on = true
      let failed = false
      try {
        calm = getSettings().reduceMotion
      } catch {
        calm = false
      }
      const unsettle = onSettingsChange((s) => {
        calm = s.reduceMotion
      })
      const unwatch = rooms((now) => {
        covered = now
        // (the city takes no step while a room covers it: what is in its air would wait there for its return)
        if (now) session?.clear()
      })
      let unparticles: (() => void) | null = null
      // (the drawer's one store; it comes in the drawer's own download, as the weather's does)
      import('../../bases/city-expansion/graphics-settings-menu/index.ts').then(({ PARTICLE_SHARE, baseSettings }) => {
        if (!on) return
        const tell = (): void => {
          particles = PARTICLE_SHARE[baseSettings.get().particles]
        }
        unparticles = baseSettings.onChange((_now, changed) => {
          if (changed.includes('particles')) tell()
        })
        tell()
      }).catch((e) => console.warn('tide breath: no drawer settings', e))

      const hero = BaseHero.prototype
      const { update: pose, dispose: drop } = hero
      const posed = (hero.update = function (this: BaseHero, dt: number, level = 0): void {
        pose.call(this, dt, level)
        if (on && this !== walker && ctx.mode === 'city' && walksInCity(this)) walker = this
      })
      const gone = (hero.dispose = function (this: BaseHero): void {
        if (walker === this) walker = null
        if (session?.hero === this) session.meet(null)
        drop.call(this)
      })

      // The city's own step is wrapped once every feature has mounted (the registry tells the mode after that): so this one
      // is outside the weather's, and reads the weather's clock after it has stepped, whichever folder comes first.
      const proto = CityWorld.prototype
      let update: CityWorld['update'] | null = null
      let stepped: CityWorld['update'] | null = null
      wrapCity = (): void => {
        const inner = (update = proto.update)
        stepped = proto.update = function (this: CityWorld, dt, player, camera, renderer) {
          inner.call(this, dt, player, camera, renderer)
          if (!on || failed) return
          // (this runs in the city's frame, where the registry cannot catch what goes wrong)
          try {
            if (ctx.mode !== 'city' || this.plan.faction !== 'tide') {
              if (session?.world === this) end()
              return
            }
            if (!session || session.world !== this || !session.mist.placed) {
              end()
              session = new Session(this, phone() ? 'low' : this.quality)
            }
            if (walker && walker.root.parent === this.scene) session.meet(walker)
            if (covered) {
              session.clear()
              return
            }
            session.step(dt, weather(), particles, calm)
          } catch (e) {
            failed = true
            end()
            console.error('tide breath is switched off', e)
          }
        }
      }

      return () => {
        on = false
        end()
        walker = null
        unsettle()
        unwatch()
        unparticles?.()
        // (somebody may have wrapped them again after us: theirs stay, and ours only pass on)
        wrapCity = null
        if (stepped && update && proto.update === stepped) proto.update = update
        if (hero.update === posed) hero.update = pose
        if (hero.dispose === gone) hero.dispose = drop
      }
    },

    update(ctx) {
      // (the registry tells the mode before the first frame; this is only in case it did not)
      if (wrapCity) {
        wrapCity()
        wrapCity = null
      }
      // (a city that was taken down empties its scene)
      if (session && (ctx.mode !== 'city' || !session.mist.placed)) end()
    },

    onModeChange(_ctx, mode) {
      wrapCity?.()
      wrapCity = null
      if (mode !== 'city') {
        end()
        walker = null
      }
    },

    /** The Tide city's breath now, for checks. */
    get now() {
      return session
    },
  }
}

export default createTideBreathMist()
