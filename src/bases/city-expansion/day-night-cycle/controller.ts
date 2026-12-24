// The city's clock: one sun and moon, one sky, every lamp. See README.md.
import * as THREE from 'three'
import { clamp, type FactionId } from '../../core/index.ts'
import type { FireShared } from './effects.ts'
import { CityLampSet, type LampSetOptions, type LampSource } from './lamps.ts'
import { PHASE_HOUR, dayVariation, emptyLight, groundLight, isCityFaction, isCityPhase, mod, sampleCycle, type CityLight, type CityPhase, type DayVariation } from './phases.ts'
import { SKY_DETAIL, dressSky, makeCitySky, type CitySky } from './sky.ts'
import type { LampSpot } from './spots.ts'
import { dropNoise, holdNoise } from './textures.ts'

export type CityLightQuality = 'low' | 'medium' | 'high'

export const LIGHT_BUDGET: Readonly<Record<CityLightQuality, { lights: number; sparks: number; shadowMap: number }>> = {
  low: { lights: 0, sparks: 0, shadowMap: 1024 },
  medium: { lights: 2, sparks: 0.45, shadowMap: 1024 },
  high: { lights: 4, sparks: 0.8, shadowMap: 2048 },
}

export const CLOCK = {
  /** Real seconds for a whole day. */
  dayLength: 720,
  /** The longest step taken at once, s: a tab that comes back does not leap. */
  longestStep: 0.25,
  /** The real lights' reach (m), strength, and seconds to fade from one lamp to the next. */
  lightReach: 13,
  lightPower: 9,
  lightFade: 0.35,
  /** How bright lamplight is on the ground beside its lamp, against the look's own light. */
  lampOnGround: 0.55,
  /** The most a patch of lamplight brightens what is under it. */
  poolMost: 11,
} as const

export interface CityDayNightOptions {
  faction: FactionId
  /** The same seed gives the same day and the same lamps. Default 1. */
  seed?: number
  /** Lights, sky and lamps go in at once and come out in `dispose()`; its fog is lent and given back. */
  scene: THREE.Scene
  /** Lamps to begin with (`cityLampSpots`); more with `addLamps`. */
  spots?: readonly LampSpot[]
  /** An hour or a phase. Default noon. */
  time?: number | CityPhase
  /** Real seconds a day takes; 0 stands still. Default 720. */
  dayLength?: number
  quality?: CityLightQuality
  /** false where the city has a sky of its own. Default true. */
  sky?: boolean
  /** Use the game's lights in place of new ones: no shader changes, and `dispose()` gives them back as they were. */
  sun?: THREE.DirectionalLight
  hemi?: THREE.HemisphereLight
  /** Real lights moved among the lamps nearest the player. How many there are never changes. Default by quality. */
  pointLights?: number
  /** Shadows from the sun and moon light, if it is made here. Default true. */
  shadows?: boolean
  /** Half the side of the ground that gets shadows, m. Default 38. */
  shadowReach?: number
  /** Metres per second the wind blows toward x and z; flames lean. */
  wind?: { x: number; z: number }
  /** Called as one phase turns into the next (for music, soundscapes, NPCs). */
  onPhase?: (phase: CityPhase) => void
}

/** Something whose glow another kit owns: any three.js material with an emissive colour. */
interface Glowing {
  emissiveIntensity: number
}

interface Borrowed {
  slot: THREE.PointLight
  from: LampSource | null
  fade: number
}

const live = new Set<CityDayNightController>()

export class CityDayNightController {
  readonly faction: FactionId
  readonly seed: number
  /** Everything it draws and lights with. Leave it unmoved. */
  readonly group = new THREE.Group()
  readonly sun: THREE.DirectionalLight
  readonly hemi: THREE.HemisphereLight
  /** The hour's light, filled in anew each step: read it, do not keep it. */
  readonly light: Readonly<CityLight>
  dayLength: number
  /** Holds the clock; lamps and sky still live. */
  paused = false
  private readonly state: CityLight = emptyLight()
  private readonly vary: DayVariation
  private readonly scene: THREE.Scene
  private readonly sky: CitySky | null
  private readonly sets: CityLampSet[] = []
  private readonly glows = new Map<Glowing, { day: number; night: number; was: number }>()
  private readonly slots: Borrowed[] = []
  private readonly shared: FireShared = { uTime: { value: 0 }, uPool: { value: 0 }, uWind: { value: new THREE.Vector2() }, uSparks: { value: 0 } }
  private readonly focus = new THREE.Vector3()
  private readonly reach: number
  private readonly giveBack: (() => void)[] = []
  private readonly onPhase: CityDayNightOptions['onPhase']
  private level: CityLightQuality
  private now: number
  private glide: { from: number; way: number; at: number; over: number } | null = null
  /** The lamps that should have a real light now, and seconds till that is looked at again. */
  private wanted: LampSource[] = []
  private pick = 0
  private gone = false

  constructor(options: CityDayNightOptions) {
    if (!isCityFaction(options.faction)) throw new Error(`city day-night: no faction called ${String(options.faction)}`)
    this.faction = options.faction
    this.seed = Math.trunc(options.seed ?? 1) || 0
    this.scene = options.scene
    this.light = this.state
    this.vary = dayVariation(this.seed)
    this.dayLength = options.dayLength ?? CLOCK.dayLength
    this.reach = options.shadowReach ?? 38
    this.onPhase = options.onPhase
    this.level = options.quality ?? 'medium'
    this.now = hourOf(options.time ?? 'noon') ?? 12
    this.group.name = `city-day-night-${this.faction}`

    const noise = holdNoise()
    this.sky = options.sky === false ? null : makeCitySky(noise, this.shared.uTime, this.vary)
    if (this.sky) this.group.add(this.sky)

    this.sun = options.sun ?? this.makeSun(options.shadows !== false)
    if (options.sun) this.lend(options.sun)
    this.hemi = options.hemi ?? new THREE.HemisphereLight()
    if (options.hemi) {
      const h = options.hemi
      const was = { sky: h.color.clone(), ground: h.groundColor.clone(), power: h.intensity }
      this.giveBack.push(() => {
        h.color.copy(was.sky)
        h.groundColor.copy(was.ground)
        h.intensity = was.power
      })
    } else this.group.add(this.hemi)

    const { scene } = this
    const [fog, env] = [scene.fog, scene.environmentIntensity]
    const kept = fog instanceof THREE.Fog ? { color: fog.color.clone(), near: fog.near, far: fog.far } : null
    if (!kept) scene.fog = new THREE.Fog(0)
    this.giveBack.push(() => {
      if (kept && fog instanceof THREE.Fog) {
        fog.color.copy(kept.color)
        fog.near = kept.near
        fog.far = kept.far
      } else scene.fog = fog
      scene.environmentIntensity = env
    })

    const lights = Math.max(0, Math.trunc(options.pointLights ?? LIGHT_BUDGET[this.level].lights))
    for (let i = 0; i < lights; i++) {
      const slot = new THREE.PointLight(0xffffff, 0, CLOCK.lightReach, 2)
      slot.name = `city-lamp-light-${i}`
      this.group.add(slot)
      this.slots.push({ slot, from: null, fade: 0 })
    }
    if (options.wind) this.setWind(options.wind.x, options.wind.z)
    if (options.spots?.length) this.addLamps({ spots: options.spots })
    this.setQuality(this.level)
    this.group.traverse((o) => {
      o.userData.onTerrain = true
    })
    this.apply(0)
    scene.add(this.group)
    live.add(this)
  }

  get hour(): number {
    return this.state.hour
  }

  get phase(): CityPhase {
    return this.state.phase
  }

  get quality(): CityLightQuality {
    return this.level
  }

  get disposed(): boolean {
    return this.gone
  }

  /**
   * Goes to an hour (0..24) or a phase. At once, or with `over` seconds: the day runs on (never back) until it is
   * there. Lamps always catch and die down in their own time unless `settle` is set.
   */
  setTimeOfDay(time: number | CityPhase, options: { over?: number; settle?: boolean } = {}): void {
    const to = hourOf(time)
    if (to === null || this.gone) return
    const over = options.over ?? 0
    if (over > 0) {
      this.glide = { from: this.now, way: mod(to - this.now, 24), at: 0, over }
      return
    }
    this.glide = null
    this.now = to
    if (options.settle) {
      sampleCycle(this.faction, this.now, this.vary, this.state)
      for (const s of this.sets) s.settle(this.state.darkness, this.state.hour)
    }
    this.apply(0)
  }

  /** Lights another district by the same sun. `faction` and `seed` default to the city's own. */
  addLamps(options: Omit<LampSetOptions, 'faction' | 'seed'> & { faction?: FactionId; seed?: number }): CityLampSet {
    const set = new CityLampSet({ ...options, faction: options.faction ?? this.faction, seed: options.seed ?? this.seed }, this.shared)
    sampleCycle(this.faction, this.now, this.vary, this.state)
    set.settle(this.state.darkness, this.state.hour)
    set.step(this.state.darkness, this.state.hour, 0, this.shared.uTime.value)
    set.setSparks(LIGHT_BUDGET[this.level].sparks)
    this.sets.push(set)
    this.group.add(set.group)
    return set
  }

  removeLamps(set: CityLampSet): void {
    const i = this.sets.indexOf(set)
    if (i < 0) return
    this.sets.splice(i, 1)
    for (const s of this.slots) if (s.from && set.sources.includes(s.from)) this.release(s)
    set.dispose()
  }

  /** Lets another kit's own windows, lanterns or lava (their emissive material) follow the evening. */
  adoptGlow(material: Glowing, range: { day?: number; night?: number } = {}): void {
    const was = this.glows.get(material)?.was ?? material.emissiveIntensity
    this.glows.set(material, { day: range.day ?? 0, night: range.night ?? was, was })
    this.glowUp()
  }

  /** Where the player is: shadows and the real lights gather there. */
  follow(x: number, y: number, z: number): void {
    this.focus.set(x, y, z)
  }

  setWind(x: number, z: number): void {
    const k = Math.min(0.55, Math.hypot(x, z) * 0.06) / (Math.hypot(x, z) || 1)
    this.shared.uWind.value.set(x * k, z * k)
  }

  /** Counts and uniforms only, so it may be called in the middle of a fight: no shader is compiled. */
  setQuality(quality: CityLightQuality): void {
    if (!(quality in LIGHT_BUDGET) || this.gone) return
    this.level = quality
    this.shared.uSparks.value = LIGHT_BUDGET[quality].sparks
    for (const s of this.sets) s.setSparks(LIGHT_BUDGET[quality].sparks)
    if (this.sky) {
      this.sky.material.uniforms.uSteps.value = SKY_DETAIL[quality].steps
      this.sky.material.uniforms.uLayers.value = SKY_DETAIL[quality].clouds
    }
  }

  /** Once a frame, seconds. */
  update(dt: number): void {
    if (this.gone) return
    const step = Number.isFinite(dt) ? clamp(dt, 0, CLOCK.longestStep) : 0
    this.shared.uTime.value += step
    const g = this.glide
    if (g) {
      g.at = Math.min(g.over, g.at + step)
      const t = g.at / g.over
      this.now = mod(g.from + g.way * t * t * (3 - 2 * t), 24)
      if (g.at >= g.over) this.glide = null
    } else if (!this.paused && this.dayLength > 0) this.now = mod(this.now + (step / this.dayLength) * 24, 24)
    this.apply(step)
  }

  info(): { hour: number; phase: CityPhase; lamps: number; lit: number; drawCalls: number; triangles: number; pointLights: number; quality: CityLightQuality } {
    const cost = this.sets.map((s) => s.cost())
    return {
      hour: this.hour, phase: this.phase, quality: this.level, pointLights: this.slots.length,
      lamps: this.sets.reduce((n, s) => n + s.lampCount, 0),
      lit: this.sets.reduce((n, s) => n + s.litCount, 0),
      drawCalls: cost.reduce((n, c) => n + c.calls, this.sky ? 1 : 0),
      triangles: cost.reduce((n, c) => n + c.triangles, this.sky ? this.sky.geometry.index!.count / 3 : 0),
    }
  }

  /** Takes it all out of the scene, frees it, and gives back what was lent. Safe to call twice. */
  dispose(): void {
    if (this.gone) return
    this.gone = true
    live.delete(this)
    this.group.removeFromParent()
    for (const s of this.sets) s.dispose()
    this.sets.length = 0
    for (const [m, g] of this.glows) m.emissiveIntensity = g.was
    this.glows.clear()
    if (this.sky) {
      this.sky.geometry.dispose()
      this.sky.material.dispose()
    }
    for (const s of this.slots) s.slot.dispose()
    if (this.sun.parent === this.group) this.sun.dispose()
    if (this.hemi.parent === this.group) this.hemi.dispose()
    for (const back of this.giveBack) back()
    this.group.clear()
    dropNoise()
  }

  private makeSun(shadows: boolean): THREE.DirectionalLight {
    const sun = new THREE.DirectionalLight()
    sun.name = 'city-sun'
    if (shadows) {
      sun.castShadow = true
      const c = sun.shadow.camera
      c.left = c.bottom = -this.reach
      c.right = c.top = this.reach
      c.near = 1
      c.far = this.reach * 4
      sun.shadow.mapSize.setScalar(LIGHT_BUDGET[this.level].shadowMap)
      sun.shadow.bias = -0.0004
      sun.shadow.normalBias = 0.05
    }
    this.group.add(sun, sun.target)
    return sun
  }

  private lend(sun: THREE.DirectionalLight): void {
    const was = { color: sun.color.clone(), power: sun.intensity, at: sun.position.clone(), to: sun.target.position.clone(), depth: sun.shadow.intensity }
    this.giveBack.push(() => {
      sun.color.copy(was.color)
      sun.intensity = was.power
      sun.position.copy(was.at)
      sun.target.position.copy(was.to)
      sun.shadow.intensity = was.depth
    })
  }

  private apply(dt: number): void {
    const l = this.state
    const before = l.phase
    sampleCycle(this.faction, this.now, this.vary, l)
    if (l.phase !== before && live.has(this)) this.onPhase?.(l.phase)

    this.sun.color.setRGB(...l.keyColor)
    this.sun.intensity = l.keyPower
    this.aimSun()
    // Shadows are not black: what is in one is lit by the sky alone, so the sky's light is what tints them.
    this.hemi.color.setRGB(...l.shadowTint)
    this.hemi.groundColor.setRGB(...l.bounce)
    this.hemi.intensity = l.fillPower
    this.sun.shadow.intensity = l.shadowDepth
    const fog = this.scene.fog
    if (fog instanceof THREE.Fog) {
      fog.color.setRGB(...l.fog)
      fog.near = l.fogNear
      fog.far = l.fogFar
    }
    this.scene.environmentIntensity = l.envPower
    if (this.sky) dressSky(this.sky, l)

    this.shared.uPool.value = Math.min(CLOCK.poolMost, CLOCK.lampOnGround / Math.max(0.01, groundLight(l)))
    for (const s of this.sets) s.step(l.darkness, l.hour, dt, this.shared.uTime.value)
    this.glowUp()
    this.lendLights(dt)
  }

  /** Looks at the player from the key light's side, moved in whole shadow texels so edges hold still. */
  private aimSun(): void {
    const { sun, focus, reach } = this
    const d = new THREE.Vector3(...this.state.keyDir)
    const right = new THREE.Vector3(d.z, 0, -d.x).normalize()
    const up = new THREE.Vector3().crossVectors(d, right)
    const texel = (reach * 2) / (sun.shadow.mapSize.x || 1024)
    const snap = (v: THREE.Vector3): number => Math.round(focus.dot(v) / texel) * texel
    sun.target.position.copy(right.multiplyScalar(snap(right))).addScaledVector(up, snap(up)).addScaledVector(d, focus.dot(d))
    sun.position.copy(sun.target.position).addScaledVector(d, reach * 2)
    sun.target.updateMatrixWorld()
  }

  private glowUp(): void {
    for (const [m, g] of this.glows) m.emissiveIntensity = g.day + (g.night - g.day) * this.state.darkness
  }

  private release(s: Borrowed): void {
    s.from = null
    s.fade = 0
    s.slot.intensity = 0
  }

  /** The real lights stand at the burning lamps nearest the player and fade as they change places. */
  private lendLights(dt: number): void {
    if (!this.slots.length) return
    const use = Math.min(this.slots.length, LIGHT_BUDGET[this.level].lights)
    this.pick -= dt
    if (this.pick <= 0) {
      this.pick = 0.2
      const near: { s: LampSource; d: number }[] = []
      for (const set of this.sets)
        for (const s of set.sources) {
          if (s.kind === 'window' || s.power <= 0.05) continue
          let d = Math.hypot(s.x - this.focus.x, s.z - this.focus.z)
          // one that is lit already keeps its light until another is clearly nearer
          if (this.slots.some((b) => b.from === s)) d -= 1.5
          near.push({ s, d })
        }
      near.sort((a, b) => a.d - b.d)
      this.wanted = near.slice(0, use).map((n) => n.s)
    }
    for (const b of this.slots) {
      const keep = b.from !== null && this.wanted.includes(b.from)
      b.fade = clamp(b.fade + (keep ? dt : -dt) / CLOCK.lightFade, 0, 1)
      if (!keep && b.fade <= 0) {
        b.from = this.wanted.find((w) => !this.slots.some((o) => o.from === w)) ?? null
        if (b.from) {
          b.slot.position.set(b.from.x, b.from.y, b.from.z)
          b.slot.color.copy(b.from.color)
        }
      }
      b.slot.intensity = b.from ? b.from.power * b.fade * CLOCK.lightPower : 0
    }
  }
}

function hourOf(time: number | CityPhase): number | null {
  if (typeof time === 'number') return Number.isFinite(time) ? mod(time, 24) : null
  return isCityPhase(time) ? PHASE_HOUR[time] : null
}

export function createCityDayNight(options: CityDayNightOptions): CityDayNightController {
  return new CityDayNightController(options)
}

/** Sets the time in every city on the page. */
export function setTimeOfDay(time: number | CityPhase, options?: { over?: number; settle?: boolean }): void {
  for (const c of live) c.setTimeOfDay(time, options)
}

/** Steps every city on the page. Use this or each controller's own `update`, not both. */
export function update(dt: number): void {
  for (const c of live) c.update(dt)
}

/** Takes down every city's lighting on the page. */
export function dispose(): void {
  for (const c of [...live]) c.dispose()
}
