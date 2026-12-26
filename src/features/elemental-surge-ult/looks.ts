// The four finishers as they look: Stone, Flame and Gale are elemental-ultimate-surge's own, Tide has its whirlpool. All of
// it stands in one group that is only drawn while something is out. No light, and no program made in the middle of a fight
// (`warm`).
import * as THREE from 'three'
import { FxBus } from '../../game/fx.ts'
import { plumes } from '../../game/plumes.ts'
import type { Finisher, Kit } from './finisher.ts'
import { GroundPatch } from './patch.ts'
import { Whirlpool } from './whirlpool.ts'

export type Tier = 'low' | 'medium' | 'high'
type Ground = (x: number, z: number) => number

/** the last sparks and dust are gone this long after everything else (s) */
const TAIL = 2.5
/** the Quake's plates are up by `up` (s after the blow) and only stand there until `sink`: they are laid out again so often, not every frame */
const PLATES = { up: 0.95, still: 0.12, sink: 1.7, sinking: 1 / 31 } as const

export class FinisherLooks {
  readonly root = new THREE.Group()
  readonly pool = new Whirlpool()
  ready = false
  private readonly vfx: InstanceType<Kit['FactionUltimatesVfx']>
  private readonly buses: readonly FxBus[]
  private readonly ground: Ground
  private readonly patch: GroundPatch
  private left = 0
  /** the Quake's age, and what of it the plates have not been told yet */
  private quake = 99
  private kept = 0
  private owed = 0
  private turn = 0

  constructor(kit: Kit, scene: THREE.Object3D, ground: Ground) {
    this.patch = new GroundPatch(ground)
    this.ground = this.patch.at
    this.root.name = 'elemental-surge-ult'
    // (both only ever add and take away: a group will do for a scene)
    const root = this.root as unknown as THREE.Scene
    const fx = new FxBus(root, { size: 360 })
    const smoke = new FxBus(root, { size: 360, blend: 'normal' })
    this.buses = [fx, smoke]
    this.vfx = new kit.FactionUltimatesVfx(root, { ground: this.ground, fx, smoke })
    this.root.add(this.pool.mesh)
    this.root.visible = false
    scene.add(this.root)
  }

  /** Behind the first seconds of a fight: every program made, as for the picture the game draws its field into. */
  async warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): Promise<void> {
    const target = new THREE.WebGLRenderTarget(1, 1)
    const was = renderer.getRenderTarget()
    try {
      renderer.setRenderTarget(target)
      const made = renderer.compileAsync(this.root, camera, scene)
      renderer.setRenderTarget(was)
      await made
    } catch {
      renderer.setRenderTarget(was) // (then each is made as it is first seen)
    }
    target.dispose()
    this.ready = true
  }

  setTier(tier: Tier): void {
    // (the thickest Quake is for a still picture)
    this.vfx.setTier(tier === 'high' ? 'medium' : tier)
  }

  burst(f: Finisher, kit: Kit): void {
    const { x, z, faction } = f.blast
    const u = kit.ULTIMATES[faction]
    this.show(u.life)
    this.patch.about(x, z)
    this.quake = f.el === 'stone' ? 0 : 99
    this.kept = 0
    const y = this.ground(x, z)
    if (f.el !== 'tide') return this.vfx.blast({ ...f.blast, y })
    this.pool.start(x, z, u.reach, u.delay, this.ground)
    plumes()?.burst(x, y + 0.3, z, y, 1.2, true)
  }

  /** The Maelstrom lets go. */
  flung(f: Finisher): void {
    if (f.el !== 'tide') return
    const { x, z } = f.blast
    const y = this.ground(x, z)
    plumes()?.burst(x, y + 0.6, z, y, 3.4)
  }

  /** Is there anything to draw? */
  out(f: Finisher): boolean {
    return this.left > 0 || f.gathered > 0
  }

  /** Once a frame. (x, y, z): the hero's feet. */
  update(dt: number, f: Finisher, x: number, y: number, z: number, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, calm: boolean): void {
    if (f.gathered > 0) {
      this.show(0)
      this.vfx.gather(f.el, x, y, z, f.blast.yaw, f.gathered, dt)
    }
    if (this.left <= 0) return
    this.left -= dt
    if (this.pool.live && f.on && f.el === 'tide') {
      // spray wound round the closing wall
      const g = this.ground(f.blast.x, f.blast.z)
      for (this.owed += dt * (calm ? 8 : 26); this.owed >= 1; this.owed--) {
        const h = (this.turn = (this.turn + 0.618) % 1)
        plumes()?.coil(f.blast.x, g + 0.3 + 1.8 * h, f.blast.z, 2.2 + 2 * h, 7, 1.6, 0.6, 0.6, g, 2.2, 0xc8ecf4, 0.5)
      }
    }
    this.pool.update(dt, calm)
    this.quake += dt
    this.kept += dt
    if (this.left > TAIL - 0.2 && (this.quake < PLATES.up || this.quake > 3 || this.kept >= (this.quake < PLATES.sink ? PLATES.still : PLATES.sinking))) {
      this.vfx.update(this.kept)
      this.kept = 0
    }
    for (const b of this.buses) {
      b.update(dt)
      b.syncScale(renderer, camera)
    }
    if (this.left <= 0) this.root.visible = false
  }

  clear(): void {
    this.left = 0
    this.root.visible = false
    this.pool.clear()
    this.vfx.clear()
  }

  dispose(): void {
    this.clear()
    this.vfx.dispose()
    this.pool.dispose()
    this.root.traverse((o) => {
      const p = o as THREE.Points
      if (!p.isPoints) return
      p.geometry.dispose()
      ;(p.material as THREE.Material).dispose()
    })
    this.root.removeFromParent()
  }

  private show(life: number): void {
    this.left = Math.max(this.left, life + TAIL)
    this.root.visible = true
  }
}
