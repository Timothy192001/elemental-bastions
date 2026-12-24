// A siege's crowd close to the camera (EB 4.6): only as many soldiers as the device can afford are drawn in full detail.
import type * as THREE from 'three'
import type { Crowd } from '../../../game/crowd.ts'
import { SiegePerf, createPerfHud, deviceHints, type PerfHud, type SiegeTier } from '../../perf/index.ts'

export class CrowdBand {
  private readonly perf: SiegePerf
  private hud: PerfHud | null = null
  /** the crowd's own distance, given back after the siege */
  private usual: number | null = null

  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.perf = new SiegePerf({ device: deviceHints(gl) })
  }

  /** `draw` puts the siege's figures into the crowd and names each place. The distance it gives counts from the next frame. */
  frame(crowd: Crowd, tier: SiegeTier, dt: number, camera: THREE.Camera, draw: (seen: (x: number, z: number) => void) => void): void {
    const p = this.perf
    if (this.usual === null) {
      this.usual = crowd.farFrom
      p.reset()
    }
    p.setTier(tier)
    p.begin(dt, camera)
    draw((x, z) => p.soldier(x, z))
    crowd.farFrom = p.crowdFrom()
    p.end()
    this.hud?.frame(dt)
  }

  /** No siege is on. */
  rest(crowd: Crowd): void {
    if (this.usual !== null) crowd.farFrom = this.usual
    this.usual = null
    this.hud?.toggle(false)
  }

  /** The readout, for a test on a phone. */
  readout(on?: boolean): boolean {
    return (this.hud ??= createPerfHud(this.perf)).toggle(on)
  }

  info() {
    return { on: this.usual !== null, tier: this.perf.tier, why: this.perf.device.why, near: this.perf.band.from, script: this.perf.scriptMs }
  }
}
