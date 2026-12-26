// The arena's court (1v1, 2v2 and 3v3) inside a stone coliseum: seats in tiers, gates and an arcade, the four factions'
// banners, an upper tier of people who go wild over a knockout, dust along the ground and firelight. See README.md.
import type * as THREE from 'three'
import { CORE_SIGN } from '../../game/arena.ts'
import { currentMap } from '../../game/maps.ts'
import { ruinAt } from '../../game/ruins.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { gustAt } from '../../game/wind.ts'
import { Feeling } from '../arena-crowd-atmosphere/feeling.ts'
import { layBays, tierFrom } from '../arena-crowd-atmosphere/rules.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Air, airGeometry } from './air.ts'
import { Banners } from './banners.ts'
import { Bowl } from './bowl.ts'
import { Fires } from './fire.ts'
import { Mood, stirOf } from './mood.ts'
import { DRIFTS, WATCHERS, firePlaces, fires, hangBanners, levels, seatWatchers } from './plan.ts'
import { Watchers } from './watchers.ts'

/** seconds between two looks at the quality tier and the sun */
const LOOK = 2
/** what the timber stands we take the place of are called in the scene */
const TIMBER = 'arena-stands'

class Coliseum {
  private readonly feeling: Feeling
  private readonly fires: Fires
  private readonly mood: Mood
  private readonly bowl: Bowl
  private readonly watchers: Watchers
  private readonly banners: Banners
  private readonly air: Air
  private timber: THREE.Object3D | null = null
  private readonly signs: readonly THREE.Object3D[]
  private wait = 0
  private t = 0
  private readonly calm: boolean

  constructor(ctx: FeatureContext) {
    this.calm = getSettings().reduceMotion
    const bays = layBays(surfaceAt, (x, z, r) => ruinAt(x, z, r) !== null)
    const l = levels(bays)
    this.feeling = new Feeling(this.calm)
    this.fires = new Fires(fires(l))
    this.mood = new Mood(ctx)
    this.bowl = new Bowl(bays, this.fires)
    // (places for the best tier: another one only draws fewer of them, and compiles nothing)
    this.watchers = new Watchers(seatWatchers(bays, WATCHERS.high), this.feeling)
    this.banners = new Banners(hangBanners(bays), this.feeling)
    this.air = new Air(airGeometry(surfaceAt, DRIFTS.high, firePlaces(l)), this.fires)
    for (const { mesh } of [this.bowl, this.watchers, this.banners, this.air]) ctx.scene.add(mesh)
    // Nobody holds a Heartstone here: its name hung in letters a metre high between the two fighters, and its light stood
    // through the picture. The stone stays, for it is solid. (By layer: the game sets the light's `visible` every frame.)
    this.signs = ctx.scene.getObjectsByProperty('name', CORE_SIGN)
    for (const o of this.signs) o.layers.disableAll()
  }

  update(ctx: FeatureContext, dt: number): void {
    this.t += dt
    if ((this.wait -= dt) <= 0) {
      this.wait = LOOK
      const tier = tierFrom(ctx.hook<{ tier: string }>('perfInfo').tier)
      this.watchers.people = WATCHERS[tier]
      this.air.detail(DRIFTS[tier] / DRIFTS.high, tier !== 'low')
      this.air.light(ctx.scene)
    }
    const mood = this.mood.update(dt)
    const gust = gustAt(0, 0, this.t)
    const stir = this.calm ? 0 : stirOf(mood)
    this.feeling.set(mood, dt, gust)
    this.fires.uniforms.uBlaze.value = 0.9 + 0.7 * stir + (this.calm ? 0 : 0.07 * Math.sin(this.t * 11) + 0.05 * Math.sin(this.t * 17.3 + 1))
    this.air.update(dt, gust, stir)
  }

  /** The timber stands stand where our lower rows are: out of the picture while we are here. */
  hideTimber(scene: THREE.Scene): void {
    if (this.timber?.parent) return
    this.timber = null
    for (const o of scene.children) if (o.name === TIMBER) {
      this.timber = o
      o.visible = false
      return
    }
  }

  dispose(): void {
    if (this.timber) this.timber.visible = true
    for (const o of this.signs) o.layers.set(0)
    for (const part of [this.bowl, this.watchers, this.banners, this.air]) part.dispose()
  }
}

/** On the arena's own court, from the match's intro until its end screen is left. */
const wanted = (ctx: FeatureContext): boolean => ctx.mode === 'duel' && ctx.phase !== 'menu' && currentMap().dressing === 'columns'

let coliseum: Coliseum | null = null
let live = false

function end(): void {
  coliseum?.dispose()
  coliseum = null
}

const plugin: FeaturePlugin = {
  id: 'arena-coliseum-v2',
  label: 'Arena coliseum',

  mount() {
    live = true
    return () => {
      live = false
      end()
    }
  },

  update(ctx, dt) {
    if (!live) return
    if (!wanted(ctx)) return end()
    coliseum ??= new Coliseum(ctx)
    coliseum.hideTimber(ctx.scene)
    if (!ctx.paused) coliseum.update(ctx, dt)
  },

  onModeChange: end,
}

export default plugin
