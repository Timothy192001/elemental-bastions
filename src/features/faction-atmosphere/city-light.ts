// The tokens on the walkable city's own lights, for the length of a draw: put on right before the city's scene is drawn
// and taken off right after. Between two pictures the city finds its lights, fog and exposure as it left them, so there is
// nothing to undo when the player goes. Only numbers and colours change: no light is added and no shader is made anew.
// One light: where `dynamic-day-dusk-lighting` drives the city's (`SUN_OWNED`) this lays nothing over it, day or night.
import * as THREE from 'three'
import type { TimeOfDay } from '../../bases/city-details/lighting-atmosphere/presets.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/types.ts'
import { SUN_OWNED } from '../dynamic-day-dusk-lighting/rules.ts'
import { HourShare, tokenLight, type Phase, type TokenLight } from './look.ts'

export interface CityHour {
  faction: FactionId
  time: TimeOfDay
}

const LOOKS = new Map<string, TokenLight>()
function look(faction: FactionId, phase: Phase): TokenLight {
  const key = `${faction}-${phase}`
  const had = LOOKS.get(key)
  if (had) return had
  const made = tokenLight(faction, phase)
  LOOKS.set(key, made)
  return made
}

const mix = THREE.MathUtils.lerp

export class CityLight {
  readonly hours = new HourShare()
  readonly sun: THREE.DirectionalLight
  private readonly hemi: THREE.HemisphereLight
  private readonly fog: THREE.FogExp2
  private hour: CityHour | null = null
  private tokens: Readonly<Record<Phase, TokenLight>> | null = null
  private worn = false
  private readonly was = { sun: new THREE.Color(), sky: new THREE.Color(), ground: new THREE.Color(), fog: new THREE.Color(), sunI: 0, hemiI: 0, exposure: 0, env: 0 }
  private readonly scene: THREE.Scene
  private readonly air: THREE.Object3D

  private constructor(scene: THREE.Scene, air: THREE.Object3D, sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight, fog: THREE.FogExp2) {
    this.scene = scene
    this.air = air
    this.sun = sun
    this.hemi = hemi
    this.fog = fog
  }

  /** Null for a scene that is not a city's. */
  static of(scene: THREE.Scene): CityLight | null {
    const air = scene.children.find((o) => o.name === 'city-atmosphere')
    const sun = air?.children.find((o) => o.name === 'city-sun')
    const hemi = air?.children.find((o) => o.name === 'city-sky')
    if (!air || !(sun instanceof THREE.DirectionalLight) || !(hemi instanceof THREE.HemisphereLight) || !(scene.fog instanceof THREE.FogExp2)) return null
    return new CityLight(scene, air, sun, hemi, scene.fog)
  }

  /** The city has gone to another hour (or opened at one). */
  setHour(hour: CityHour): void {
    if (!FACTION_IDS.includes(hour.faction)) return
    this.hours.setHour(hour.faction, hour.time, this.fog.density, !this.hour)
    this.hour = hour
    this.tokens = { day: look(hour.faction, 'day'), night: look(hour.faction, 'night') }
  }

  wear(renderer: THREE.WebGLRenderer): void {
    this.takeOff(renderer) // (a draw that broke off, or one within another)
    const { was, sun, hemi, fog, scene, hours, tokens } = this
    if (!tokens || this.air.userData[SUN_OWNED]) return
    hours.update(fog.density)
    if (!hours.day && !hours.night) return
    this.worn = true
    was.sun.copy(sun.color)
    was.sky.copy(hemi.color)
    was.ground.copy(hemi.groundColor)
    was.fog.copy(fog.color)
    was.sunI = sun.intensity
    was.hemiI = hemi.intensity
    was.exposure = renderer.toneMappingExposure
    was.env = scene.environmentIntensity
    this.lay(renderer, tokens.day, hours.day)
    this.lay(renderer, tokens.night, hours.night)
  }

  private lay(renderer: THREE.WebGLRenderer, t: TokenLight, k: number): void {
    if (!k) return
    const { sun, hemi, fog, scene } = this
    sun.color.lerp(t.sun, k)
    sun.intensity = mix(sun.intensity, t.sunIntensity, k)
    hemi.color.lerp(t.sky, k)
    hemi.groundColor.lerp(t.ground, k)
    hemi.intensity = mix(hemi.intensity, t.hemiIntensity, k)
    fog.color.lerp(t.fog, k)
    renderer.toneMappingExposure = mix(renderer.toneMappingExposure, t.exposure, k)
    scene.environmentIntensity = mix(scene.environmentIntensity, t.envTimes ? scene.environmentIntensity * t.env : t.env, k)
  }

  takeOff(renderer: THREE.WebGLRenderer): void {
    if (!this.worn) return
    this.worn = false
    const { was, sun, hemi, fog } = this
    sun.color.copy(was.sun)
    hemi.color.copy(was.sky)
    hemi.groundColor.copy(was.ground)
    fog.color.copy(was.fog)
    sun.intensity = was.sunI
    hemi.intensity = was.hemiI
    renderer.toneMappingExposure = was.exposure
    this.scene.environmentIntensity = was.env
  }
}
