// One side of the fight at the walls as it is seen: every soldier in the hero's body, near ones whole, a crowd as his
// silhouette. One material and one texture of bones and dyes for all; at most nine draw calls, and only for who is there.
//
// The figures of `GarrisonVisuals` still take their steps, unseen: other features hang shields and standards on them, so
// their numbers are written over with where the new bodies are.
import * as THREE from 'three'
import { SLOT, SLOTS, outfitFor } from '../../bases/city-details/living-citizens/look.ts'
import { TEXELS, citizenDepthMaterial, citizenMaterial, crewTexture, surfaceTexture } from '../../bases/city-details/living-citizens/material.ts'
import { BONE, BONES, RigSolver, newCloth, newPose, type Cloth, type Pose } from '../../bases/city-details/living-citizens/rig.ts'
import type { SoldierRole } from '../../bases/city-expansion/wall-defense/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { STARTER_OUTFITS } from '../../bases/hero/index.ts'
import type { Shape } from '../hero-grade-npcs/bake.ts'
import { Cloth as Bodies } from '../hero-grade-npcs/dresser.ts'
import type { Hero } from '../hero-grade-npcs/hero.ts'
import { HeroLayer, flatPicture, heroUniforms } from '../hero-grade-npcs/layer.ts'
import { BOARD, STRING } from './arms.ts'
import { EASE, poseFallen, poseSoldier, type Bow, type Doing, type Stance } from './poses.ts'
import { BANDS, DETAIL, TRADE_OF, bandOf, unseen, type Band, type Quality } from './rules.ts'
import type { Quartermaster } from './shapes.ts'

/** What is read of a soldier (`wall-defense`'s `Figure`). */
export interface Man {
  readonly id: number
  readonly role: SoldierRole
  readonly x: number
  readonly y: number
  readonly z: number
  readonly yaw: number
  readonly vx: number
  readonly vz: number
  readonly hp: number
  readonly stride: number
  readonly since: number
  readonly arrived: boolean
  readonly post: { readonly stance: string } | null
}

/** The old figures' meshes. */
export interface Figures {
  readonly body: THREE.InstancedMesh
  readonly legs: THREE.InstancedMesh
  readonly arms: Readonly<Record<SoldierRole | 'gunner', THREE.InstancedMesh>>
}

export interface Eye { x: number; y: number; z: number; dx: number; dy: number; dz: number }

export const ROLES: readonly SoldierRole[] = ['guard', 'archer', 'caster']
/** s until a fallen soldier is drawn no more, as `GarrisonVisuals` has it, and how long the ground takes them before */
const GONE = 6, SINK = 1.1
/** s for one way of standing to flow into the next */
const BLEND = 0.24
/** Where a squad's shield lies before the board, in the space of the old figures' arms (`garrison-squad-banner`). */
const HELD: readonly [number, number, number] = [0.1, -0.24, 0.265]
/** ... and how far its own middle has to stand from this board's front, for its bulge to clear the boss */
const OVER = -0.1

interface Soldier {
  row: number
  role: SoldierRole
  band: Band
  away: number
  drawn: boolean
  height: number
  breadth: number
  manner: number
  pose: Pose
  shown: Pose
  gap: Pose
  gapT: number
  stance: Stance
  cloth: Cloth
  hp: number
  hurt: number
  down: number
  owed: number
  /** counts the updates they were last seen in */
  seen: number
  x: number
  y: number
  z: number
}

interface Rank { mesh: THREE.InstancedMesh; worn: boolean }

export interface MusterOptions {
  /** whose dyes they wear, and whose body it is */
  faction: FactionId
  most: number
  quality: Quality
  shadows: boolean
  figures: Figures
  /** s the fallen lie there */
  lie: number
}

/** One vertex that is nowhere, in the right format: a mesh with it compiles the shader everybody will be drawn with. */
const NOBODY: Shape = {
  position: new Float32Array(9), normal: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), uv: new Float32Array(6), bone: new Float32Array(9), part: new Float32Array(6),
  surf: new Float32Array(12).fill(0.5), hero: new Float32Array(12), heroUv: new Float32Array(6), index: new Uint32Array([0, 1, 2]),
}

export class Muster {
  readonly group = new THREE.Group()
  /** the bodies are there: the old figures are not drawn */
  ready = false
  readonly o: MusterOptions
  private readonly ranks: Record<SoldierRole, Rank[]>
  private readonly texture: THREE.DataTexture
  private readonly data: Float32Array
  private readonly surface: THREE.DataArrayTexture
  private readonly flat = flatPicture()
  private readonly material: THREE.MeshStandardMaterial
  private readonly depth: THREE.MeshDepthMaterial
  private readonly pictures: Record<string, THREE.IUniform>
  private readonly men = new Map<number, Soldier>()
  private readonly spare: number[]
  private readonly near: Soldier[] = []
  private readonly solver = new RigSolver()
  private readonly doing: Doing = { role: 'guard', stance: 'ease', clock: 0, manner: 0, since: 99, hurt: 9, speed: 0, stride: 0, along: 1, across: 0 }
  private readonly bow: Bow = { pull: 0 }
  private readonly m = new THREE.Matrix4()
  private readonly n = new THREE.Matrix4()
  private frame = 0
  private gone = false

  constructor(o: MusterOptions) {
    this.o = o
    this.group.name = 'realistic-ai-characters'
    this.texture = crewTexture(o.most)
    this.data = this.texture.image.data as unknown as Float32Array
    this.surface = surfaceTexture(o.quality === 'low' ? 128 : 256)
    this.spare = Array.from({ length: o.most }, (_, i) => o.most - 1 - i)
    this.material = citizenMaterial(this.texture, this.surface)
    // (the pictures are the hero's: put in when he is there, the shader is the same with or without them)
    const none = { skin: [1, 1, 1], hair: [1, 1, 1] } as const
    this.pictures = heroUniforms({ skin: this.flat, skinNormal: null, eyes: this.flat, hair: this.flat }, this.flat, none)
    new HeroLayer(this.material, this.pictures)
    this.depth = citizenDepthMaterial(this.texture)
    const { shadows } = DETAIL[o.quality]
    const make = (role: SoldierRole, band: Band): Rank => {
      const mesh = new THREE.InstancedMesh(new Bodies(NOBODY).wear(this.rows()), this.material, o.most)
      // (their trades' names: whoever polishes the townsfolk polishes them too)
      mesh.name = `citizens-${TRADE_OF[role]}${band ? '-far' : ''}`
      mesh.count = 0
      mesh.customDepthMaterial = this.depth
      mesh.castShadow = o.shadows && shadows[band]
      mesh.receiveShadow = true
      // (whoever is out of the picture is left out one by one)
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.group.add(mesh)
      return { mesh, worn: false }
    }
    this.ranks = { guard: BANDS.map((b) => make('guard', b)), archer: BANDS.map((b) => make('archer', b)), caster: BANDS.map((b) => make('caster', b)) }
  }

  private rows(): THREE.InstancedBufferAttribute {
    return new THREE.InstancedBufferAttribute(new Float32Array(this.o.most), 1).setUsage(THREE.DynamicDrawUsage)
  }

  /** The hero's body and pictures. `roles`: who is on this side at all; `most`: shapes made now, at most. True: all there. */
  clothe(hero: Hero, home: FactionId, store: Quartermaster, roles: readonly SoldierRole[], most = Infinity): boolean {
    if (this.ready) return true
    const { skin, hair } = STARTER_OUTFITS[home], u = heroUniforms(hero.pictures, this.flat, { skin, hair })
    for (const [k, v] of Object.entries(u)) this.pictures[k].value = v.value
    for (const role of roles) for (const band of BANDS) {
      const r = this.ranks[role][band]
      if (r.worn) continue
      if (most-- <= 0) return false
      const now = new Bodies(store.shape(role, band, this.o.quality)).wear(this.rows())
      r.mesh.geometry.dispose()
      r.mesh.geometry = now
      r.worn = true
    }
    this.hide(true)
    return (this.ready = true)
  }

  private hide(on: boolean): void {
    const { body, legs, arms } = this.o.figures
    for (const o of [body, legs, ...Object.values(arms)]) o.visible = !on
  }

  private meet(man: Man): Soldier | null {
    const row = this.spare.pop()
    if (row === undefined) return null
    const outfit = outfitFor(this.o.faction, 41, TRADE_OF[man.role], man.id)
    const c = new THREE.Color()
    for (let i = 0; i < SLOTS; i++) {
      // (a uniform: everybody of a side in the same cloth, casters with their hoods up and nobody with a basket)
      const shown = i === SLOT.basket || i === SLOT.hoodDown ? false : i === SLOT.hoodUp ? true : outfit.shown[i]
      c.setHex(outfit.color[i])
      this.data.set([c.r, c.g, c.b, shown ? 1 : 0], (row * TEXELS + BONES.length * 3 + i) * 4)
    }
    return {
      row, role: man.role, band: 2, away: 0, drawn: false, height: outfit.height, breadth: outfit.breadth, manner: (man.id * 0.618034 + 0.31) % 1,
      pose: newPose(), shown: newPose(), gap: newPose(), gapT: BLEND, stance: 'ease', cloth: newCloth(man.role === 'caster'), hp: man.hp, hurt: 9, down: 0, owed: Infinity, seen: 0, x: man.x, y: man.y, z: man.z,
    }
  }

  /** After the old figures have been laid down, with the same men in the same order. */
  update(men: readonly Man[], dt: number, time: number, eye: Eye): void {
    if (this.gone) return
    this.frame++
    this.near.length = 0
    for (const man of men) {
      let s = this.men.get(man.id)
      if (!s) {
        const met = this.meet(man)
        if (!met) continue
        this.men.set(man.id, (s = met))
      }
      s.seen = this.frame
      if (man.hp < s.hp && man.hp > 0) s.hurt = 0
      else s.hurt += dt
      s.hp = man.hp
      s.down = man.hp > 0 ? 0 : s.down + dt
      s.x = man.x
      s.y = man.y
      s.z = man.z
      const dx = man.x - eye.x, dy = man.y + 1 - eye.y, dz = man.z - eye.z
      s.away = Math.hypot(dx, dy, dz)
      s.drawn = !unseen(dx * eye.dx + dy * eye.dy + dz * eye.dz, s.away) && s.down < this.o.lie
      this.near.push(s)
    }
    for (const [id, s] of this.men) if (s.seen !== this.frame) {
      this.spare.push(s.row)
      this.men.delete(id)
    }
    const detail = DETAIL[this.o.quality]
    this.near.sort(byDistance)
    let rank = 0
    for (const s of this.near) if (s.drawn) s.band = bandOf(detail, rank++, s.away, s.band)
    for (const role of ROLES) for (const r of this.ranks[role]) r.mesh.count = 0

    let bodies = 0, guns = 0, wrote = false
    const { body, arms } = this.o.figures
    const count = { archer: 0, caster: 0, guard: 0 }
    for (const man of men) {
      const s = this.men.get(man.id)
      if (!s) continue
      s.owed += dt
      const every = detail.every[s.band]
      // (somebody out of the picture is posed now and then: their shield and standard hang on them still)
      if (s.owed === Infinity || (this.frame + s.row) % (s.drawn ? every : 6) === 0) {
        this.pose(man, s, Math.min(s.owed, 0.2), time)
        s.owed = 0
        wrote = true
      }
      this.place(man, s)
      if (s.drawn) {
        const { mesh } = this.ranks[s.role][s.band], i = mesh.count++
        this.m.toArray(mesh.instanceMatrix.array, i * 16)
        mesh.geometry.attributes.aRow.array[i] = s.row
      }
      // the old figures, in the order `GarrisonVisuals` has just laid them down
      if (man.hp <= 0 && s.down > GONE) continue
      if (bodies < body.count) this.bone(s, BONE.chest).toArray(body.instanceMatrix.array, bodies++ * 16)
      if (man.arrived && man.post?.stance === 'gunner' && guns < arms.gunner.count) {
        guns++
        continue
      }
      if (man.role === 'guard' && count.guard < arms.guard.count) this.bone(s, BONE.propL).multiply(TO_HELD).toArray(arms.guard.instanceMatrix.array, count.guard * 16)
      count[man.role]++
    }
    if (wrote) this.texture.needsUpdate = true
    for (const role of ROLES) for (const { mesh } of this.ranks[role]) {
      // (all are in the first pictures, so that the shader is there before anybody is)
      mesh.visible = mesh.count > 0 || this.frame < 4
      if (!mesh.count) continue
      mesh.instanceMatrix.needsUpdate = true
      mesh.geometry.attributes.aRow.needsUpdate = true
    }
  }

  /** `m`: where somebody stands. */
  private place(man: Man, s: Soldier): void {
    const { m } = this, sin = Math.sin(man.yaw), cos = Math.cos(man.yaw), { breadth: b, height: h } = s
    const sunk = Math.max(0, s.down - (this.o.lie - SINK)) * 0.42
    m.set(cos * b, 0, sin * h, man.x, 0, h, 0, man.y - sunk, -sin * b, 0, cos * h, man.z, 0, 0, 0, 1)
  }

  /** `m` and a bone of theirs, from the texture they are drawn from. */
  private bone(s: Soldier, bone: number): THREE.Matrix4 {
    const d = this.data, o = (s.row * TEXELS + bone * 3) * 4
    this.n.set(d[o], d[o + 1], d[o + 2], d[o + 3], d[o + 4], d[o + 5], d[o + 6], d[o + 7], d[o + 8], d[o + 9], d[o + 10], d[o + 11], 0, 0, 0, 1)
    return this.n.premultiply(this.m)
  }

  private pose(man: Man, s: Soldier, dt: number, time: number): void {
    const sin = Math.sin(man.yaw), cos = Math.cos(man.yaw), speed = Math.hypot(man.vx, man.vz), v = speed || 1
    const at = s.row * TEXELS * 4
    if (s.down > 0) {
      // (from the pose they were struck in)
      poseFallen(s.pose, s.shown, s.down, s.manner)
      this.bow.pull = 0
      if (s.down < 1.6 || s.owed === Infinity) this.solver.solve(s.pose, s.cloth, 0, dt)
      else return
    } else {
      const d = this.doing
      const stance: Stance = man.arrived && man.post?.stance === 'gunner' ? 'gunner' : man.role === 'guard' && man.arrived && man.post?.stance === 'shield' ? 'shield' : man.since < EASE ? 'ready' : 'ease'
      if (stance !== s.stance) {
        s.gap.set(s.shown)
        s.gapT = s.owed === Infinity ? BLEND : 0
        s.stance = stance
      }
      d.role = man.role
      d.stance = stance
      d.clock = time + s.manner * 50
      d.manner = s.manner
      d.since = man.since
      d.hurt = s.hurt
      d.speed = speed
      d.stride = man.stride / s.height
      d.along = speed > 0.05 ? (man.vx * sin + man.vz * cos) / v : 1
      d.across = speed > 0.05 ? (man.vx * cos - man.vz * sin) / v : 0
      poseSoldier(s.pose, d, this.bow)
      s.gapT += dt
      if (s.gapT < BLEND) {
        const k = s.gapT / BLEND, e = k * k * (3 - 2 * k)
        for (let i = 0; i < s.pose.length; i++) s.shown[i] = s.gap[i] + (s.pose[i] - s.gap[i]) * e
      } else s.shown.set(s.pose)
      this.solver.solve(s.shown, s.cloth, speed * Math.max(0, d.along), dt)
    }
    this.solver.write(this.data, at)
    if (man.role === 'archer') this.string(at)
  }

  /** The string's middle, and the arrow on it, on the bone of what the right hand would hold. */
  private string(at: number): void {
    const { solver, bow, data } = this, o = at + BONE.propR * 12
    const at0 = solver.point('propL', 0, 0, STRING.z), drawn = bow.pull > 0
    const [px, py, pz] = drawn ? solver.point('propR', 0, 0, 0) : at0
    const grip = solver.point('propL', 0.014, 0.02, 0)
    let ux = grip[0] - px, uy = grip[1] - py, uz = grip[2] - pz
    const l = Math.hypot(ux, uy, uz) || 1, on = drawn ? 1 : 0 // (without an arrow the bone has no size: it is a point)
    ux /= l
    uy /= l
    uz /= l
    // two directions square to it
    const q = Math.hypot(ux, uz) || 1, sx = uz / q, sz = -ux / q
    const tx = -sz * uy, ty = sz * ux - sx * uz, tz = sx * uy
    const row = (i: number, a: number, b: number, c: number, d: number): void => {
      data[o + i * 4] = a * on
      data[o + i * 4 + 1] = b * on
      data[o + i * 4 + 2] = c * on
      data[o + i * 4 + 3] = d
    }
    row(0, sx, ux, tx, px)
    row(1, 0, uy, ty, py)
    row(2, sz, uz, tz, pz)
  }

  info(): { men: number; bands: [number, number, number]; ready: boolean; draws: number; triangles: number } {
    const bands: [number, number, number] = [0, 0, 0]
    let draws = 0, triangles = 0
    for (const role of ROLES) this.ranks[role].forEach(({ mesh }, b) => {
      bands[b] += mesh.count
      if (mesh.count) draws++
      triangles += mesh.count * (mesh.geometry.index!.count / 3)
    })
    return { men: this.men.size, bands, ready: this.ready, draws, triangles }
  }

  /** The old figures are drawn again. */
  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.hide(false)
    this.group.removeFromParent()
    for (const role of ROLES) for (const { mesh } of this.ranks[role]) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
    this.material.dispose()
    this.depth.dispose()
    this.texture.dispose()
    this.surface.dispose()
    this.flat.dispose()
  }
}

const byDistance = (a: Soldier, b: Soldier): number => a.away - b.away
/** From the shield hand's bone to the old arms' space, so that what is hung before those lies before this board. */
const TO_HELD = new THREE.Matrix4().makeTranslation(-HELD[0], BOARD.y - HELD[1], BOARD.z + OVER - HELD[2])
