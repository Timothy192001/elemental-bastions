// Golden-hour cinematic lighting: whenever the sun is low and warm (the game's late-afternoon gold, the factions' sunset
// skies, the walkable base's golden hour and its dawn), a warmer, deeper key from a sun laid a little lower for longer
// shadows, a cooler sky fill so the shade reads blue against it, warm light thrown back off the ground, and a sky that runs
// from an amber horizon to a deeper blue top. Noon, the clear daylight of the one-on-one arenas, rain, dusk and night are
// left exactly as they are. Nothing on the page, no light added, no shader made. See README.md.
import * as THREE from 'three'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { ARENA_LIGHT } from '../../game/arena-light.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { GoldenLayer, type Frame } from './layer.ts'
import { GOLDEN } from './rules.ts'

const home = (mode: string): boolean => mode === 'city' || mode === 'visit' || mode === 'base'

/** What runs now: for checks and the lab (read only). */
export const golden: { match: GoldenLayer | null; cities: GoldenLayer[] } = { match: null, cities: [] }

class Watch {
  quality: Settings['quality'] = 'auto'
  calm = false
  phone = false
  phase = ''
  readonly frame: Frame = { on: false, snap: false, reach: 0 }
  read(s: Settings): void {
    this.quality = s.quality
    this.calm = s.reduceMotion
  }
}

let watch: Watch | null = null

/** The walkable base's own lights (`lighting-atmosphere`): the sun is the city's clock's, so it is never moved here. */
function cityLayer(city: CityWorld): GoldenLayer | null {
  const air = city.scene.children.find((o) => o.name === 'city-atmosphere')
  const sun = air?.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight && o.name === 'city-sun')
  if (!sun) return null
  const hemi = air!.children.find((o): o is THREE.HemisphereLight => o instanceof THREE.HemisphereLight) ?? null
  return new GoldenLayer(city.scene, sun, hemi, null, false)
}

function step(ctx: FeatureContext, dt: number): void {
  const w = watch
  if (!w) return
  const mode = ctx.mode
  const f = w.frame
  f.snap = w.calm
  const match = golden.match
  if (ctx.phase !== w.phase) {
    // the field comes up behind the loading screen: its light is whole on the first frame drawn
    w.phase = ctx.phase
    match?.jump()
  }
  if (match) {
    f.on = !home(mode) && mode !== 'menu' && ctx.phase !== 'menu'
    const r = ctx.renderer as Partial<THREE.WebGLRenderer>
    f.reach = w.quality === 'low' || !r.shadowMap?.enabled ? 0 : w.phone ? GOLDEN.phoneDrop : 1
    match.measure(dt, f)
  }
  const list = golden.cities
  if (list.length) {
    f.on = home(mode)
    f.reach = 0
    for (let i = 0; i < list.length; i++) list[i].measure(dt, f)
  }
}

const plugin: FeaturePlugin = {
  id: 'astra-golden-hour-cinematic-lighting',
  label: 'Golden-hour cinematic lighting',
  mount(ctx) {
    const w = (watch = new Watch())
    w.phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
    w.read(getSettings())
    const stop = onSettingsChange((s) => w.read(s))
    const scene = ctx.scene
    const sun = scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight)
    const hemi = scene.children.find((o): o is THREE.HemisphereLight => o instanceof THREE.HemisphereLight) ?? null
    golden.match = sun ? new GoldenLayer(scene, sun, hemi, ARENA_LIGHT.bounce.value, true) : null
    if (!sun) console.warn('golden hour: the field has no sun')

    const layers = new Map<CityWorld, GoldenLayer>()
    const build = around(CityWorld.prototype, 'build', (own, on) => async function (this: CityWorld, rest) {
      const ready = await own.call(this, rest)
      if (on() && ready && watch === w && !layers.has(this)) {
        const layer = cityLayer(this)
        if (layer) {
          layer.jump()
          layers.set(this, layer)
          golden.cities.push(layer)
        }
      }
      return ready
    })
    const release = around(CityWorld.prototype, 'dispose', (own, on) => function (this: CityWorld) {
      const layer = on() ? layers.get(this) : undefined
      if (layer) {
        layer.dispose()
        layers.delete(this)
        golden.cities.splice(golden.cities.indexOf(layer), 1)
      }
      own.call(this)
    })
    return () => {
      stop()
      release()
      build()
      for (const layer of layers.values()) layer.dispose()
      layers.clear()
      golden.cities.length = 0
      golden.match?.dispose()
      golden.match = null
      if (watch === w) watch = null
    }
  },
  onModeChange(ctx) {
    // a new mode opens behind its loading screen: its light is there from the first frame, never faded in
    golden.match?.jump()
    for (let i = 0; i < golden.cities.length; i++) golden.cities[i].jump()
    step(ctx, 0)
  },
  update: step,
}

export default plugin
