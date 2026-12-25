// One city's squads on screen: standards, shields and trims in at most three draw calls, and the soldiers' own dyes.
//
// Nobody is added to the city. The citizens (`living-citizens`) keep their dyes and bones in a texture, a row each: the
// dyes of guards and recruits are written there, and a shield is hung on the bone of the back. The garrison of "Defend"
// (`wall-defense`) has fixed colours: its trims are a mesh laid over the soldiers' bodies, moved by the bodies' own numbers.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { SLOT } from '../../bases/city-details/living-citizens/look.ts'
import { TEXELS } from '../../bases/city-details/living-citizens/material.ts'
import { BONE, BONES } from '../../bases/city-details/living-citizens/rig.ts'
import type { SoldierRole } from '../../bases/city-expansion/wall-defense/index.ts'
import { ATLAS, paintAtlas, type Pen } from './paint.ts'
import { STANDS, columnOf } from './places.ts'
import { colorOf, type Livery, type SquadId } from './rules.ts'
import { shieldGeometry, squadMaterial, standardGeometry, trimGeometry } from './shapes.ts'

// ---------- what is read of the modules it dresses (their own fields: checked before use) ----------

interface Crew { mesh: THREE.InstancedMesh; far: THREE.InstancedMesh | null; data: Float32Array; texture: THREE.Texture }
interface Figure { crew: Crew; row: number; outfit: { color: number[]; shown: boolean[] } }
export interface CitizensInside { group: THREE.Object3D; crews: Crew[]; figures: Figure[] }
interface Man { id: number; role: SoldierRole; hp: number; arrived: boolean; post?: { stance?: string } | null }
export interface GarrisonInside {
  soldiers: readonly Man[]
  body: THREE.InstancedMesh
  guards: THREE.InstancedMesh
  gunners: THREE.InstancedMesh
  fallen: ReadonlyMap<number, number>
}

export const SQUAD_OF_ROLE: Readonly<Record<SoldierRole, SquadId>> = { guard: 'gate', archer: 'wall', caster: 'yard' }

/** Seconds after which `wall-defense` draws a fallen soldier no more. */
const GONE = 6
const MOST = { bearers: 6, shields: 44, soldiers: 32 } as const
const SWAY = 0.8

const place = (x: number, y: number, z: number, yaw: number, k: number, tip = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tip, yaw, 0, 'YXZ')), new THREE.Vector3(k, k, k))

/** On the back of a citizen (in its rest pose) and of a soldier of the garrison; both face +z, feet at 0. */
const BACK = {
  citizen: place(0, 1.17, -0.235, Math.PI, 0.52),
  soldier: place(0, 1.18, -0.2, Math.PI, 0.55, -0.12),
} as const
/** Before the board the garrison's guards hold, in the space of their arms. */
const HELD = new THREE.Matrix4().compose(new THREE.Vector3(0.1, -0.24, 0.265), new THREE.Quaternion(), new THREE.Vector3(0.64, 0.88, 0.9))
/** A small standard strapped to a bearer's back. */
const CARRIED = { citizen: place(0.02, 0.92, -0.3, 0, 0.42, -0.05), soldier: place(0.02, 0.92, -0.26, 0, 0.44, -0.05) } as const

interface Watched { system: CitizensInside; crews: { crew: Crew; squad: number; figures: Figure[] }[] }

export interface StageOptions {
  faction: FactionId
  fine: boolean
  shadows: boolean
  /** a picture to paint on; none where there is no page (tests) */
  canvas: { image: HTMLCanvasElement; pen: Pen } | null
}

export class SquadStage {
  readonly root = new THREE.Group()
  private readonly o: StageOptions
  private readonly map: THREE.Texture
  private readonly time: THREE.IUniform<number> = { value: 0 }
  private readonly material: THREE.MeshStandardMaterial
  private readonly standards: THREE.InstancedMesh
  private readonly shields: THREE.InstancedMesh
  private readonly trims: THREE.InstancedMesh
  private readonly plainMatrices: THREE.InstancedBufferAttribute
  private liveries: readonly Livery[] = []
  private readonly watched: Watched[] = []
  private garrison: GarrisonInside | null = null
  private readonly m = new THREE.Matrix4()
  private readonly bone = new THREE.Matrix4()
  private readonly color = new THREE.Color()

  constructor(o: StageOptions) {
    this.o = o
    this.root.name = 'garrison-squad-banner'
    this.map = o.canvas ? new THREE.CanvasTexture(o.canvas.image) : new THREE.Texture()
    this.map.colorSpace = THREE.SRGBColorSpace
    this.map.anisotropy = 4
    this.material = squadMaterial(this.map, this.time)
    const make = (name: string, g: THREE.BufferGeometry, most: number): THREE.InstancedMesh => {
      g.setAttribute('aSquad', new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2).setUsage(THREE.DynamicDrawUsage))
      const mesh = new THREE.InstancedMesh(g, this.material, most)
      mesh.name = `garrison-squad-${name}`
      mesh.count = 0
      mesh.castShadow = o.shadows
      mesh.receiveShadow = true
      // (they are all over the city: one of them is always near the view)
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.root.add(mesh)
      return mesh
    }
    this.standards = make('standards', standardGeometry(o.fine), STANDS.length + MOST.bearers)
    this.shields = make('shields', shieldGeometry(o.fine), STANDS.length + MOST.shields)
    this.trims = make('trims', trimGeometry(), MOST.soldiers)
    this.trims.castShadow = false
    this.plainMatrices = this.trims.instanceMatrix
    STANDS.forEach((s, i) => {
      const c = columnOf(s.squad)
      this.m.copy(place(s.x, 0, s.z, s.yaw, 1))
      this.put(this.standards, i, this.m, c, i * 1.7)
      this.put(this.shields, i, this.m.multiply(place(0, 1.0, 0.08, 0, 0.94, -0.06)), c, 0)
    })
    this.still()
  }

  /** What the squads wear from now on, in the order of SQUADS. */
  wear(liveries: readonly Livery[]): void {
    this.liveries = liveries
    if (this.o.canvas) {
      paintAtlas(this.o.canvas.pen, liveries, this.o.faction)
      this.map.needsUpdate = true
    }
    for (const w of this.watched) this.dye(w)
  }

  /** Citizens of this city, met as they took their first step. */
  watch(system: CitizensInside): void {
    if (this.watched.some((w) => w.system === system)) return
    const onWall = system.group.parent?.name === 'living-city'
    const crews: Watched['crews'] = []
    for (const crew of system.crews) {
      const role = crew.mesh.name
      const squad: SquadId | null = role === 'citizens-guard' ? (onWall ? 'wall' : 'gate') : role === 'citizens-recruit' ? 'yard' : null
      if (squad) crews.push({ crew, squad: columnOf(squad), figures: system.figures.filter((f) => f.crew === crew) })
    }
    const w = { system, crews }
    this.watched.push(w)
    this.dye(w)
  }

  /** The soldiers of a raid, or null when it is over. */
  hold(garrison: GarrisonInside | null): void {
    if (garrison?.body === this.garrison?.body) return
    this.garrison = garrison
    // one set of numbers for body and trim: they are sent to the graphics card once, and cannot part
    this.trims.instanceMatrix = garrison ? garrison.body.instanceMatrix : this.plainMatrices
    this.trims.count = 0
  }

  /** Every frame, after the city has moved its people. Allocates nothing. */
  update(dt: number, calm: boolean): void {
    if (!calm) this.time.value += dt * SWAY
    this.still()
    if (this.garrison) this.soldiers(this.garrison)
    else this.trims.count = 0
    for (let i = this.watched.length - 1; i >= 0; i--) {
      const { system, crews } = this.watched[i]
      if (!system.group.parent) {
        this.watched.splice(i, 1)
        continue
      }
      if (!seen(system.group)) continue
      for (const c of crews) this.citizens(c.crew, c.squad)
    }
    for (const mesh of [this.standards, this.shields]) this.sent(mesh)
  }

  /** What stands about by itself: everything after it is laid down anew each frame. */
  private still(): void {
    this.standards.count = this.shields.count = STANDS.length
  }

  private sent(mesh: THREE.InstancedMesh): void {
    mesh.instanceMatrix.needsUpdate = true
    mesh.geometry.attributes.aSquad.needsUpdate = true
  }

  private put(mesh: THREE.InstancedMesh, i: number, m: THREE.Matrix4, squad: number, phase: number): void {
    m.toArray(mesh.instanceMatrix.array, i * 16)
    const at = mesh.geometry.attributes.aSquad.array
    at[i * 2] = squad
    at[i * 2 + 1] = phase
  }

  private add(mesh: THREE.InstancedMesh, m: THREE.Matrix4, squad: number): void {
    if (mesh.count < mesh.geometry.attributes.aSquad.count) this.put(mesh, mesh.count++, m, squad, squad * 2.1)
  }

  /** A shield on every back of a crew, but for the first of them, who carries the squad's standard. */
  private citizens(crew: Crew, squad: number): void {
    for (let k = 0; k < 2; k++) {
      const mesh = k ? crew.far : crew.mesh
      if (!mesh?.visible) continue
      const rows = mesh.geometry.attributes.aRow.array
      for (let i = 0; i < mesh.count; i++) {
        const row = rows[i]
        const d = crew.data
        const o = (row * TEXELS + BONE.chest * 3) * 4
        this.bone.set(d[o], d[o + 1], d[o + 2], d[o + 3], d[o + 4], d[o + 5], d[o + 6], d[o + 7], d[o + 8], d[o + 9], d[o + 10], d[o + 11], 0, 0, 0, 1)
        this.m.fromArray(mesh.instanceMatrix.array, i * 16).multiply(this.bone)
        if (row === 0) this.add(this.standards, this.m.multiply(CARRIED.citizen), squad)
        else this.add(this.shields, this.m.multiply(BACK.citizen), squad)
      }
    }
  }

  /** The garrison: `GarrisonVisuals` lays its soldiers down in their order, and leaves out who fell long ago. */
  private soldiers(g: GarrisonInside): void {
    const squads = this.trims.geometry.attributes.aSquad
    let body = 0, guard = 0, gunners = 0
    let borne = 0
    for (let k = 0; k < g.soldiers.length; k++) {
      const s = g.soldiers[k]
      if (s.hp <= 0 && (g.fallen.get(s.id) ?? 0) > GONE) continue
      if (body >= g.body.count || body >= squads.count) break
      const squad = columnOf(SQUAD_OF_ROLE[s.role])
      squads.array[body * 2] = squad
      const manning = s.arrived && s.post?.stance === 'gunner' && gunners < g.gunners.count
      if (manning) gunners++
      if (s.role === 'guard' && !manning && guard < g.guards.count) {
        this.m.fromArray(g.guards.instanceMatrix.array, guard++ * 16)
        this.add(this.shields, this.m.multiply(HELD), squad)
      }
      this.m.fromArray(g.body.instanceMatrix.array, body++ * 16)
      if (!(borne & (1 << squad)) && s.hp > 0) {
        borne |= 1 << squad
        this.add(this.standards, this.m.multiply(CARRIED.soldier), squad)
      } else if (s.role !== 'guard') this.add(this.shields, this.m.multiply(BACK.soldier), squad)
    }
    this.trims.count = body
    squads.needsUpdate = true
  }

  /** The trim and cape of a crew's people, in the texture their clothes are drawn from. `own`: as they came. */
  private dye(w: Watched, own = false): void {
    for (const { crew, squad, figures } of w.crews) {
      const l = this.liveries[squad]
      if (!l && !own) continue
      for (const f of figures) for (const slot of [SLOT.trim, SLOT.outer]) {
        this.color.setHex(own ? f.outfit.color[slot] : colorOf(slot === SLOT.trim ? l.trim : l.cape))
        const at = (f.row * TEXELS + BONES.length * 3 + slot) * 4
        crew.data[at] = this.color.r
        crew.data[at + 1] = this.color.g
        crew.data[at + 2] = this.color.b
      }
      crew.texture.needsUpdate = true
    }
  }

  /** For checks. A bearer: which way the standard on the back looks (x, y, z, 0), and where it is. */
  info(): { standards: number; shields: number; trims: number; dyed: number; draws: number; bearers: number[][] } {
    return {
      standards: this.standards.count, shields: this.shields.count, trims: this.trims.count,
      dyed: this.watched.reduce((n, w) => n + w.crews.reduce((k, c) => k + c.figures.length, 0), 0),
      bearers: Array.from({ length: this.standards.count - STANDS.length }, (_, i) => Array.from(this.standards.instanceMatrix.array.slice((STANDS.length + i) * 16 + 8, (STANDS.length + i) * 16 + 15))),
      draws: 2 + (this.trims.count ? 1 : 0),
    }
  }

  dispose(): void {
    // (a city that is still there gets its people back as they were)
    for (const w of this.watched) if (w.system.group.parent) this.dye(w, true)
    this.watched.length = 0
    this.garrison = null
    this.trims.instanceMatrix = this.plainMatrices
    this.root.removeFromParent()
    for (const mesh of [this.standards, this.shields, this.trims]) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
    this.material.dispose()
    this.map.dispose()
  }
}

/** Is it shown, with all it lies in? */
function seen(o: THREE.Object3D): boolean {
  for (let at: THREE.Object3D | null = o; at; at = at.parent) if (!at.visible) return false
  return true
}

/** The picture the squads are painted on; null where a page gives none. */
export function squadCanvas(): StageOptions['canvas'] {
  if (typeof document === 'undefined') return null
  const image = document.createElement('canvas')
  image.width = ATLAS.width
  image.height = ATLAS.height
  const pen = image.getContext('2d')
  return pen && { image, pen }
}

