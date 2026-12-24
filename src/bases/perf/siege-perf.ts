// The siege's part of a frame, in one object: which tier, how often the rules run, whose turn it is among the far units,
// where the crowd's near level ends, and what to give up when script takes too long.
import type * as THREE from 'three'
import { SiegeLoad } from './load.ts'
import { NearBand } from './near-band.ts'
import { StepPacer } from './pacer.ts'
import { UpdateThrottle } from './throttle.ts'
import { SIEGE_LIMITS, detectTier, lowerTier, type DeviceHints, type SiegeLimits, type SiegeTier } from './tiers.ts'

export interface SiegePerfOptions {
  /** `deviceHints(renderer.getContext())` */
  device: DeviceHints
  /** squads, turrets, whatever asks `due(i, ...)`: the most at once */
  units?: number
  /** the clock for script time (tests) */
  now?: () => number
}

export class SiegePerf {
  /** what the device was judged to be, and why */
  readonly device: { tier: SiegeTier; why: string }
  readonly load = new SiegeLoad()
  readonly throttle: UpdateThrottle
  readonly pacer = new StepPacer()
  readonly band = new NearBand()
  tier: SiegeTier
  /** script time of the last frame (ms) and rule steps in it */
  scriptMs = 0
  steps = 0
  private readonly now: () => number
  private began = 0
  private dt = 0

  constructor(o: SiegePerfOptions) {
    this.device = detectTier(o.device)
    this.tier = this.device.tier
    this.throttle = new UpdateThrottle(o.units ?? 128)
    this.now = o.now ?? (() => performance.now())
  }

  get limits(): SiegeLimits {
    return SIEGE_LIMITS[this.tier]
  }

  /** The game's tier (PerfGovernor `tier`, in its `onTier` too). The siege takes the lower of that and the device's own. */
  setTier(tier: SiegeTier): void {
    const next = lowerTier(tier, this.device.tier)
    if (next === this.tier) return
    this.tier = next
    this.load.reset()
  }

  /** A new siege. */
  reset(): void {
    this.load.reset()
    this.pacer.reset()
    this.band.from = 0
  }

  /** The siege's script starts: `dt` s of game time, the camera where the frame will be drawn from. */
  begin(dt: number, camera: THREE.Camera): void {
    this.began = this.now()
    this.dt = dt
    const e = camera.matrixWorld.elements
    this.throttle.begin(dt, e[12], e[14], this.load.now.slower)
    this.band.begin(e[12], e[14], this.limits.nearFrom[1])
  }

  /** The crowd's rules, as many steps as are due. Read a step's blows inside `step`: the next one clears them. */
  rules(step: (dt: number) => void, before?: () => void): number {
    return (this.steps = this.pacer.run(this.dt, this.limits.simHz * this.load.now.hz, step, before))
  }

  /** Seconds to step unit `i` by, 0 when it is not its turn. */
  due(i: number, x: number, z: number, seen = true): number {
    return this.throttle.due(i, x, z, seen)
  }

  /** A soldier that will be drawn by the crowd this frame. */
  soldier(x: number, z: number): void {
    this.band.add(x, z)
  }

  /** After the last `soldier`: the distance for `crowd.farFrom`. */
  crowdFrom(): number {
    const [least] = this.limits.nearFrom
    return this.band.end(this.dt, Math.round(this.limits.near * this.load.now.near), least)
  }

  /** The siege's script is done (before the frame is drawn). `dt`: the frame's real length, if game time was slowed. */
  end(dt = this.dt): void {
    this.scriptMs = this.now() - this.began
    this.load.frame(dt, this.scriptMs, this.limits.scriptMs)
  }
}
