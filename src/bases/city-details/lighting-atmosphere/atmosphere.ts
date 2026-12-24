// A city's light and air: sun and rim and sky light, fog, fires, smoke, motes and beams, for one faction at one
// hour, blending to any other. See README.md for how to wire it in.
import * as THREE from 'three'
import { type FactionId } from '../../core/index.ts'
import { starterBaseLayout } from '../../layout/index.ts'
import {
  MOTE_BOX,
  airUniforms,
  makeFlames,
  makeMotes,
  makeShafts,
  makeSmoke,
  setAir,
} from './effects.ts'
import { FIRE, FIRE_LIGHT, flicker, newSlots, pickFires, reachLevel, stepSlots } from './fires.ts'
import { buildFixtures, type Fixtures } from './fixtures.ts'
import { cityPlaces, firePoint, type CityPlaces } from './places.ts'
import {
  atmosphereLook,
  ease,
  mixLook,
  sunDirection,
  themeFor,
  type AtmosphereLook,
  type ThemeConfig,
  type TimeOfDay,
} from './presets.ts'
import { airNoise } from './textures.ts'

export type AtmosphereQuality = 'low' | 'medium' | 'high'

/** What each quality pays for. Fixed when the atmosphere is made: changing the lights later would recompile everything. */
export const QUALITY: Readonly<Record<AtmosphereQuality, { lights: number; motes: number; puffs: number; shafts: number; shadowMap: number; texture: number }>> = {
  low: { lights: 2, motes: 90, puffs: 14, shafts: 4, shadowMap: 1024, texture: 128 },
  medium: { lights: 4, motes: 190, puffs: 22, shafts: 6, shadowMap: 1024, texture: 256 },
  high: { lights: 6, motes: 340, puffs: 32, shafts: 8, shadowMap: 2048, texture: 256 },
}

export interface CityAtmosphereOptions {
  faction: FactionId
  /** The same faction, seed and theme always give the same city. Default 1. */
  seed?: number
  time?: TimeOfDay
  /** Changes to the faction's own theme. */
  theme?: Partial<ThemeConfig>
  /** Where the fires, chimneys and plaza are. Default: read off `starterBaseLayout(faction, seed)`. */
  places?: CityPlaces
  quality?: AtmosphereQuality
  /** Draw the braziers, lanterns and hearth. False where something else already draws them. */
  fixtures?: boolean
  /** Add the sun, rim and sky lights and the fog. False for a second city in a scene that has them. */
  sky?: boolean
  /** Let the sun cast shadows over the city. */
  shadows?: boolean
}

export interface AtmosphereInfo {
  faction: FactionId
  time: TimeOfDay
  blending: boolean
  fires: number
  lights: number
  lit: number
}

export interface CityAtmosphere {
  /** Everything that stands in the city; move or turn it to put the city elsewhere. */
  readonly root: THREE.Group
  /** The look right now. `exposure` and `envIntensity` are for the host to apply. */
  readonly look: Readonly<AtmosphereLook>
  readonly places: CityPlaces
  /** Blends to an hour over `seconds` (default 4; 0 = at once). */
  setTimeOfDay: (time: TimeOfDay, seconds?: number) => void
  /** Turns the city into another faction's; colours blend over `seconds` (default 1.5), fixtures change at once. */
  setFaction: (faction: FactionId, theme?: Partial<ThemeConfig>, seconds?: number) => void
  /** Once a frame. `cameraPos` is in world space. */
  update: (dt: number, cameraPos: Readonly<{ x: number; y: number; z: number }>) => void
  info: () => AtmosphereInfo
  /** More smoke in this air (one draw call): it bends in the same wind and takes the same light. The caller places
   *  it and frees its geometry and material. */
  smoke: (vents: CityPlaces['vents'], puffs: number, seed: number) => THREE.Mesh
  /** Takes everything out, frees it and gives the scene its old fog back. */
  dispose: () => void
}

/** The wind blows this way (yaw). */
const WIND_YAW = 0.9
/** The city fits in this radius: the sun's shadow box, and how far its lights stand off. */
const REACH = 56

/** Lights hang this far in front of their fire, so the wall behind it is not burnt white. */
const LIGHT_OUT = { brazier: 0.55, lantern: 0, hearth: 0.5 } as const
const PALE = new THREE.Color(1, 0.86, 0.66)

export function createCityAtmosphere(scene: THREE.Scene, options: CityAtmosphereOptions): CityAtmosphere {
  const { seed = 1, fixtures: wantFixtures = true, sky = true, shadows = false } = options
  const q = QUALITY[options.quality ?? 'medium']
  let faction = options.faction
  let theme = options.theme
  let time = options.time ?? 'goldenHour'
  let gone = false

  const root = new THREE.Group()
  root.name = 'city-atmosphere'
  scene.add(root)

  let from = atmosphereLook(faction, time, theme)
  let to = from
  let look = from
  let blendT = 1
  let blendLen = 1

  // ---- sun, rim, sky light, fog
  const sun = new THREE.DirectionalLight()
  const rim = new THREE.DirectionalLight()
  const hemi = new THREE.HemisphereLight()
  const fog = new THREE.FogExp2(0xffffff, 0)
  const ownFog = scene.fog
  if (sky) {
    sun.name = 'city-sun'
    rim.name = 'city-rim'
    hemi.name = 'city-sky'
    if (shadows) {
      sun.castShadow = true
      sun.shadow.mapSize.set(q.shadowMap, q.shadowMap)
      const c = sun.shadow.camera
      c.left = c.bottom = -REACH
      c.right = c.top = REACH
      c.near = 1
      c.far = REACH * 3
      sun.shadow.bias = -0.0004
      sun.shadow.normalBias = 0.05
    }
    root.add(sun, sun.target, rim, rim.target, hemi)
    scene.fog = fog
  }

  // ---- fires, smoke, motes, beams
  const noise = airNoise(seed)
  const air = airUniforms(noise, WIND_YAW)
  const lights = Array.from({ length: q.lights }, (_, i) => {
    const l = new THREE.PointLight(0xffffff, 0, 15, 2)
    l.name = `city-fire-light-${i}`
    root.add(l)
    return l
  })
  let slots = newSlots(q.lights)
  let deal = 0
  let dealt: number[] = []
  let places: CityPlaces
  let spots: { x: number; y: number; z: number; kind: CityPlaces['fires'][number]['kind']; phase: number; scale: number; ox: number; oz: number }[] = []
  let fixtures: Fixtures | null = null
  let effects: THREE.Mesh[] = []

  const free = (meshes: readonly THREE.Mesh[]): void => {
    for (const mesh of meshes) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
    }
  }

  const build = (): void => {
    const old = effects
    fixtures?.dispose()
    places = options.places ?? cityPlaces(starterBaseLayout(faction, seed), seed)
    spots = places.fires.map((f) => ({
      ...firePoint(f),
      kind: f.kind,
      phase: f.phase,
      scale: f.scale,
      ox: Math.sin(f.yaw) * LIGHT_OUT[f.kind],
      oz: Math.cos(f.yaw) * LIGHT_OUT[f.kind],
    }))
    fixtures = wantFixtures ? buildFixtures(root, places.fires, faction, themeFor(faction, theme), seed, shadows, q.texture) : null
    air.uClimate.value.set(+(faction === 'flame'), +(faction === 'tide'), +(faction === 'gale'))
    effects = [makeFlames(places, air), makeSmoke(places, air, q.puffs, seed), makeMotes(air, q.motes, seed), makeShafts(places, air, q.shafts, seed)]
    root.add(...effects)
    // after the new ones are in, so three.js keeps the programs they share
    free(old)
    slots = newSlots(q.lights)
    deal = 0
    for (const l of lights) l.intensity = 0
  }

  const apply = (): void => {
    if (sky) {
      const s = sunDirection(look.sunAzimuth, look.sunElevation)
      sun.position.set(...s).multiplyScalar(REACH * 1.5)
      sun.color.setRGB(...look.sunColor)
      sun.intensity = look.sunIntensity
      // opposite the sun and a little to its side, low enough to run along edges
      rim.position.set(...sunDirection(look.sunAzimuth + 158, 24)).multiplyScalar(REACH)
      rim.color.setRGB(...look.rimColor)
      rim.intensity = look.rimIntensity
      hemi.color.setRGB(...look.hemiSky)
      hemi.groundColor.setRGB(...look.hemiGround)
      hemi.intensity = look.hemiIntensity
      fog.color.setRGB(...look.fogColor)
      fog.density = look.fogDensity
    }
    setAir(air, look)
  }

  const blendTo = (seconds: number): void => {
    from = look
    to = atmosphereLook(faction, time, theme)
    blendLen = seconds
    blendT = seconds > 0 ? 0 : 1
    if (blendT === 1) {
      look = to
      apply()
    }
  }

  build()
  apply()

  const cam = new THREE.Vector3()
  const wrap = (v: number, size: number): number => ((v % size) + size) % size

  return {
    root,
    get look() {
      return look
    },
    get places() {
      return places
    },
    setTimeOfDay(next, seconds = 4) {
      if (gone || next === time) return
      time = next
      blendTo(seconds)
    },
    setFaction(next, change, seconds = 1.5) {
      if (gone || (next === faction && change === theme)) return
      faction = next
      theme = change
      build()
      blendTo(seconds)
    },
    update(dt, cameraPos) {
      if (gone) return
      const step = Math.min(0.1, Math.max(0, dt))
      air.uTime.value = (air.uTime.value + step) % 7200
      if (blendT < 1) {
        blendT = Math.min(1, blendT + step / blendLen)
        look = blendT === 1 ? to : mixLook(from, to, ease(blendT))
        apply()
      }
      root.updateWorldMatrix(true, false)
      cam.set(cameraPos.x, cameraPos.y, cameraPos.z)
      root.worldToLocal(cam)
      air.uCam.value.copy(cam)
      // carried along here and wrapped at the box, so a change of wind never makes the motes jump
      const d = air.uDrift.value
      const w = air.uWindDir.value
      d.set(
        wrap(d.x + w.x * look.wind * step, MOTE_BOX.x),
        wrap(d.y + look.moteRise * step, MOTE_BOX.y),
        wrap(d.z + w.y * look.wind * step, MOTE_BOX.z),
      )

      deal -= step
      if (deal <= 0) {
        deal = FIRE.every
        dealt = pickFires(spots, cam, lights.length, new Set(slots.map((s) => s.at)), look.lamps > 0.02)
      }
      stepSlots(slots, dealt, step)
      const now = air.uTime.value
      slots.forEach((s, i) => {
        const l = lights[i]
        const f = spots[s.at]
        if (!f) {
          l.intensity = 0
          return
        }
        const kind = FIRE_LIGHT[f.kind]
        const lamp = f.kind === 'lantern'
        const flick = flicker(now, f.phase, kind.flicker)
        // the flame moves, so what it lights moves with it
        l.position.set(f.x + f.ox + (flick - 1) * 0.12, f.y + 0.3 + (flick - 1) * 0.25, f.z + f.oz)
        // paler than the flame looks, or stone in its light goes a flat red
        l.color.setRGB(...(lamp ? look.lampColor : look.fireColor)).lerp(PALE, 0.14)
        l.distance = kind.distance * f.scale
        l.intensity =
          kind.intensity * (lamp ? look.lamps : look.fire) * flick * s.level * reachLevel(Math.hypot(f.x - cam.x, f.y - cam.y, f.z - cam.z))
      })
      fixtures?.light(look, flicker(now, 0, 0.12))
    },
    smoke: (vents, puffs, salt) => makeSmoke({ ...places, vents }, air, puffs, salt),
    info: () => ({
      faction,
      time,
      blending: blendT < 1,
      fires: spots.length,
      lights: lights.length,
      lit: lights.filter((l) => l.intensity > 0).length,
    }),
    dispose() {
      if (gone) return
      gone = true
      fixtures?.dispose()
      free(effects)
      noise.dispose()
      sun.dispose()
      rim.dispose()
      hemi.dispose()
      for (const l of lights) l.dispose()
      root.clear()
      root.removeFromParent()
      if (scene.fog === fog) scene.fog = ownFog
    },
  }
}
