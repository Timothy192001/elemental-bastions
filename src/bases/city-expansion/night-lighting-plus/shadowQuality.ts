// The sun's and moon's shadow, as sharp as the device can pay for. A box of shadow follows the player instead of lying
// over the whole city, so the same map is several times sharper and far fewer things are drawn into it; when frames
// take too long it gives up size, reach and rate, one step at a time. Map size, reach and rate are numbers only: no
// step ever compiles a shader.
import * as THREE from 'three'

export interface ShadowStep {
  /** Texels across the map. */
  map: number
  /** Metres from the middle of the box to its side, at night. By day it reaches `DAY` times as far. */
  half: number
  /** Drawn every so many frames. */
  every: number
}

/** Best first. The last is no shadow at all. */
export const SHADOW_STEPS: readonly ShadowStep[] = [
  { map: 2048, half: 34, every: 1 },
  { map: 2048, half: 28, every: 1 },
  { map: 1024, half: 24, every: 1 },
  { map: 1024, half: 20, every: 2 },
  { map: 512, half: 14, every: 2 },
  { map: 512, half: 14, every: 0 },
]
export type ShadowTier = 'low' | 'medium' | 'high'
/** Where each quality starts, which is also the best it may climb back to. */
export const FIRST_STEP: Readonly<Record<ShadowTier, number>> = { high: 0, medium: 1, low: 3 }

export const SHADOW = {
  day: 1.32,
  /** The box's middle lies this share of its half-side ahead of the player, the way the camera looks. */
  ahead: 0.4,
  /** The light stands this far off (metres). */
  off: 84,
  /** Moonlit shadows keep some of the sky's light. */
  moonDark: 0.86,
  /** Seconds to fade away or back. */
  fade: 0.6,
} as const

export const GOVERNOR = {
  /** Milliseconds a frame: over `slow` for `slowFor` seconds steps down, under `good` for `goodFor` steps up. */
  slow: 23,
  good: 18.5,
  slowFor: 1.2,
  goodFor: 8,
  /** Frames after a step do not count: the new map is being made. */
  rest: 0.4,
  /** Two steps that won less than this share were for nothing: something else is slow, or the screen is capped. */
  worth: 0.07,
  /** Seconds until it tries again after that. */
  hold: 40,
} as const

/** Which step the frames can pay for. Pure; feed it every frame's real length. */
export class ShadowGovernor {
  step: number
  private readonly first: number
  private avg = 0
  private slow = 0
  private good = 0
  private rest = 1
  private hold = 0
  private tried = 0
  private before = 0
  private wait: number = GOVERNOR.goodFor
  private climbed = false

  constructor(first: number) {
    this.first = this.step = first
  }

  /** `dt` in seconds. True if the step changed. */
  update(dt: number): boolean {
    // a load, a hidden tab
    if (!(dt > 0) || dt > 0.25) return false
    this.hold = Math.max(0, this.hold - dt)
    if (this.rest > 0) {
      this.rest -= dt
      this.avg = 0
      return false
    }
    const ms = dt * 1000
    this.avg = this.avg ? this.avg + (ms - this.avg) * Math.min(1, dt * 4) : ms
    this.slow = this.avg > GOVERNOR.slow ? this.slow + dt : 0
    this.good = this.avg < GOVERNOR.good ? this.good + dt : 0
    if (this.slow >= GOVERNOR.slowFor && this.hold === 0) {
      if (this.tried >= 2 && this.avg > this.before * (1 - GOVERNOR.worth)) {
        this.hold = GOVERNOR.hold
        const back = this.step - this.tried
        this.tried = 0
        return this.to(back)
      }
      if (this.step >= SHADOW_STEPS.length - 1) return false
      if (this.tried === 0) this.before = this.avg
      this.tried++
      // the last climb was too much: take longer over the next one
      if (this.climbed) this.wait = Math.min(120, this.wait * 2)
      this.climbed = false
      return this.to(this.step + 1)
    }
    if (this.good >= this.wait && this.step > this.first) {
      this.tried = 0
      this.climbed = true
      return this.to(this.step - 1)
    }
    if (this.good > 1) this.tried = 0
    return false
  }

  private to(step: number): boolean {
    this.step = step
    this.slow = this.good = 0
    this.rest = GOVERNOR.rest
    return true
  }
}

type Vec = readonly [number, number, number]

/** `focus` moved to whole texels as the light sees them, so edges do not crawl as the player walks. */
export function snapFocus(focus: Vec, toLight: Vec, texel: number): [number, number, number] {
  const [lx, ly, lz] = toLight
  // the light camera's own axes (it looks down `toLight` with y up)
  const flat = Math.hypot(lx, lz) || 1
  const right: Vec = [lz / flat, 0, -lx / flat]
  const up: Vec = [ly * right[2], lz * right[0] - lx * right[2], -ly * right[0]]
  const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const r = dot(focus, right)
  const u = dot(focus, up)
  const dr = Math.round(r / texel) * texel - r
  const du = Math.round(u / texel) * texel - u
  return [0, 1, 2].map((i) => focus[i] + right[i] * dr + up[i] * du) as [number, number, number]
}

/** Drives one shadow-casting directional light. A light that casts none is left as it is. */
export class ShadowQuality {
  readonly governor: ShadowGovernor
  private readonly light: THREE.DirectionalLight | null
  private readonly was: { size: THREE.Vector2; camera: number[]; bias: number; normalBias: number; intensity: number; auto: boolean } | null = null
  private frame = 0
  private level = 1
  private half = 0
  private reach = 0

  constructor(light: THREE.DirectionalLight | null, tier: ShadowTier) {
    this.governor = new ShadowGovernor(FIRST_STEP[tier])
    this.light = light?.castShadow ? light : null
    if (!this.light) return
    const s = this.light.shadow
    const c = s.camera
    this.was = { size: s.mapSize.clone(), camera: [c.left, c.right, c.top, c.bottom, c.near, c.far], bias: s.bias, normalBias: s.normalBias, intensity: s.intensity, auto: s.autoUpdate }
    s.autoUpdate = false
  }

  get on(): boolean {
    return !!this.light && this.level > 0
  }

  get step(): ShadowStep {
    return SHADOW_STEPS[this.governor.step]
  }

  /** After whoever else moves the light. `dt` is the frame's real length; `focus` the player, in the light's parent's space. */
  update(dt: number, focus: Readonly<{ x: number; y: number; z: number }>, ahead: Readonly<{ x: number; z: number }> | null, toLight: Vec, moon: number, night: number): void {
    const { light } = this
    if (!light) return
    const changed = this.governor.update(dt)
    const { map, half, every } = this.step
    const s = light.shadow
    this.level = Math.min(1, Math.max(0, this.level + (every ? 1 : -1) * (Math.min(dt, 0.1) / SHADOW.fade)))
    s.intensity = this.level * (1 + (SHADOW.moonDark - 1) * moon)
    if (s.mapSize.x !== map) {
      s.mapSize.set(map, map)
      s.map?.dispose()
      s.map = null
    }
    const want = half * (SHADOW.day + (1 - SHADOW.day) * night)
    // eased, but in whole decimetres: a box that breathes makes every edge swim
    this.half = this.half ? this.half + (want - this.half) * Math.min(1, dt * 3) : want
    const reach = Math.abs(this.half - want) < 0.1 ? want : Math.round(this.half * 10) / 10
    const c = s.camera
    if (reach !== this.reach || changed) {
      this.reach = reach
      c.left = c.bottom = -reach
      c.right = c.top = reach
      c.near = 1
      c.far = SHADOW.off + reach * 2.5
      c.updateProjectionMatrix()
      const texel = (reach * 2) / map
      s.normalBias = Math.min(0.09, Math.max(0.02, texel * 1.1))
      s.bias = -0.0003
    }
    const flat = ahead ? Math.hypot(ahead.x, ahead.z) : 0
    const k = flat > 1e-3 ? (reach * SHADOW.ahead) / flat : 0
    const at = snapFocus([focus.x + (ahead?.x ?? 0) * k, focus.y, focus.z + (ahead?.z ?? 0) * k], toLight, (reach * 2) / map)
    light.target.position.set(...at)
    light.position.set(at[0] + toLight[0] * SHADOW.off, at[1] + toLight[1] * SHADOW.off, at[2] + toLight[2] * SHADOW.off)
    this.frame++
    // (a map that was just thrown away has to be drawn at once)
    if (s.map === null || changed || (this.level > 0 && this.frame % (every || 2) === 0)) s.needsUpdate = true
  }

  /** Gives the light back as it was. */
  dispose(): void {
    const { light, was } = this
    if (!light || !was) return
    const s = light.shadow
    s.mapSize.copy(was.size)
    s.map?.dispose()
    s.map = null
    const c = s.camera
    ;[c.left, c.right, c.top, c.bottom, c.near, c.far] = was.camera
    c.updateProjectionMatrix()
    s.bias = was.bias
    s.normalBias = was.normalBias
    s.intensity = was.intensity
    s.autoUpdate = was.auto
    s.needsUpdate = true
    light.position.sub(light.target.position)
    light.target.position.set(0, 0, 0)
  }
}
