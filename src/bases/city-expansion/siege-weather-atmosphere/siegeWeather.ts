// One city's living weather, and the page's list of them. See README.md.
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { LAYOUT } from '../../layout/index.ts'
import { makeBanks, makeMotes, makeStreaks, makeVeil, type AirLayer, type AirNow, type SharedAir, type VeilLayer } from './factionParticles.ts'
import { SiegeIntensityController, asIntensity } from './siegeIntensityController.ts'
import {
  SIEGE_WEATHER_BUDGET, WEATHER_PRESETS, gradeAt, isSiegeWeatherQuality, ramp, siegeWeatherTriangles,
  type GradeNow, type SiegeWeatherQuality, type WeatherPreset,
} from './weatherPresets.ts'

export interface SiegeWeatherOptions {
  faction: FactionId
  /** Added to it at once and taken out by `dispose()`. Without it, add `group` yourself. */
  scene?: THREE.Object3D
  /** The same seed gives the same weather. Default 1. */
  seed?: number
  /** Default: what `setSiegeWeatherQuality` last set for the page ('medium' at first). */
  quality?: SiegeWeatherQuality
  /** World height of the city's ground. Default 0. */
  groundY?: number
  /** How high its walls stand (Tide's gusts go over them). Default: a starter base's. */
  wallHeight?: number
  /** Weather only over this circle, for cities that share a world. Default: wherever the camera is. */
  area?: { x: number; z: number; radius: number }
  /** false: no veil over the sky, for a second city in the same picture. Default true. */
  sky?: boolean
  /** The scene's own lights and fog, dimmed and tinted while the siege presses and given back by `dispose()`. */
  sun?: THREE.Light
  fill?: THREE.Light
  fog?: THREE.Fog
  /** Towards the sun. Default: a little south of overhead. */
  sunDirection?: THREE.Vector3
  /** For people who asked their device for less motion: the wind stays as it is at peace, without gusts. */
  reduceMotion?: boolean
}

/** The longest step taken at once, s: a tab that comes back does not make everything jump. */
const LONGEST_STEP = 0.1

/**
 * A number of the scene's that is multiplied while this is up. If somebody else writes it meanwhile (the hour changes),
 * what they wrote is the new number to multiply.
 */
class Borrowed {
  private base: number
  private wrote: number
  private readonly read: () => number
  private readonly write: (v: number) => void

  constructor(read: () => number, write: (v: number) => void) {
    this.read = read
    this.write = write
    this.base = this.wrote = read()
  }

  scale(k: number): void {
    const v = this.read()
    if (v !== this.wrote) this.base = v
    this.write(this.base * k)
    this.wrote = this.read()
  }

  giveBack(): void {
    if (this.read() === this.wrote) this.write(this.base)
  }
}

/** The same for the fog's colour, which is leant toward the weather's. */
class BorrowedColor {
  private readonly base = new THREE.Color()
  private readonly wrote = new THREE.Color()
  private readonly lean = new THREE.Color()
  private readonly color: THREE.Color

  constructor(color: THREE.Color) {
    this.color = color
    this.base.copy(color)
    this.wrote.copy(color)
  }

  toward(r: number, g: number, b: number, k: number): void {
    if (!this.color.equals(this.wrote)) this.base.copy(this.color)
    this.color.copy(this.base).lerp(this.lean.setRGB(r, g, b), k)
    this.wrote.copy(this.color)
  }

  giveBack(): void {
    if (this.color.equals(this.wrote)) this.color.copy(this.base)
  }
}

const live = new Set<SiegeWeather>()
let pageQuality: SiegeWeatherQuality = 'medium'
let pageIntensity = 0

export class SiegeWeather {
  readonly faction: FactionId
  readonly preset: Readonly<WeatherPreset>
  /** Everything that is drawn. World coordinates: leave it unmoved. */
  readonly group = new THREE.Group()
  /** Numbers for a host that sets its light itself; `exposure` is always the host's to use. Rewritten by every `update`. */
  readonly grade: Readonly<GradeNow>
  private readonly gradeNow: GradeNow = { sun: 1, fill: 1, fogNear: 1, fogFar: 1, fogColor: [1, 1, 1], fogTint: 0, exposure: 1 }
  private readonly control: SiegeIntensityController
  private readonly shared: SharedAir
  private readonly motes: AirLayer
  private readonly banks: AirLayer
  private readonly streaks: AirLayer
  private readonly veil: VeilLayer | null
  private readonly now: AirNow = { dt: 0, intensity: 0, wind: 0, gust: 0, shown: 0 }
  private readonly still: boolean
  private readonly sun: Borrowed | null
  private readonly fill: Borrowed | null
  private readonly fog: { near: Borrowed; far: Borrowed; color: BorrowedColor } | null
  private level: SiegeWeatherQuality
  private gone = false

  constructor(options: SiegeWeatherOptions) {
    if (!FACTION_IDS.includes(options.faction)) throw new Error(`siege weather: no faction called ${String(options.faction)}`)
    const seed = options.seed ?? 1
    this.faction = options.faction
    this.preset = WEATHER_PRESETS[options.faction]
    this.grade = this.gradeNow
    this.level = isSiegeWeatherQuality(options.quality) ? options.quality : pageQuality
    this.still = options.reduceMotion ?? false
    this.control = new SiegeIntensityController(seed, pageIntensity)
    const a = options.area
    this.shared = {
      uCity: { value: new THREE.Vector3(a?.x ?? 0, a?.z ?? 0, a?.radius ?? 0) },
      uFloor: { value: options.groundY ?? 0 },
      uWall: { value: options.wallHeight ?? LAYOUT.wallHeight },
      uSun: { value: (options.sunDirection?.clone() ?? new THREE.Vector3(0.35, 0.75, 0.55)).normalize() },
      uDay: { value: new THREE.Color(1, 1, 1) },
    }
    this.motes = makeMotes(this.preset, this.shared, seed)
    this.banks = makeBanks(this.preset, this.shared, seed)
    this.streaks = makeStreaks(this.preset, this.shared, seed)
    this.veil = options.sky === false ? null : makeVeil(this.preset, this.shared)

    this.group.name = `siege-weather-${this.faction}`
    this.group.add(this.banks.mesh, this.streaks.mesh, this.motes.mesh)
    if (this.veil) this.group.add(this.veil.mesh)
    this.group.traverse((o) => {
      // the game's own marks: already at world height, and nothing for the contact shading to look at
      o.userData.onTerrain = true
      o.userData.noAO = true
      o.raycast = () => {}
      o.matrixAutoUpdate = false
    })

    const { sun, fill, fog } = options
    this.sun = sun ? new Borrowed(() => sun.intensity, (v) => { sun.intensity = v }) : null
    this.fill = fill ? new Borrowed(() => fill.intensity, (v) => { fill.intensity = v }) : null
    this.fog = fog
      ? {
          near: new Borrowed(() => fog.near, (v) => { fog.near = v }),
          far: new Borrowed(() => fog.far, (v) => { fog.far = v }),
          color: new BorrowedColor(fog.color),
        }
      : null

    this.update(0)
    options.scene?.add(this.group)
    live.add(this)
  }

  /** 0 peace .. 1 the height of the assault. It eases there; call it as often as you like. */
  setSiegeIntensity(intensity: number, atOnce = false): void {
    this.control.set(intensity, atOnce)
  }

  /** The intensity shown now, still on its way to what was set. */
  get intensity(): number {
    return this.control.level
  }

  get quality(): SiegeWeatherQuality {
    return this.level
  }

  /** Counts only: it can be called in the middle of a fight, no shader is compiled. */
  setQuality(quality: SiegeWeatherQuality): void {
    if (isSiegeWeatherQuality(quality)) this.level = quality
  }

  /**
   * The hour's light on snow, haze, ash and cloud: 1 by day, about 0.15 on a dark night, tinted by `color` if given.
   * Embers and forge glow shine by themselves.
   */
  setDaylight(light: number, color?: THREE.Color): void {
    const k = Math.max(0, Number.isFinite(light) ? light : 1)
    if (color) this.shared.uDay.value.copy(color).multiplyScalar(k)
    else this.shared.uDay.value.setScalar(k)
  }

  setSunDirection(direction: THREE.Vector3): void {
    if (direction.lengthSq() > 0) this.shared.uSun.value.copy(direction).normalize()
  }

  /** Once a frame, `dt` in seconds. No camera is needed. */
  update(dt: number): void {
    if (this.gone) return
    const step = dt > 0 ? Math.min(dt, LONGEST_STEP) : 0
    const k = this.control.update(step)
    const p = this.preset
    const now = this.now
    now.dt = step
    now.intensity = k
    now.gust = this.still ? 0 : this.control.gust
    now.wind = this.still ? p.wind[0] : ramp(p.wind, k) * (1 + ramp(p.gusts, k) * (now.gust - 0.25))

    const most = SIEGE_WEATHER_BUDGET[this.level]
    now.shown = most.motes * ramp(p.moteShare, k)
    this.motes.update(now)
    now.shown = most.banks * ramp(p.bank.share, k)
    this.banks.update(now)
    now.shown = this.still ? 0 : most.streaks * ramp(p.streak.share, k)
    this.streaks.update(now)
    this.veil?.update(now)

    const g = gradeAt(p, k, this.gradeNow)
    this.sun?.scale(g.sun)
    this.fill?.scale(g.fill)
    if (this.fog) {
      const day = this.shared.uDay.value
      this.fog.near.scale(g.fogNear)
      this.fog.far.scale(g.fogFar)
      this.fog.color.toward(g.fogColor[0] * day.r, g.fogColor[1] * day.g, g.fogColor[2] * day.b, g.fogTint)
    }
  }

  info(): { faction: FactionId; quality: SiegeWeatherQuality; intensity: number; target: number; wind: number; drawCalls: number; motes: number; banks: number; streaks: number; triangles: number } {
    const n = (l: AirLayer): number => l.mesh.geometry.instanceCount
    const shown = { motes: n(this.motes), banks: n(this.banks), streaks: n(this.streaks) }
    return {
      faction: this.faction, quality: this.level, intensity: this.control.level, target: this.control.target, wind: this.now.wind,
      drawCalls: this.group.children.filter((c) => c.visible).length, ...shown, triangles: siegeWeatherTriangles(shown) - (this.veil ? 0 : 1),
    }
  }

  /** Takes it out of the scene, gives the light and fog back and frees all it holds. Safe to call twice. */
  dispose(): void {
    if (this.gone) return
    this.gone = true
    live.delete(this)
    this.group.removeFromParent()
    this.sun?.giveBack()
    this.fill?.giveBack()
    this.fog?.near.giveBack()
    this.fog?.far.giveBack()
    this.fog?.color.giveBack()
    for (const l of [this.motes, this.banks, this.streaks, this.veil]) {
      // (the noise texture is the game's own, shared by all of its elements: it stays)
      l?.mesh.geometry.dispose()
      l?.mesh.material.dispose()
    }
    this.group.clear()
  }
}

export function createSiegeWeather(options: SiegeWeatherOptions): SiegeWeather {
  return new SiegeWeather(options)
}

/** How hard the siege presses, 0..1, on every city on the page and those made later. */
export function setSiegeIntensity(intensity: number, atOnce = false): void {
  pageIntensity = asIntensity(intensity, pageIntensity)
  for (const w of live) w.setSiegeIntensity(pageIntensity, atOnce)
}

/** Every city on the page, and those made later without a quality of their own. */
export function setSiegeWeatherQuality(quality: SiegeWeatherQuality): void {
  if (!isSiegeWeatherQuality(quality)) return
  pageQuality = quality
  for (const w of live) w.setQuality(quality)
}
