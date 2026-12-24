// One city's sky and weather, and the page's list of them. See README.md.
import * as THREE from 'three'
import { clamp, type FactionId } from '../../core/index.ts'
import { makeAurora, makeParticles, makeShafts, makeStreamers, type SharedUniforms, type WeatherLayer } from './layers.ts'
import { WEATHER_BUDGET, isWeatherFaction, isWeatherQuality, weatherLook, weatherTriangles, windTravel, type LightLook, type WeatherBudget, type WeatherLook, type WeatherQuality } from './presets.ts'
import { makeSky } from './sky.ts'
import { dropTextures, holdTextures } from './textures.ts'

export interface FactionWeatherOptions {
  faction: FactionId
  /** The same seed gives the same sky and weather; another one a slightly different day. Default 1. */
  seed?: number
  /** Default: what `setWeatherQuality` last set for the page ('medium' at first). */
  quality?: WeatherQuality
  /** Added to it at once and taken out by `dispose()`. Without it, add `system.group` yourself. */
  scene?: THREE.Object3D
  /** false for weather only: a second district in view, or a scene that has its own sky. Default true. */
  sky?: boolean
  /** Weather only over this circle (world metres). Default: wherever the camera is. */
  area?: { x: number; z: number; radius: number }
  /** World height of the ground, where embers start and beams end. Default 0. */
  groundY?: number
}

/** A place where hot air rises; the shape the game's `PostFX.setHeat` takes for its fires. */
export interface HeatSource {
  x: number
  y: number
  z: number
  r: number
  h: number
}

/** The longest step taken at once, s: a tab that comes back does not make everything jump. */
const LONGEST_STEP = 0.1

const live = new Set<FactionWeatherSystem>()
let pageQuality: WeatherQuality = 'medium'

export class FactionWeatherSystem {
  readonly faction: FactionId
  readonly seed: number
  readonly look: Readonly<WeatherLook>
  /** Everything that is drawn. World coordinates: leave it unmoved. */
  readonly group = new THREE.Group()
  private readonly shared: SharedUniforms
  private readonly sky: ReturnType<typeof makeSky> | null
  private readonly layers: { mesh: WeatherLayer; count: (b: WeatherBudget) => number }[] = []
  private readonly area: FactionWeatherOptions['area']
  private level: WeatherQuality
  private gone = false

  constructor(options: FactionWeatherOptions) {
    if (!isWeatherFaction(options.faction)) throw new Error(`faction weather: no faction called ${String(options.faction)}`)
    const look = weatherLook(options.faction, options.seed ?? 1)
    this.look = look
    this.faction = look.faction
    this.seed = look.seed
    this.area = options.area
    this.level = options.quality ?? pageQuality
    const area = options.area
    this.shared = {
      uTime: { value: 0 },
      uBlown: { value: new THREE.Vector2() },
      uArea: { value: new THREE.Vector3(area?.x ?? 0, area?.z ?? 0, area?.radius ?? 0) },
      uFloor: { value: options.groundY ?? 0 },
      uSun: { value: new THREE.Vector3(...look.skySun) },
      uStrength: { value: 1 },
      uBox: { value: 1 },
    }

    const { noise, sprites } = holdTextures()
    this.sky = options.sky === false ? null : makeSky(look, noise, this.shared.uTime)
    if (this.sky) this.group.add(this.sky)
    // the aurora belongs to the sky
    if (look.aurora && this.sky) this.layers.push({ mesh: makeAurora(look, look.aurora, this.shared, noise), count: (b) => b.curtains })
    if (look.shafts) this.layers.push({ mesh: makeShafts(look, look.shafts, this.shared, noise), count: (b) => b.shafts })
    if (look.streamers) this.layers.push({ mesh: makeStreamers(look, look.streamers, this.shared), count: (b) => b.streamers })
    this.layers.push({ mesh: makeParticles(look, this.shared, sprites), count: (b) => b.particles })
    for (const l of this.layers) this.group.add(l.mesh)

    this.group.name = `faction-weather-${look.faction}`
    this.group.traverse((o) => {
      // the game's own marks: already at world height, and nothing for the contact shading to look at
      o.userData.onTerrain = true
      o.userData.noAO = true
      o.raycast = () => {}
    })
    this.group.matrixAutoUpdate = false
    for (const c of this.group.children) c.matrixAutoUpdate = false

    this.setWeatherQuality(this.level)
    this.update(0)
    options.scene?.add(this.group)
    live.add(this)
  }

  get quality(): WeatherQuality {
    return this.level
  }

  get disposed(): boolean {
    return this.gone
  }

  /** What to light the city with so it sits under this sky (sun, sky fill, fog, exposure). */
  get light(): Readonly<LightLook> {
    return this.look.light
  }

  /** Counts and uniforms only: it can be called in the middle of a fight, no shader is compiled. */
  setWeatherQuality(quality: WeatherQuality): void {
    if (!isWeatherQuality(quality) || this.gone) return
    this.level = quality
    const b = WEATHER_BUDGET[quality]
    this.shared.uBox.value = b.box
    if (this.sky) this.sky.material.uniforms.uDetail.value = b.cloudDetail
    for (const l of this.layers) l.mesh.geometry.instanceCount = l.count(b)
  }

  /** How much weather there is, 0 (none, nothing is drawn but the sky) .. 1. */
  setIntensity(k: number): void {
    const v = Number.isFinite(k) ? clamp(k, 0, 1) : 1
    this.shared.uStrength.value = v
    for (const l of this.layers) l.mesh.visible = v > 0
  }

  /** Once a frame, `dt` in seconds. No camera is needed. */
  update(dt: number): void {
    if (this.gone) return
    const t = this.shared.uTime
    if (dt > 0) t.value += Math.min(dt, LONGEST_STEP)
    const { wind, sky, seed } = this.look
    const run = windTravel(t.value, wind.gust)
    this.shared.uBlown.value.set(wind.x, wind.z).multiplyScalar(run * wind.speed)
    // clouds are at rest in the wind, so the picture runs the other way
    const far = -t.value * sky.cloudSpeed
    ;(this.sky?.material.uniforms.uDrift.value as THREE.Vector4 | undefined)?.set((seed % 97) * 1.31, (seed % 89) * 1.73, wind.x * far * 10, wind.z * far * 10)
  }

  /** Spots of rising heat (Flame only), for a screen-space shimmer such as the game's `PostFX.setHeat`. */
  heatSources(): HeatSource[] {
    if (this.look.shafts?.kind !== 'veil') return []
    const at = this.area ?? { x: 0, z: 0, radius: 40 }
    const y = this.shared.uFloor.value
    return Array.from({ length: 4 }, (_, i) => {
      const a = ((i + (this.seed % 7) / 7) / 4) * Math.PI * 2
      const r = at.radius * (0.35 + 0.1 * (i % 2))
      return { x: at.x + Math.sin(a) * r, y, z: at.z + Math.cos(a) * r, r: 4, h: 5 }
    })
  }

  info(): { faction: FactionId; seed: number; quality: WeatherQuality; drawCalls: number; triangles: number; time: number } {
    const triangles = weatherTriangles(this.sky ? this.look : { ...this.look, aurora: null }, this.level) - (this.sky ? 0 : 2)
    return { faction: this.faction, seed: this.seed, quality: this.level, drawCalls: this.group.children.length, triangles, time: this.shared.uTime.value }
  }

  /** Takes it out of the scene and frees all it holds. Safe to call twice. */
  dispose(): void {
    if (this.gone) return
    this.gone = true
    live.delete(this)
    this.group.removeFromParent()
    if (this.sky) {
      this.sky.geometry.dispose()
      this.sky.material.dispose()
    }
    for (const l of this.layers) {
      l.mesh.geometry.dispose()
      l.mesh.material.dispose()
    }
    this.layers.length = 0
    this.group.clear()
    dropTextures()
  }
}

export function createFactionWeather(options: FactionWeatherOptions): FactionWeatherSystem {
  return new FactionWeatherSystem(options)
}

/** Sets every city on the page, and those made later without a quality of their own. */
export function setWeatherQuality(quality: WeatherQuality): void {
  if (!isWeatherQuality(quality)) return
  pageQuality = quality
  for (const s of live) s.setWeatherQuality(quality)
}

/** Steps every city on the page. Use this or each system's own `update`, not both. */
export function update(dt: number): void {
  for (const s of live) s.update(dt)
}

/** Takes down every city's weather on the page. */
export function dispose(): void {
  for (const s of [...live]) s.dispose()
}
