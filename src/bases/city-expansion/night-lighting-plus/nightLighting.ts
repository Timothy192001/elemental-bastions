// Night in a walkable city, laid over the light that is there already (`createCityAtmosphere`): it finds that one's
// lights and lamps, adds what they leave out, and takes everything away again. See README.md for the wiring.
import * as THREE from 'three'
import { FIRE_LIGHT, sunDirection, type CityAtmosphere } from '../../city-details/lighting-atmosphere/index.ts'
import { LampGround } from './lampGround.ts'
import { lampsFrom, moonShare, nightShare, waver, type Lamp } from './lamps.ts'
import { LanternLightPool } from './lanternLightPool.ts'
import { addMoonRimTo, setMoonRim } from './moonRim.ts'
import { ShadowQuality, type ShadowTier } from './shadowQuality.ts'

/** Real lights added to the atmosphere's own 2 / 4 / 6. Every lit material pays for each of them. */
export const NIGHT_LIGHTS: Readonly<Record<ShadowTier, number>> = { low: 1, medium: 3, high: 5 }

export interface NightLightingOptions {
  /** The city's light. Its lamps, colours and sun (or moon) are used; it goes on as before. */
  air: Pick<CityAtmosphere, 'root' | 'look' | 'places'>
  quality: ShadowTier
  /** Lanterns and torches the atmosphere does not know of (another quarter's), in its root's space. */
  extra?: readonly Lamp[]
  /** Height of the ground, in the root's space like every place here (the world's, unless somebody moved the root).
   *  Default flat at 0. */
  groundAt?: (x: number, z: number) => number
  /** Overrides `NIGHT_LIGHTS`. */
  lights?: number
  /** 0..1: how much flames are stilled. 1 for people who asked for less motion. */
  calm?: number
  /** Leave the shadow light to somebody else. */
  shadows?: boolean
}

export interface NightFrame {
  camera: THREE.Camera
  /** Who the shadow's box follows. */
  player: Readonly<{ x: number; y?: number; z: number }>
  /** Everybody lamps throw a shadow of, the player too. */
  people?: readonly Readonly<{ x: number; z: number; radius?: number }>[]
}

export interface NightInfo {
  night: number
  lamps: number
  lights: number
  lit: number
  lampShadows: number
  shadow: { on: boolean; step: number; map: number; half: number; every: number }
}

export interface NightLighting {
  /** The moon's edge on everything under `root`. Before the first frame, for it changes the materials' programs. */
  rim: (root: THREE.Object3D) => number
  /** Once a frame, after `air.update`. `dt` in seconds and not clamped: slow frames are how it knows. */
  update: (dt: number, frame: NightFrame) => void
  info: () => NightInfo
  dispose: () => void
}

/** Make it right after the atmosphere and before the first frame: it adds lights, and that compiles materials anew. */
export function createNightLighting(options: NightLightingOptions): NightLighting {
  const { air, quality, extra = [], calm = 0 } = options
  const groundAt = options.groundAt ?? ((): number => 0)
  const { root } = air
  const pool = new LanternLightPool(options.lights ?? NIGHT_LIGHTS[quality])
  const ground = new LampGround()
  root.add(pool.group, ground.group)

  const fires: THREE.PointLight[] = []
  let sun: THREE.DirectionalLight | null = null
  for (const o of root.children) {
    if ((o as THREE.PointLight).isPointLight) fires.push(o as THREE.PointLight)
    if (o.name === 'city-sun') sun = o as THREE.DirectionalLight
  }
  const shadow = new ShadowQuality(options.shadows === false ? null : sun, quality)

  let places: unknown = null
  let lamps: Lamp[] = []
  let level = new Float32Array(0)
  let served = new Float32Array(0)
  /** which flame's light of the atmosphere's stands at a lamp */
  const taken: THREE.Vector3[] = []
  const reread = (): void => {
    places = air.places
    lamps = [...lampsFrom(air.places, groundAt), ...extra]
    level = new Float32Array(lamps.length)
    served = new Float32Array(lamps.length)
    pool.setLamps(lamps)
    ground.setLamps(lamps, groundAt)
  }
  reread()

  const eye = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  const player = new THREE.Vector3()
  const back = new THREE.Matrix4()
  const w = { level: 1, x: 0, z: 0, low: 0 }
  const NOBODY: readonly { x: number; z: number }[] = []
  let time = 0
  let night = 0
  let gone = false

  return {
    rim: (o) => addMoonRimTo(o),
    update(dt, { camera, player: who, people = NOBODY }) {
      if (gone) return
      // the atmosphere has turned into another faction's city
      if (air.places !== places) reread()
      const step = Math.min(0.1, Math.max(0, dt))
      time = (time + step) % 7200
      const { look } = air
      night = nightShare(look)
      const moon = moonShare(look)
      const dir = sunDirection(look.sunAzimuth, look.sunElevation)

      root.updateWorldMatrix(true, false)
      back.copy(root.matrixWorld).invert()
      camera.getWorldPosition(eye).applyMatrix4(back)
      camera.getWorldDirection(ahead).transformDirection(back)
      player.set(who.x, who.y ?? 0, who.z)

      taken.length = 0
      for (const l of fires) if (l.intensity > 0.01) taken.push(l.position)
      lamps.forEach((l, i) => {
        level[i] = night * (l.kind === 'lantern' ? look.lamps : look.fire) * waver(time, l.phase, l.kind, calm, w).level
        served[i] = 0
      })
      if (night > 0) {
        for (const f of fires) {
          if (f.intensity <= 0.01) continue
          let at = -1
          let near = 1.4
          lamps.forEach((l, i) => {
            const d = Math.hypot(l.x - f.position.x, l.y - f.position.y, l.z - f.position.z)
            if (d < near) [at, near] = [i, d]
          })
          if (at >= 0) served[at] = Math.min(1, f.intensity / (FIRE_LIGHT[lamps[at].kind].intensity * 0.8))
        }
      }
      pool.update(step, time, look, night, calm, eye, ahead, taken, served)
      ground.update(look, level, served, people, groundAt)

      // the edge is lit from where the moon stands in the world
      const m = root.matrixWorld.elements
      setMoonRim(look.sunColor, moon, [
        m[0] * dir[0] + m[4] * dir[1] + m[8] * dir[2],
        m[1] * dir[0] + m[5] * dir[1] + m[9] * dir[2],
        m[2] * dir[0] + m[6] * dir[1] + m[10] * dir[2],
      ])
      shadow.update(dt, player, ahead, dir, moon, night)
    },
    info: () => ({
      night,
      lamps: lamps.length,
      lights: pool.count,
      lit: pool.lit,
      lampShadows: ground.shadows,
      shadow: { on: shadow.on, step: shadow.governor.step, ...shadow.step },
    }),
    dispose() {
      if (gone) return
      gone = true
      pool.dispose()
      ground.dispose()
      shadow.dispose()
      setMoonRim([0, 0, 0], 0, [0, 1, 0])
    },
  }
}
