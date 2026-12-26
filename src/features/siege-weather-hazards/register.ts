// Siege weather: in Attack and Defend, at the War Gate and on the walls of the walkable city, the sky turns now and then: a
// rain squall, ember ashfall, a dust storm or gale gusts. While it is the weather of the player's own faction, the hero's
// blows count for a little more. The fight's own announcer says so; nothing is added to the page. See README.md.
import { CityDefense, CityStand } from '../../bases/integration/city-defense/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { FrameKeeper } from '../city-weather-events/rules.ts'
import { beside } from '../elemental-surge-ult/beside.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { SiegeWeatherLook } from './looks.ts'
import { SiegeSky, lineFor, tierFrom, type Tier } from './rules.ts'
import { surgeInRaid, surgeInSiege } from './surge.ts'

/** Seconds between two looks at the quality tier. */
const LOOK = 2

interface Fight {
  /** the siege or the raid it belongs to */
  readonly of: Stage3 | CityDefense
  readonly own: FactionId
  readonly sky: SiegeSky
  readonly look: SiegeWeatherLook
  readonly say: (text: string) => void
  /** a line that waits for its place on the page */
  line: string
}

let ctx: FeatureContext | null = null
let now: Fight | null = null
const keeper = new FrameKeeper()
let wait = 0
let was = false
/** fights seen on this page: each has its weathers in another order */
let fights = 0

function end(): void {
  now?.look.dispose()
  now = null
}

/** These run inside the game's own calls: they must never stop them. */
function safe<A>(run: (c: FeatureContext, a: A, dt: number) => void, a: A, dt: number): void {
  if (!ctx) return
  try {
    run(ctx, a, dt)
  } catch (e) {
    ctx = null
    end()
    console.error('siege-weather-hazards is switched off', e)
  }
}

const phone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
const tierNow = (c: FeatureContext): Tier => (phone() ? 'low' : tierFrom(c.mode === 'city' ? c.hook<{ quality?: string }>('cityInfo').quality : c.hook<{ tier: string }>('perfInfo').tier))

function begin(of: Fight['of'], own: FactionId, look: SiegeWeatherLook, seed: number, say: Fight['say']): void {
  end()
  const sky = new SiegeSky(seed, own)
  look.mesh.userData.info = () => ({ phase: sky.phase, weather: sky.now, level: sky.level, shifts: sky.shifts, surge: sky.surge(own), own, tier: look.tier, drawn: look.mesh.visible ? look.mesh.geometry.instanceCount : 0 })
  now = { of, own, sky, look, say, line: '' }
  wait = LOOK
}

/** The enemy champion's bar stands where the announcer's line does on a phone. (Asked only while a line waits.) */
const barUp = (of: Fight['of']): boolean => of instanceof Stage3 && !!of.foe

/** One step of the fight's own time. */
function step(f: Fight, dt: number, going: boolean, ground: number): void {
  const { sky, look } = f
  if (sky.step(dt, going)) f.line = lineFor(sky.now, f.own)
  else if (sky.phase !== 'build' && sky.phase !== 'stay') f.line = ''
  if (f.line && !barUp(f.of)) {
    f.say(f.line)
    f.line = ''
  }
  look.share = Math.min(keeper.share, LOAD_SHED.share)
  look.update(dt, sky.now, sky.level, sky.shifts, ground)
}

const surge = (of: Fight['of']): number => (now?.of === of ? now.sky.surge(now.own) : 1)

/** What the two fights say their own lines with. */
interface Voiced { readonly h: { announce(text: string): void } }
interface Noted { readonly hud: { say(text: string): void } }

/** For checks. */
export const running = (): Fight | null => now

const seed = (): number => (++fights * 7919 + Math.floor(performance.now())) >>> 0

/** Built behind the loading screen, so its program is made there. */
function siegeBegins(c: FeatureContext, s: Stage3): void {
  const n = seed()
  const look = new SiegeWeatherLook(c.scene, tierNow(c), getSettings().reduceMotion, n)
  const { o } = s.match
  begin(s, s.side === 'attacker' ? o.attacker : o.defender, look, n, (text) => (s as unknown as Voiced).h.announce(text))
  look.warm(c.renderer, c.camera, c.scene)
}

function siegeSteps(_c: FeatureContext, s: Stage3, dt: number): void {
  if (now?.of !== s || s.match.phase === 'intro_cutscene') return
  const p = s.match.hero
  step(now, dt, !s.match.result, p ? surfaceAt(p.x, p.z) : 0)
}

function raidSteps(c: FeatureContext, s: CityStand, dt: number): void {
  const { defense } = s
  const { raid, group, walls } = defense
  if (now?.of === defense) return step(now, raid.phase === 'muster' ? 0 : dt, !raid.over, s.walker.state.y)
  const n = seed()
  const look = new SiegeWeatherLook(group, tierNow(c), getSettings().reduceMotion, n)
  begin(defense, walls.faction, look, n, (text) => (s as unknown as Noted).hud.say(text))
  // (the raid's first step: its shaders are compiled right after it, and this one with them)
  look.mesh.visible = true
}

/** (`beside` hands on four arguments, and this one takes five.) */
function afterStand(after: (s: CityStand, dt: number) => void): () => void {
  const own = CityStand.prototype.step
  const mine: typeof own = function (this: CityStand, dt, hands, hero, camera, pinned) {
    own.call(this, dt, hands, hero, camera, pinned)
    after(this, dt)
  }
  CityStand.prototype.step = mine
  return () => {
    if (CityStand.prototype.step === mine) CityStand.prototype.step = own
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-weather-hazards',
  label: 'Siege weather',

  mount(c) {
    ctx = c
    const undo = [
      // (nothing is made anew for a tick: no closure, no list)
      beside(Stage3.prototype, 'init', (s) => safe(siegeBegins, s, 0)),
      beside(Stage3.prototype, 'update', (s, dt: number) => safe(siegeSteps, s, dt)),
      beside(Stage3.prototype, 'dispose', (s) => {
        if (now?.of === s) end()
      }),
      afterStand((s, dt) => safe(raidSteps, s, dt)),
      beside(CityStand.prototype, 'dispose', (s) => {
        if (now?.of === s.defense) end()
      }),
      surgeInSiege(Stage3, surge),
      surgeInRaid(CityDefense, surge),
    ]
    return () => {
      for (const u of undo.reverse()) u()
      end()
      ctx = null
    }
  },

  /** Real seconds, for the frame rate: the weather itself goes by the fight's clock and stands still with it. */
  update(c, dt) {
    if (!ctx || !now) return
    const drawn = now.look.mesh.visible
    if (drawn && !c.paused) keeper.frame(dt)
    else if (was && !drawn) keeper.rest()
    was = drawn
    if ((wait -= dt) > 0) return
    wait = LOOK
    now.look.tier = tierNow(c)
  },
}

export default plugin
