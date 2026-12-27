import { Color, DirectionalLight, HemisphereLight, Scene, type Object3D } from 'three'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { RIM } from '../../game/captain.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Surfaces } from './surfaces.ts'

const home = (mode: string): boolean => mode === 'city' || mode === 'visit' || mode === 'base'

class Day {
  settings = getSettings()
  shadows = true
  field = false
  city = false
}

class Lighting {
  private readonly surfaces = new Surfaces()
  private readonly key = new Color()
  private readonly edge = new Color()
  private readonly honey = new Color(1, 0.81, 0.55)
  private readonly rim = new Color(2.95, 2.35, 1.54)
  private readonly scene: Scene
  private readonly sun?: DirectionalLight
  private readonly sky?: HemisphereLight
  private readonly day: Day
  private readonly city: boolean
  private power = 0
  private fill = 0
  private view = 0
  private applied = false
  private readonly detach: () => void

  constructor(scene: Scene, day: Day, city: boolean) {
    this.scene = scene
    this.day = day
    this.city = city
    const lights = city ? scene.getObjectByName('city-atmosphere') : scene
    this.sun = lights?.children.find((o): o is DirectionalLight => o instanceof DirectionalLight && (!city || o.name === 'city-sun'))
    this.sky = lights?.children.find((o): o is HemisphereLight => o instanceof HemisphereLight)
    scene.traverse(this.surfaces.inspect)
    scene.addEventListener('childadded', this.added)

    // Fixed arguments keep the two hot callbacks free of rest arrays.
    // Inherited hooks can change while a city is open.
    const before = Object.hasOwn(scene, 'onBeforeRender') ? scene.onBeforeRender : null
    const after = Object.hasOwn(scene, 'onAfterRender') ? scene.onAfterRender : null
    let live = true
    const start: Scene['onBeforeRender'] = (r, s, c, g, m, group) => {
      ;(before ?? Scene.prototype.onBeforeRender).call(scene, r, s, c, g, m, group)
      if (live) this.apply()
    }
    const end: Scene['onAfterRender'] = (r, s, c, g, m, group) => {
      if (live) this.restore()
      ;(after ?? Scene.prototype.onAfterRender).call(scene, r, s, c, g, m, group)
    }
    scene.onBeforeRender = start
    scene.onAfterRender = end
    this.detach = () => {
      live = false
      if (scene.onBeforeRender === start) {
        if (before) scene.onBeforeRender = before
        else delete (scene as Partial<Scene>).onBeforeRender
      }
      if (scene.onAfterRender === end) {
        if (after) scene.onAfterRender = after
        else delete (scene as Partial<Scene>).onAfterRender
      }
    }
  }

  private readonly added = (event: { child: Object3D }): void => this.surfaces.inspect(event.child)

  private apply(): void {
    this.restore()
    const { sun, sky, city, day } = this
    if (!sun || !(city ? day.city : day.field)) return
    // Weather and the city clock both dim the key. Leave the moon, mist
    // and late hours alone. Never raise exposure or touch a spell light.
    const k = Math.min(1, (sun.intensity - (city ? 2.4 : 3)) * 1.6)
    if (k <= 0) return
    this.applied = true
    this.key.copy(sun.color)
    this.power = sun.intensity
    sun.color.lerp(this.honey, 0.42 * k)
    sun.intensity *= 1 + 0.085 * k
    if (sky) {
      this.fill = sky.intensity
      sky.intensity *= 1 - 0.12 * k
    }
    // The captain shader also uses the edge colour for front lighting.
    // Compensate for its gain to keep the cloth dark between bright edges.
    const edge = RIM.color.value
    this.edge.copy(edge)
    this.view = RIM.viewFill.value
    const light = edge.r + 2 * edge.g + edge.b
    edge.lerp(this.rim, 0.84 * k)
    RIM.viewFill.value *= light / (edge.r + 2 * edge.g + edge.b)
    const shade = day.shadows && sun.shadow.intensity > 0 ? (day.settings.quality === 'low' ? 0.34 : 0.44) : 0
    this.surfaces.apply(k, shade * k)
  }

  restore(): void {
    if (!this.applied) return
    this.applied = false
    this.surfaces.restore()
    this.sun!.color.copy(this.key)
    this.sun!.intensity = this.power
    if (this.sky) this.sky.intensity = this.fill
    RIM.color.value.copy(this.edge)
    RIM.viewFill.value = this.view
  }

  dispose(): void {
    this.restore()
    this.detach()
    this.scene.removeEventListener('childadded', this.added)
    this.surfaces.dispose()
  }
}

let day: Day | null = null
let field: Lighting | null = null
const cities = new Map<CityWorld, Lighting>()

function update(ctx: FeatureContext): void {
  if (!day) return
  const hour = day.settings.timeOfDay
  day.city = home(ctx.mode)
  day.field = !day.city && ctx.mode !== 'menu' && ctx.phase !== 'menu'
    && hour !== 'dawn' && hour !== 'dusk' && hour !== 'night'
}

const plugin: FeaturePlugin = {
  id: 'astra-sunlit-arena-rim',
  label: 'Sunlit paving and fighter rim light',
  mount(ctx) {
    const state = day = new Day()
    field = new Lighting(ctx.scene, state, false)
    const stop = onSettingsChange((s: Settings) => { state.settings = s })
    let unsubscribe: (() => void) | undefined
    void import('../../bases/city-expansion/graphics-settings-menu/index.ts').then(({ baseSettings }) => {
      if (state !== day) return
      state.shadows = baseSettings.get().shadows
      unsubscribe = baseSettings.onChange(now => { state.shadows = now.shadows })
    }).catch(e => console.warn('Sunlit arena settings unavailable', e))

    const build = around(CityWorld.prototype, 'build', (own, on) => async function (this: CityWorld, rest) {
      const ready = await own.call(this, rest)
      if (on() && ready && !cities.has(this)) cities.set(this, new Lighting(this.scene, state, true))
      return ready
    })
    const release = around(CityWorld.prototype, 'dispose', (own, on) => function (this: CityWorld) {
      if (on()) {
        cities.get(this)?.dispose()
        cities.delete(this)
      }
      own.call(this)
    })
    return () => {
      stop()
      unsubscribe?.()
      release()
      build()
      for (const city of cities.values()) city.dispose()
      cities.clear()
      field?.dispose()
      field = day = null
    }
  },
  onModeChange(ctx) {
    field?.restore()
    for (const city of cities.values()) city.restore()
    update(ctx)
  },
  update,
}
export default plugin
