// What a Stone Wall-Breach looks like: cracks spreading over the wall, the ground split and dusty where the squad
// slams, and the wall's stones and dust thrown inward as it shatters. The stones, dust and split ground are the
// game's own (`EarthVisuals`); only the cracks are drawn here: one mesh a cracked wall, made at the start.
// Whoever draws the walls takes the broken part away on 'shatter'.
import * as THREE from 'three'
import type { EarthVisuals } from '../../../../game/earth-visuals.ts'
import type { Cue } from '../../../../game/element-sfx.ts'
import type { SiegeCue } from '../../../../game/siege-sfx.ts'
import { PIECE_VERTS, crackPlan, layCracks, piecesOpen, type CrackPlan } from './cracks.ts'
import type { BreachWall, StoneBreachEvent } from './stone-breach.ts'

export const BREACH_LOOK = {
  /** Walls that can show cracks at once; the one hit longest ago gives way to a new one. */
  walls: 6,
  /** The walls' height unless told otherwise, metres. */
  height: 7,
  /** How fast the cracks run on after a slam, in shares of the whole break a second. */
  run: 1.6,
  color: 0x15110d,
  /** Different breaks, so two walls side by side do not match. */
  seeds: [73, 109, 151] as readonly number[],
} as const

/** The sounds that go with it: `audio.siege` for start and shatter, `audio.element` for the slam. */
export const BREACH_SOUND: { start: SiegeCue; slam: Cue; shatter: SiegeCue } = { start: 'grind', slam: 'quake', shatter: 'collapse' }

/** Camera shake asked for, before distance. */
export const BREACH_SHAKE = { slam: 0.3, shatter: 0.8 } as const

export type BreachEarth = Pick<EarthVisuals, 'crack' | 'dustBurst' | 'grit' | 'chunksAt'>

export interface BreachLookOptions {
  /** The game's earth effects; without them only the cracks show. */
  earth?: BreachEarth
  height?: number
  groundAt?: (x: number, z: number) => number
}

interface Slot {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  pos: THREE.BufferAttribute
  plan: CrackPlan
  wall: string | null
  shown: number
  want: number
  used: number
}

export class StoneBreachLooks {
  private readonly slots: Slot[] = []
  private readonly plans = BREACH_LOOK.seeds.map(crackPlan)
  private readonly mat = new THREE.MeshBasicMaterial({ color: BREACH_LOOK.color, side: THREE.DoubleSide })
  private readonly scene: THREE.Scene
  private readonly earth: BreachEarth | undefined
  private readonly height: number
  private readonly groundAt: (x: number, z: number) => number
  private uses = 0

  constructor(scene: THREE.Scene, o: BreachLookOptions = {}) {
    this.scene = scene
    this.earth = o.earth
    this.height = o.height ?? BREACH_LOOK.height
    this.groundAt = o.groundAt ?? (() => 0)
    const verts = Math.max(...this.plans.map((p) => p.count)) * PIECE_VERTS
    for (let i = 0; i < BREACH_LOOK.walls; i++) {
      const pos = new THREE.BufferAttribute(new Float32Array(verts * 3), 3)
      const geo = new THREE.BufferGeometry().setAttribute('position', pos)
      geo.setDrawRange(0, 0)
      const mesh = new THREE.Mesh(geo, this.mat)
      mesh.name = 'stone-breach-cracks'
      mesh.visible = false
      scene.add(mesh)
      this.slots.push({ mesh, pos, plan: this.plans[0], wall: null, shown: 0, want: 0, used: 0 })
    }
  }

  /** Shows what a breach did this tick (the events of `startStoneBreach`, `stepStoneBreach`, `stopStoneBreach`). */
  play(events: readonly StoneBreachEvent[]): void {
    for (const e of events) {
      if (e.type === 'start') {
        if (e.crack > 0) this.crackTo(e.wall, e.crack)
        this.earth?.dustBurst(e.x + e.wall.outX * 2, e.z + e.wall.outZ * 2, 8, 2)
      } else if (e.type === 'slam') this.slam(e.wall, e.x, e.z, e.crack)
      else if (e.type === 'shatter') this.shatter(e.wall)
    }
  }

  private slam(w: BreachWall, x: number, z: number, crack: number): void {
    this.crackTo(w, crack)
    const e = this.earth
    if (!e) return
    const fx = x + w.outX * 2.2
    const fz = z + w.outZ * 2.2
    // the split runs from the squad to the wall's foot
    e.crack(fx, fz, 3.4, Math.atan2(w.outX, w.outZ))
    e.dustBurst(fx, fz, 14, 3.2)
    e.grit(x + w.outX * 0.3, this.groundAt(x, z) + this.height * (0.25 + 0.5 * crack), z + w.outZ * 0.3, 10, 1.6, 1)
  }

  private shatter(w: BreachWall): void {
    this.mend(w.id)
    const e = this.earth
    if (!e) return
    const { minX, maxX, minZ, maxZ } = w.box
    const x = (minX + maxX) / 2
    const z = (minZ + maxZ) / 2
    const long = w.outX ? maxZ - minZ : maxX - minX
    const g = this.groundAt(x, z)
    // five places over the middle of the wall, where the gap opens: low and high by turns
    for (let i = 0; i < 5; i++) {
      const s = ((i - 2) / 5) * long * 0.7
      const px = w.outX ? x : x + s
      const pz = w.outX ? z + s : z
      e.chunksAt(px, g + this.height * (i % 2 ? 0.3 : 0.7), pz, 8, 1, 2.6, 2.4, -w.outX * 0.9, -w.outZ * 0.9)
      e.dustBurst(px, pz, 16, 4.5, 1.7)
    }
  }

  /** Cracks this wall as far as `share` (0-1): also for a wall that was already damaged when it came into view. */
  crackTo(w: BreachWall, share: number): void {
    let s = this.slots.find((v) => v.wall === w.id)
    if (!s) {
      s = this.slots.reduce((a, b) => (b.used < a.used ? b : a))
      let seed = 0
      for (let i = 0; i < w.id.length; i++) seed = (seed * 31 + w.id.charCodeAt(i)) >>> 0
      s.plan = this.plans[seed % this.plans.length]
      s.wall = w.id
      s.shown = 0
      const { box, outX } = w
      const ground = this.groundAt((box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2)
      layCracks(s.plan, { box, outX, ground, height: this.height }, s.pos.array as Float32Array)
      s.pos.needsUpdate = true
      s.mesh.geometry.computeBoundingSphere()
      s.mesh.geometry.setDrawRange(0, 0)
    }
    s.want = share
    s.used = ++this.uses
    s.mesh.visible = true
  }

  /** Takes a wall's cracks away: it fell, or was rebuilt. */
  mend(wallId: string): void {
    const s = this.slots.find((v) => v.wall === wallId)
    if (!s) return
    s.wall = null
    s.used = 0
    s.mesh.visible = false
  }

  update(dt: number): void {
    for (const s of this.slots) {
      if (s.wall === null || s.shown === s.want) continue
      s.shown = s.shown < s.want ? Math.min(s.want, s.shown + BREACH_LOOK.run * dt) : s.want
      s.mesh.geometry.setDrawRange(0, piecesOpen(s.plan, s.shown) * PIECE_VERTS)
    }
  }

  clear(): void {
    for (const s of this.slots) if (s.wall !== null) this.mend(s.wall)
  }

  dispose(): void {
    for (const s of this.slots) {
      this.scene.remove(s.mesh)
      s.mesh.geometry.dispose()
    }
    this.slots.length = 0
    this.mat.dispose()
  }
}
