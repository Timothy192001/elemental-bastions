// Draws the garrison: every soldier an instance of one mesh (and of a light one further off), posed on the CPU into one
// small texture. Two draw calls whatever the numbers, before shadows.
import * as THREE from 'three'
import type { FactionId } from '../../../core/index.ts'
import type { Soldier } from '../sim.ts'
import { buildSoldier } from './body.ts'
import { ARMY_THEMES, outfitOf, SLOTS, type ArmyTheme, type Outfit } from './look.ts'
import { rosterTexture, soldierDepthMaterial, soldierMaterial, surfaceTexture, TEXELS } from './material.ts'
import { poseSoldier, type Doing } from './poses.ts'
import { BONES, newCloth, newPose, RigSolver, type Cloth, type Pose } from './rig.ts'

/** Metres from the viewer: past `light` the light mesh, past `slow` a pose every third frame. */
const LOD = { high: { light: 15, slow: 24 }, low: { light: 7.5, slow: 12 } } as const
/** Seconds a change of stance flows over. */
const BLEND = 0.38

interface Figure {
  outfit: Outfit
  pose: Pose
  shown: Pose
  gap: Pose
  gapT: number
  cloth: Cloth
  doing: Doing
  owed: number
  far: boolean
}

export interface FigureOptions {
  faction: FactionId
  seed: number
  quality: 'low' | 'high'
  castShadow: boolean
  theme?: Partial<ArmyTheme>
}

export class SoldierFigures {
  readonly near: THREE.InstancedMesh
  readonly far: THREE.InstancedMesh
  private readonly figures: Figure[]
  private readonly soldiers: readonly Soldier[]
  private readonly surface: THREE.DataArrayTexture
  private readonly roster: THREE.DataTexture
  private readonly data: Float32Array
  private readonly solver = new RigSolver()
  private readonly quality: 'low' | 'high'
  private frame = 0

  constructor(soldiers: readonly Soldier[], o: FigureOptions) {
    this.soldiers = soldiers
    this.quality = o.quality
    const theme: ArmyTheme = { ...ARMY_THEMES[o.faction], ...o.theme }, fine = o.quality === 'high', n = soldiers.length
    this.surface = surfaceTexture(fine ? 256 : 128)
    this.roster = rosterTexture(n)
    this.data = this.roster.image.data as unknown as Float32Array
    this.near = this.mesh(buildSoldier(theme, fine), n, 'army-soldiers', o.castShadow)
    this.far = this.mesh(buildSoldier(theme, false, true), n, 'army-soldiers-far', o.castShadow && fine)
    const c = new THREE.Color()
    this.figures = soldiers.map((s, row): Figure => {
      const outfit = outfitOf(o.faction, o.seed, s.rank, s.id, theme)
      for (let i = 0; i < SLOTS; i++) {
        c.setHex(outfit.color[i])
        this.data.set([c.r, c.g, c.b, outfit.shown[i] ? 1 : 0], (row * TEXELS + BONES.length * 3 + i) * 4)
      }
      return {
        outfit, pose: newPose(), shown: newPose(), gap: newPose(), gapT: BLEND, cloth: newCloth(), owed: 0, far: false,
        doing: {
          stance: s.stance, clock: s.id * 2.7, manner: (s.id * 0.618034 + 0.31) % 1, speed: 0, along: 1, across: 0, phase: 0, slope: 0, turnRate: 0, thrust: 0,
          speaking: false, shield: s.rank !== 'captain',
        },
      }
    })
  }

  private mesh(geometry: THREE.BufferGeometry, n: number, name: string, shadow: boolean): THREE.InstancedMesh {
    // Which row of the texture each instance wears.
    geometry.setAttribute('aRow', new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage))
    const mesh = new THREE.InstancedMesh(geometry, soldierMaterial(this.roster, this.surface), n)
    mesh.customDepthMaterial = soldierDepthMaterial(this.roster)
    mesh.name = name
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.boundingSphere = new THREE.Sphere()
    return mesh
  }

  /** `eye`: who looks; `speaking`: the soldier (by id) who talks now, or -1. */
  update(dt: number, eye: { x: number; z: number } | null, heightAt: (x: number, z: number) => number, speaking: number): void {
    this.frame++
    const lod = LOD[this.quality]
    this.near.count = this.far.count = 0
    let moved = false
    this.soldiers.forEach((s, row) => {
      const f = this.figures[row]
      f.owed += dt
      if (s.hidden) return
      const away = eye ? Math.hypot(s.x - eye.x, s.z - eye.z) : 0
      f.far = away > (f.far ? lod.light - 1.2 : lod.light)
      if (away < lod.slow || dt === 0 || (this.frame + row) % 3 === 0) {
        this.pose(f, s, row, speaking === s.id)
        f.owed = 0
        moved = true
      }
      const mesh = f.far ? this.far : this.near, i = mesh.count++
      ;(mesh.geometry.attributes.aRow.array as Float32Array)[i] = row
      const e = mesh.instanceMatrix.array as Float32Array, at = i * 16, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw)
      const { breadth: b, height: h } = f.outfit
      e[at] = cos * b
      e[at + 1] = 0
      e[at + 2] = -sin * b
      e[at + 4] = 0
      e[at + 5] = h
      e[at + 6] = 0
      e[at + 8] = sin * h
      e[at + 9] = 0
      e[at + 10] = cos * h
      e[at + 12] = s.x
      e[at + 13] = s.y + (s.rail ? heightAt(s.x, s.z) * Math.max(0, 1 - s.y) : heightAt(s.x, s.z))
      e[at + 14] = s.z
      e[at + 15] = 1
    })
    if (moved) this.roster.needsUpdate = true
    for (const mesh of [this.near, this.far]) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      mesh.geometry.attributes.aRow.needsUpdate = true
      surround(mesh)
    }
  }

  private pose(f: Figure, s: Soldier, row: number, speaking: boolean): void {
    const d = f.doing, dt = f.owed
    if (d.stance !== s.stance) {
      f.gap.set(f.shown)
      f.gapT = 0
      d.stance = s.stance
    }
    const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), v = Math.hypot(s.vx, s.vz)
    d.clock += dt
    d.speed = s.speed
    if (v > 0.05) {
      // (on a stair the way is always ahead)
      d.along = s.rail ? 1 : (s.vx * sin + s.vz * cos) / v
      d.across = s.rail ? 0 : (s.vx * cos - s.vz * sin) / v
    }
    d.phase = s.phase
    d.slope = s.slope
    d.turnRate = s.turnRate
    d.thrust = s.thrust
    d.speaking = speaking
    poseSoldier(f.pose, d)
    f.gapT += dt
    if (f.gapT < BLEND) {
      const k = f.gapT / BLEND, e = k * k * (3 - 2 * k)
      for (let i = 0; i < f.shown.length; i++) f.shown[i] = f.gap[i] + (f.pose[i] - f.gap[i]) * e
    } else f.shown.set(f.pose)
    this.solver.solve(f.shown, f.cloth, s.speed * Math.max(0, d.along), dt)
    this.solver.write(this.data, row * TEXELS * 4)
  }

  get triangles(): number {
    return [this.near, this.far].reduce((sum, m) => sum + (m.visible ? ((m.geometry.index?.count ?? 0) / 3) * m.count : 0), 0)
  }

  dispose(): void {
    for (const mesh of [this.near, this.far]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
      mesh.customDepthMaterial?.dispose()
      mesh.dispose()
    }
    this.surface.dispose()
    this.roster.dispose()
  }
}

/** A sphere round everybody drawn, so a garrison out of view is skipped. */
function surround(mesh: THREE.InstancedMesh): void {
  const e = mesh.instanceMatrix.array, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < mesh.count; i++) for (let k = 0; k < 3; k++) {
    lo[k] = Math.min(lo[k], e[i * 16 + 12 + k])
    hi[k] = Math.max(hi[k], e[i * 16 + 12 + k])
  }
  const s = mesh.boundingSphere!
  s.center.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2 + 1, (lo[2] + hi[2]) / 2)
  s.radius = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 2.6
}
