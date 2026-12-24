// What is there, what casts a shadow and what moves, by its distance from the camera. A tier change moves the ranges over
// about a second and a half, so it runs through the streets as a ring of small changes, never as one big one. Lights,
// materials and shader switches are left alone: nothing here makes the renderer compile anything.
import * as THREE from 'three'
import { InstancedPropBatcher, type PropBatchStats } from './instancedPropBatcher.ts'
import { LOD, LOD_RANGES, easeRanges, presence, type CityTier, type LodRanges } from './tiers.ts'

export interface AnimatedThing {
  /** World metres. */
  x: number
  y?: number
  z: number
  radius?: number
  /** `amount` 0..1 falls to 0 at the end of its range: scale the swing by it. Then it is not called again until the
   *  camera is back. `dt` holds the time of the frames left out in between. */
  update(dt: number, amount: number): void
}

/** Frames between two updates of a thing in the near and in the far half of its range. */
export const MOTION_EVERY: Readonly<Record<CityTier, readonly [near: number, far: number]>> = { high: [1, 2], medium: [1, 2], mobile: [1, 3] }

interface Shown {
  object: THREE.Object3D
  reach: 'micro' | 'prop'
  at: THREE.Vector3
  radius: number
  scale: THREE.Vector3
  visible: boolean
  now: number
}

interface Caster {
  meshes: THREE.Object3D[]
  at: THREE.Vector3
  radius: number
  on: boolean
}

interface Mover {
  thing: AnimatedThing
  phase: number
  owed: number
  asleep: boolean
}

export interface CityLodStats extends PropBatchStats {
  tier: CityTier
  /** single objects there now, casters casting and things moving */
  shown: number
  casters: number
  moving: number
}

/** A ball that holds the object, in the world. */
function ballOf(o: THREE.Object3D): THREE.Sphere {
  o.updateWorldMatrix(true, true)
  const ball = new THREE.Box3().setFromObject(o).getBoundingSphere(new THREE.Sphere())
  if (!(ball.radius >= 0)) ball.set(o.getWorldPosition(new THREE.Vector3()), 0)
  return ball
}

export class CityLodController {
  /** The ranges now; on their way to the tier's. */
  readonly ranges: Readonly<LodRanges>
  private readonly live: LodRanges
  private now: CityTier
  private readonly shown = new Set<Shown>()
  private readonly casters = new Set<Caster>()
  private readonly movers = new Set<Mover>()
  private readonly batches = new Set<InstancedPropBatcher>()
  private readonly eye = new THREE.Vector3()
  private readonly last = new THREE.Vector3(Infinity, 0, 0)
  private stale = true
  private frames = 0
  private phases = 0

  constructor(tier: CityTier = 'medium') {
    this.now = tier
    this.ranges = this.live = { ...LOD_RANGES[tier] }
  }

  get tier(): CityTier {
    return this.now
  }

  setTier(tier: CityTier): void {
    this.now = tier
  }

  /** One object that is not worth a batch: it grows out of its own origin as the camera comes. The controller owns its
   *  `visible` and `scale` meanwhile. Each `add...` answers with how to take it out again, as it was. */
  addObject(object: THREE.Object3D, reach: 'micro' | 'prop' = 'micro'): () => void {
    const ball = ballOf(object)
    const s: Shown = { object, reach, at: ball.center, radius: ball.radius, scale: object.scale.clone(), visible: object.visible, now: 1 }
    this.shown.add(s)
    this.stale = true
    return () => {
      if (this.shown.delete(s)) this.show(s, 1)
    }
  }

  /** Every caster under `root` stops casting past the shadow range. Give a house, not the whole street: it goes as one. */
  addShadow(root: THREE.Object3D): () => void {
    const meshes: Caster['meshes'] = []
    root.traverse((mesh) => {
      if (mesh.castShadow) meshes.push(mesh)
    })
    const ball = ballOf(root)
    const c: Caster = { meshes, at: ball.center, radius: ball.radius, on: true }
    this.casters.add(c)
    this.stale = true
    return () => {
      if (this.casters.delete(c)) this.cast(c, true)
    }
  }

  addAnimated(thing: AnimatedThing): () => void {
    const m: Mover = { thing, phase: this.phases++, owed: 0, asleep: false }
    this.movers.add(m)
    return () => void this.movers.delete(m)
  }

  /** The batch follows this controller's ranges. Whoever made it adds it to the scene and disposes it. */
  addBatch(batch: InstancedPropBatcher): () => void {
    this.batches.add(batch)
    return () => void this.batches.delete(batch)
  }

  /** Once a frame, seconds, after the camera has moved. */
  update(dt: number, camera: THREE.Camera): void {
    const eased = easeRanges(this.live, this.now, dt)
    camera.getWorldPosition(this.eye)
    for (const b of this.batches) b.update(camera, this.live)
    if (eased || this.stale || this.eye.distanceToSquared(this.last) >= LOD.step * LOD.step) {
      this.stale = false
      this.last.copy(this.eye)
      for (const s of this.shown) {
        const k = presence(this.away(s.at, s.radius), this.live[s.reach])
        if (k !== s.now) this.show(s, k)
      }
      for (const c of this.casters) {
        const on = this.live.shadow > 0 && this.away(c.at, c.radius) < this.live.shadow - (c.on ? 0 : LOD.slack)
        if (on !== c.on) this.cast(c, on)
      }
    }
    this.move(dt)
  }

  private away(at: THREE.Vector3, radius: number): number {
    return Math.max(0, at.distanceTo(this.eye) - radius)
  }

  private show(s: Shown, k: number): void {
    s.now = k
    s.object.visible = s.visible && k > 0
    s.object.scale.copy(s.scale).multiplyScalar(k || 1)
    if (!s.object.matrixAutoUpdate) s.object.updateMatrix()
  }

  private cast(c: Caster, on: boolean): void {
    c.on = on
    for (const mesh of c.meshes) mesh.castShadow = on
  }

  private move(dt: number): void {
    this.frames++
    const [near, far] = MOTION_EVERY[this.now]
    const range = this.live.motion
    for (const m of this.movers) {
      const { thing } = m
      const d = Math.max(0, Math.sqrt((thing.x - this.eye.x) ** 2 + ((thing.y ?? 0) - this.eye.y) ** 2 + (thing.z - this.eye.z) ** 2) - (thing.radius ?? 0))
      const amount = presence(d, range)
      if (amount === 0) {
        // (once more, to come to rest)
        if (!m.asleep) thing.update(m.owed + dt, 0)
        m.asleep = true
        m.owed = 0
        continue
      }
      m.owed = m.asleep ? dt : m.owed + dt
      if (!m.asleep && (this.frames + m.phase) % (d < range / 2 ? near : far) !== 0) continue
      m.asleep = false
      const owed = m.owed
      m.owed = 0
      thing.update(owed, amount)
    }
  }

  stats(): CityLodStats {
    const out: CityLodStats = { tier: this.now, props: 0, drawn: 0, casting: 0, drawCalls: 0, triangles: 0, shown: 0, casters: 0, moving: 0 }
    for (const b of this.batches) {
      const s = b.stats()
      for (const key in s) out[key as keyof PropBatchStats] += s[key as keyof PropBatchStats]
    }
    for (const s of this.shown) if (s.now > 0) out.shown++
    for (const c of this.casters) if (c.on) out.casters++
    for (const m of this.movers) if (!m.asleep) out.moving++
    return out
  }

  /** Lets go of everything and leaves it as it was found. */
  dispose(): void {
    for (const s of this.shown) this.show(s, 1)
    for (const c of this.casters) this.cast(c, true)
    this.shown.clear()
    this.casters.clear()
    this.movers.clear()
    this.batches.clear()
  }
}
