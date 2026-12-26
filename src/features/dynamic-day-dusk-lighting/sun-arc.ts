// The sun's day on one walkable city. The city has one look (`CityAtmosphere.look`) that its sky, shadows, windows,
// lanterns, braziers and the lantern features all read: this writes the light into that one, right after the city has
// stepped it, so everything follows and nothing is lit twice. Numbers only: no light, mesh, texture or shader is added.
// It writes under the sun only: the moon's light is the city's own, and written once, by the city.
import * as THREE from 'three'
import { setAir, type AirUniforms } from '../../bases/city-details/lighting-atmosphere/effects.ts'
import { ease, type AtmosphereLook, type CityAtmosphere, type Rgb, type TimeOfDay } from '../../bases/city-details/lighting-atmosphere/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { LEAN_TIME, RAID, RAID_WAIT, READABLE, SUN_OWNED, copyLook, hourLook, lateLook, layChange, layLight } from './rules.ts'

/** What is used of a `CityWorld`. */
export type ArcWorld = Pick<CityWorld, 'scene' | 'plan' | 'view'>
/** Its own parts that no method hands out. */
interface Inside {
  air: CityAtmosphere
  sky?: { previous?: unknown }
}

/** As far off as the city puts them. */
const OFF = { sun: 84, rim: 56 } as const
/** Where the city's light from behind stands: so far round from the sun, so high. */
const RIM = { turn: 158, up: 24 } as const

const RAD = Math.PI / 180
/** `sunDirection`, `off` metres out, into `v`: for every frame, so without a list. */
function stand(v: THREE.Vector3, azimuth: number, elevation: number, off: number): THREE.Vector3 {
  const flat = Math.cos(elevation * RAD) * off
  return v.set(Math.sin(azimuth * RAD) * flat, Math.sin(elevation * RAD) * off, Math.cos(azimuth * RAD) * flat)
}

const named = <T extends THREE.Object3D>(root: THREE.Object3D, name: string): T => {
  const o = root.children.find((c) => c.name === name)
  if (!o) throw new Error(`the city has no ${name}`)
  return o as T
}

const paint = (c: THREE.Color, rgb: Readonly<Rgb>): THREE.Color => c.setRGB(rgb[0], rgb[1], rgb[2])

export class SunArc {
  hour: TimeOfDay
  /** false: the hours stand still (the player's switch), and none of them leans anywhere */
  on = true
  private readonly world: ArcWorld
  private readonly air: CityAtmosphere
  private readonly sun: THREE.DirectionalLight
  private readonly rim: THREE.DirectionalLight
  private readonly hemi: THREE.HemisphereLight
  private readonly fog: THREE.Fog | THREE.FogExp2
  private readonly uniforms: AirUniforms
  private readonly was: Pick<CityAtmosphere, 'update' | 'setTimeOfDay'>
  /** a change of hour: how far it is, and how long it takes */
  private t = 1
  private length = 1
  private from: AtmosphereLook
  private to: AtmosphereLook
  private late: AtmosphereLook
  private walls = false
  /** seconds this hour has leant */
  private leant = 0
  private laid = -1
  private wait: number = RAID_WAIT.first
  /** set while this feature turns the hour itself */
  private own = 0

  constructor(world: ArcWorld) {
    this.world = world
    const air = (this.air = (world as unknown as Inside).air)
    const { root } = air
    this.sun = named(root, 'city-sun')
    this.rim = named(root, 'city-rim')
    this.hemi = named(root, 'city-sky')
    if (!world.scene.fog) throw new Error('the city has no fog')
    this.fog = world.scene.fog
    const card = root.children.find((c): c is THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> => c instanceof THREE.Mesh && c.material instanceof THREE.ShaderMaterial && 'uBeamK' in c.material.uniforms)
    if (!card) throw new Error('the city has no air')
    this.uniforms = card.material.uniforms as unknown as AirUniforms
    this.hour = air.info().time
    ;[this.to, this.late] = this.ends()
    this.from = this.to
    this.was = { update: air.update, setTimeOfDay: air.setTimeOfDay }
    air.setTimeOfDay = this.turn
    air.update = this.step
    root.userData[SUN_OWNED] = true
    this.lean(0)
  }

  /** The city is on its way to another hour. */
  get changing(): boolean {
    return this.t < 1
  }

  /** The hour as it begins and as it ends, from where the player looks at it. */
  private ends(): [AtmosphereLook, AtmosphereLook] {
    const { faction } = this.world.plan
    const least = this.walls ? READABLE.walls : READABLE.city
    return [hourLook(faction, this.hour, least), lateLook(faction, this.hour, least)]
  }

  private readonly turn: CityAtmosphere['setTimeOfDay'] = (hour, seconds = 4) => {
    const over = this.own || seconds
    if (hour === this.hour) return this.was.setTimeOfDay(hour, over)
    // (the city goes on from this same look, wherever its hour had leant to)
    this.from = copyLook(this.air.look)
    this.was.setTimeOfDay(hour, over)
    this.hour = hour
    ;[this.to, this.late] = this.ends()
    this.length = over
    this.t = over > 0 ? 0 : 1
    this.leant = 0
    this.laid = -1
    if (!this.own) this.wait = RAID_WAIT.picked
    if (this.t === 1) this.lean(0)
  }

  private readonly step: CityAtmosphere['update'] = (dt, eye) => {
    this.was.update(dt, eye)
    const step = Math.min(0.1, Math.max(0, dt))
    const walls = this.world.view === 'defend'
    if (walls !== this.walls) {
      // (the picture is another one from this frame on)
      this.walls = walls
      ;[this.to, this.late] = this.ends()
      this.laid = -1
    }
    this.wait = walls ? Math.max(0, this.wait - step) : RAID_WAIT.first
    if (this.t < 1) {
      // (counted as the city counts it, to the same frame)
      this.t = Math.min(1, this.t + step / this.length)
      if (this.t < 1) {
        // (the moon's half of a change is the city's own)
        if (this.air.look.moon) return
        layChange(this.air.look, this.from, this.to, ease(this.t))
        this.shine()
        return
      }
    }
    this.lean(step)
  }

  /** The hour goes on: its light leans toward the next one's. */
  private lean(dt: number): void {
    const time = LEAN_TIME[this.hour]
    this.leant = Math.min(time, Math.max(0, this.leant + (this.on ? dt : -dt * 8)))
    const k = ease(this.leant / time)
    if (k === this.laid) return
    this.laid = k
    if (this.air.look.moon) return
    layLight(this.air.look, this.to, this.late, k)
    // the sky looks at whether it is still the same look, not into it
    const { sky } = this.world as unknown as Inside
    if (sky) sky.previous = undefined
    this.shine()
  }

  /** The look on the city's lights and its air, as the city itself does it while an hour changes. */
  private shine(): void {
    const { sun, rim, hemi, fog, air } = this
    const { look } = air
    // (a sun that casts shadows is put in its place by the city right after)
    stand(sun.position, look.sunAzimuth, look.sunElevation, OFF.sun).add(sun.target.position)
    paint(sun.color, look.sunColor)
    sun.intensity = look.sunIntensity
    stand(rim.position, look.sunAzimuth + RIM.turn, RIM.up, OFF.rim)
    paint(rim.color, look.rimColor)
    rim.intensity = look.rimIntensity
    paint(hemi.color, look.hemiSky)
    paint(hemi.groundColor, look.hemiGround)
    hemi.intensity = look.hemiIntensity
    paint(fog.color, look.fogColor)
    setAir(this.uniforms, look)
  }

  /** Every frame. While the walls are defended the day runs on to dusk; `setHour` is the city's own, so its label follows. */
  raid(setHour: (hour: TimeOfDay) => void): void {
    if (!this.on || this.wait > 0 || this.changing || this.world.view !== 'defend') return
    const next = RAID[this.hour]
    if (!next) return
    this.own = next.seconds
    try {
      setHour(next.to)
    } finally {
      this.own = 0
    }
  }

  info() {
    const { look } = this.air
    return { on: this.on, hour: this.hour, changing: this.changing, leant: Math.max(0, this.laid), azimuth: look.sunAzimuth, elevation: look.sunElevation, fire: look.fire, lamps: look.lamps }
  }

  /** The city goes on, or down, without it. */
  dispose(): void {
    const { air } = this
    delete air.root.userData[SUN_OWNED]
    if (air.update === this.step) air.update = this.was.update
    if (air.setTimeOfDay === this.turn) air.setTimeOfDay = this.was.setTimeOfDay
    if (this.changing) return
    this.on = false
    this.lean(LEAN_TIME[this.hour])
  }
}
